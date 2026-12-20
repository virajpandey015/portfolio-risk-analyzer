// Return daily adjusted closes on each exchange's local trading date.
const DAY = 86_400;
function midnight(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(value) ? ms / 1000 : NaN;
}

async function history(ticker, start, end) {
  const url = new URL("https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(ticker));
  // Include adjacent UTC dates, then trim to the requested exchange dates.
  url.search = new URLSearchParams({ period1: midnight(start) - DAY, period2: midnight(end) + DAY,
    interval: "1d", includeAdjustedClose: "true" });
  const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; PortfolioLab/1.0)" },
    signal: AbortSignal.timeout(12000) });
  if (response.status === 404) throw new Error("No adjusted prices for " + ticker + ".");
  if (!response.ok) throw new Error("The price provider is unavailable. Try again or upload a CSV.");
  const result = (await response.json()).chart?.result?.[0];
  const adjusted = result?.indicators?.adjclose?.[0]?.adjclose;
  if (!adjusted || !result.meta?.exchangeTimezoneName) throw new Error("No adjusted prices for " + ticker + ".");
  const dateFormat = new Intl.DateTimeFormat("en-CA", { timeZone: result.meta.exchangeTimezoneName,
    year: "numeric", month: "2-digit", day: "2-digit" });
  // Some exchanges quote in minor currency units, for example UK pence.
  const rawCurrency = result.meta?.currency;
  const minor = { GBp: 'GBP', GBX: 'GBP', ZAc: 'ZAR', ZAX: 'ZAR', ILA: 'ILS' };
  const currency = Object.hasOwn(minor,rawCurrency) ? minor[rawCurrency] : (/^[A-Z]{3}$/.test(rawCurrency || '') ? rawCurrency : null);
  const scale = Object.hasOwn(minor, rawCurrency) ? 0.01 : 1;
  const prices = {};
  for (const [index, seconds] of (result.timestamp || []).entries()) {
    const parts = Object.fromEntries(dateFormat.formatToParts(seconds * 1000).map(p => [p.type, p.value]));
    const day = parts.year + "-" + parts.month + "-" + parts.day;
    if (day >= start && day < end && Number.isFinite(adjusted[index])) prices[day] = adjusted[index] * scale;
  }
  if (!Object.keys(prices).length) throw new Error("No adjusted prices for " + ticker + " in this period.");
  return [ticker, prices, currency];
}

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).setHeader("Allow", "GET").end();
  const { symbols, start, end } = req.query;
  const tickers = typeof symbols === "string" ? symbols.split(",") : [];
  if (!tickers.length || tickers.length > 12 || new Set(tickers).size !== tickers.length ||
      tickers.some(t => !/^[A-Z0-9^][A-Z0-9.^=-]{0,19}$/.test(t)) ||
      !(midnight(start) < midnight(end)) || midnight(end) > Date.now() / 1000) {
    return res.status(400).json({ error: "Enter 1–12 unique ticker symbols and a valid historical date range." });
  }
  try {
    const columns = await Promise.all(tickers.map(t => history(t, start, end)));
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=1800");
    return res.status(200).json({ prices: Object.fromEntries(columns.map(([ticker, prices]) => [ticker, prices])), currencies: Object.fromEntries(columns.map(([ticker, , currency]) => [ticker, currency])) });
  } catch (error) {
    const message = /^(No adjusted prices|The price provider)/.test(error.message) ? error.message :
      "Could not retrieve historical prices. Try again or upload a CSV.";
    return res.status(502).json({ error: message });
  }
}
