"""Strict daily-price ingestion with explicit source identity and provider failures."""
from __future__ import annotations
import csv
from datetime import date
from hashlib import sha256
from io import StringIO
import re
import numpy as np
import pandas as pd
from risk import validate_prices

MAX_CSV_BYTES = 5_000_000


def demo_prices():
    """Fixed-seed invented assets. Never label these as historical securities."""
    rng = np.random.default_rng(17)
    dates = pd.bdate_range("2022-01-03", periods=1009)
    factor = rng.normal(.00025, .010, len(dates) - 1)
    shocks = np.column_stack([
        factor + rng.normal(.00008, .004, len(factor)),
        1.25 * factor + rng.normal(.00005, .008, len(factor)),
        -.12 * factor + rng.normal(.00008, .0035, len(factor)),
        .1 * factor + rng.normal(.00012, .007, len(factor)),
    ])
    shocks[200:240, :2] -= .004
    values = 100 * np.vstack([np.ones(4), (1 + shocks).cumprod(axis=0)])
    return pd.DataFrame(values, index=dates, columns=["Equity", "Growth", "Bonds", "Gold"]).rename_axis("Date")


def load_csv(source, periods_per_year=252):
    raw = source.read() if hasattr(source, "read") else source
    if not isinstance(raw, (str, bytes)):
        raise ValueError("Upload a UTF-8 CSV file.")
    if len(raw.encode("utf-8") if isinstance(raw, str) else raw) > MAX_CSV_BYTES:
        raise ValueError("CSV must be smaller than 5 MB.")
    if isinstance(raw, bytes):
        try:
            raw = raw.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise ValueError("CSV must use UTF-8 encoding.") from exc
    raw = raw.lstrip("\ufeff")
    try:
        rows = [row for row in csv.reader(StringIO(raw), strict=True) if row and any(x.strip() for x in row)]
        if not rows or rows[0][0].strip() != "Date" or not 2 <= len(rows[0]) <= 13:
            raise ValueError("CSV must start with Date, followed by 1–12 asset columns.")
        header = [name.strip() for name in rows[0]]
        if len(set(header)) != len(header) or any(not name for name in header):
            raise ValueError("CSV column names must be unique and nonempty.")
        if len(rows) > 20001:
            raise ValueError("Use at most 20,000 price rows.")
        for line, row in enumerate(rows[1:], start=2):
            if len(row) != len(header):
                raise ValueError(f"CSV row {line} has {len(row)} fields; expected {len(header)}.")
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", row[0].strip()):
                raise ValueError(f"CSV row {line}: use dates in YYYY-MM-DD format.")
        frame = pd.DataFrame(rows[1:], columns=header).set_index("Date")
        frame.index = pd.to_datetime(frame.index.str.strip(), format="%Y-%m-%d", errors="raise")
        frame = frame.replace(r"^\s*$", np.nan, regex=True).apply(pd.to_numeric, errors="raise").astype(float).sort_index()
    except (csv.Error, pd.errors.ParserError, TypeError) as exc:
        raise ValueError("Upload a valid CSV with one Date and one price per asset on each row.") from exc
    except ValueError as exc:
        # Preserve actionable validation messages; normalize pandas conversion errors.
        if str(exc).startswith(("CSV", "Use at most")):
            raise
        raise ValueError("CSV contains an invalid date or nonnumeric price. Use YYYY-MM-DD and plain numbers.") from exc
    validate_prices(frame, periods_per_year=periods_per_year)
    return frame


def dataset_id(prices):
    """Content identity prevents widgets and snapshots leaking between uploads."""
    payload = pd.util.hash_pandas_object(prices, index=True).values.tobytes()
    return sha256(payload + repr(tuple(prices.columns)).encode()).hexdigest()[:16]


def parse_tickers(text):
    tickers = [p.strip().upper() for p in text.split(",") if p.strip()]
    if not 1 <= len(tickers) <= 12 or len(tickers) != len(set(tickers)):
        raise ValueError("Enter 1–12 unique tickers separated by commas.")
    if any(not re.fullmatch(r"[A-Z0-9^][A-Z0-9.^=-]{0,19}", t) for t in tickers):
        raise ValueError("Ticker symbols contain unsupported characters.")
    return tickers


def fetch_prices(tickers, start, end, periods_per_year=252):
    """Fetch adjusted closes. End date is exclusive. Partial downloads are errors."""
    tickers = parse_tickers(",".join(tickers))
    try:
        start, end = pd.Timestamp(start).date(), pd.Timestamp(end).date()
    except (TypeError, ValueError) as exc:
        raise ValueError("Choose valid start and end dates.") from exc
    if start >= end or start > date.today() or end > date.today():
        raise ValueError("Choose a start before the end, with no future dates. The end date is exclusive.")
    import sys
    if sys.platform == "emscripten":
        import json
        from urllib.parse import urlencode
        from js import XMLHttpRequest
        from browser_config import PRICE_ENDPOINT

        query = urlencode({"symbols": ",".join(tickers), "start": str(start), "end": str(end)})
        try:
            request = XMLHttpRequest.new()
            request.open("GET", PRICE_ENDPOINT + "?" + query, False)
            request.send()
            payload = json.loads(request.responseText)
        except Exception as exc:
            raise ValueError("Could not reach the price service. Try again or upload a CSV.") from exc
        if request.status != 200:
            raise ValueError(payload.get("error", "No prices returned. Check symbols and dates."))
        prices = pd.DataFrame(payload["prices"], columns=tickers).sort_index()
        prices.index = pd.to_datetime(prices.index).rename("Date")
        validate_prices(prices, periods_per_year=periods_per_year)
        return prices

    import yfinance as yf
    try:
        raw = yf.download(tickers, start=str(start), end=str(end), auto_adjust=True,
                          progress=False, threads=False, timeout=15)
    except Exception as exc:
        raise ValueError("The price provider could not be reached. Try again, upload a CSV, or use the demo.") from exc
    if raw.empty or "Close" not in raw:
        raise ValueError("No adjusted prices returned. Check symbols and dates; the provider may be rate limited.")
    close = raw["Close"]
    if isinstance(close, pd.Series):
        close = close.to_frame(tickers[0])
    missing = [t for t in tickers if t not in close or close[t].dropna().empty]
    if missing:
        raise ValueError("No prices for: " + ", ".join(missing) + ". Check each symbol.")
    prices = close.loc[:, tickers].rename_axis("Date")
    validate_prices(prices, periods_per_year=periods_per_year)
    return prices
