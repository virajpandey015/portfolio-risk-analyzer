"""Offline synthetic fixture, strict CSV import, and optional adjusted market prices."""
from __future__ import annotations

import csv
from io import StringIO
import re

import numpy as np
import pandas as pd

from risk import validate_prices


def demo_prices() -> pd.DataFrame:
    """Fixed-seed invented assets; never represented as historical market data."""
    rng = np.random.default_rng(17)
    dates = pd.bdate_range("2022-01-03", periods=1009)
    factor = rng.normal(.00025, .010, len(dates) - 1)
    shocks = np.column_stack([
        factor + rng.normal(.00008, .004, len(factor)),
        1.25 * factor + rng.normal(.00005, .008, len(factor)),
        -.12 * factor + rng.normal(.00008, .0035, len(factor)),
        .1 * factor + rng.normal(.00012, .007, len(factor)),
    ])
    # An invented adverse regime makes diversification and drawdown visible.
    shocks[200:240, :2] -= .004
    prices = 100 * np.vstack([np.ones(4), (1 + shocks).cumprod(axis=0)])
    return pd.DataFrame(prices, index=dates,
                        columns=["Equity", "Growth", "Bonds", "Gold"]).rename_axis("Date")


def load_csv(source) -> pd.DataFrame:
    raw = source.read() if hasattr(source, "read") else source
    if isinstance(raw, bytes):
        try:
            raw = raw.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise ValueError("CSV must use UTF-8 encoding.") from exc
    try:
        header = next(csv.reader(StringIO(raw)))
        if len(header) < 2 or header[0] != "Date":
            raise ValueError("CSV must start with Date, followed by one column per asset.")
        if len(set(header)) != len(header) or any(not name.strip() for name in header):
            raise ValueError("CSV column names must be unique and nonempty.")
        frame = pd.read_csv(StringIO(raw), index_col=0)
    except (StopIteration, pd.errors.ParserError, pd.errors.EmptyDataError) as exc:
        raise ValueError("Upload a valid CSV with a Date header and price columns.") from exc
    # Preserve missing rows here so analyze() can report how many were dropped.
    validate_prices(frame)
    frame.index = pd.to_datetime(frame.index, utc=True).tz_convert(None).normalize()
    frame = frame.apply(pd.to_numeric).astype(float).sort_index()
    return frame


def parse_tickers(text: str) -> list[str]:
    tickers = [part.strip().upper() for part in text.split(",") if part.strip()]
    if not 1 <= len(tickers) <= 12 or len(tickers) != len(set(tickers)):
        raise ValueError("Enter 1–12 unique tickers separated by commas.")
    if any(not re.fullmatch(r"[A-Z0-9^][A-Z0-9.^=-]{0,19}", t) for t in tickers):
        raise ValueError("Ticker symbols contain unsupported characters.")
    return tickers


def fetch_prices(tickers: list[str], start, end) -> pd.DataFrame:
    """Yahoo adjusted closes; end date is exclusive. Fail if any ticker is missing."""
    import yfinance as yf

    if start >= end:
        raise ValueError("Start date must be before end date.")
    raw = yf.download(tickers, start=str(start), end=str(end), auto_adjust=True,
                      progress=False, threads=False, timeout=15)
    if raw.empty:
        raise ValueError("No market data returned. Try different dates or use CSV/demo data.")
    close = raw["Close"]
    if isinstance(close, pd.Series):
        close = close.to_frame(tickers[0])
    missing = [t for t in tickers if t not in close or close[t].dropna().empty]
    if missing:
        raise ValueError("No prices for: " + ", ".join(missing))
    prices = close.loc[:, tickers].rename_axis("Date")
    validate_prices(prices)
    return prices
