export function yahooChart(symbol, params) {
  const url = new URL('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(symbol));
  url.search = new URLSearchParams(params);
  return fetch(url, {
    headers: {'User-Agent': 'Mozilla/5.0 (compatible; PortfolioLab/1.0)'},
    signal: AbortSignal.timeout(12000)
  });
}

const minor = {GBp:'GBP', GBX:'GBP', ZAc:'ZAR', ZAX:'ZAR', ILA:'ILS'};
export function quoteCurrency(raw) {
  return Object.hasOwn(minor,raw)
    ? {currency:minor[raw],scale:.01}
    : {currency:/^[A-Z]{3}$/.test(raw || '') ? raw : null,scale:1};
}
