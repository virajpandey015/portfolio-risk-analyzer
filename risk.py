"""Transparent, long-only portfolio analytics. No network or UI dependencies."""
from __future__ import annotations

from dataclasses import dataclass
import math

import numpy as np
import pandas as pd

TRADING_DAYS = 252


def validate_prices(prices: pd.DataFrame, minimum_rows: int = 31) -> pd.DataFrame:
    """Reject bad observations; align assets on complete dates without filling gaps."""
    if prices.empty or prices.shape[1] == 0:
        raise ValueError("Provide at least one asset with price history.")
    if prices.columns.duplicated().any():
        raise ValueError("Asset names must be unique.")
    result = prices.copy()
    try:
        result.index = pd.to_datetime(result.index, errors="raise", utc=True).tz_convert(None).normalize()
        result = result.apply(pd.to_numeric, errors="raise").astype(float)
    except (ValueError, TypeError) as exc:
        raise ValueError("Dates and prices must be valid dates and numeric values.") from exc
    if result.index.isna().any() or result.index.duplicated().any():
        raise ValueError("Each date must be valid and unique.")
    observed = result.to_numpy()
    if np.isinf(observed).any() or (observed[~np.isnan(observed)] <= 0).any():
        raise ValueError("Prices must be positive and finite.")
    result = result.sort_index().dropna(how="any")
    if len(result) < minimum_rows:
        raise ValueError(f"Need at least {minimum_rows} complete price dates shared by all assets.")
    if (result.index.to_series().diff().dropna().dt.days > 7).any():
        raise ValueError("Data must contain daily trading observations; gaps longer than seven days were found.")
    return result


def validate_weights(weights, columns) -> np.ndarray:
    w = np.asarray(weights, dtype=float)
    if w.ndim != 1 or len(w) != len(columns):
        raise ValueError("Provide exactly one weight per asset.")
    if not np.isfinite(w).all() or (w < 0).any() or not np.isclose(w.sum(), 1, atol=1e-6):
        raise ValueError("Weights must be nonnegative, finite, and sum to 100%.")
    return w / w.sum()


def portfolio_returns(returns: pd.DataFrame, weights, rebalance: str = "Daily") -> pd.Series:
    w = validate_weights(weights, returns.columns)
    if rebalance == "Daily":
        values = returns.to_numpy() @ w
    elif rebalance == "Buy and hold":
        holdings = (1 + returns).cumprod().mul(w, axis=1).sum(axis=1)
        values = holdings.div(holdings.shift(1, fill_value=1)).sub(1).to_numpy()
    else:
        raise ValueError("Unknown rebalancing policy.")
    return pd.Series(values, index=returns.index, name="Portfolio")


def drawdown(returns: pd.Series) -> pd.Series:
    wealth = (1 + returns).cumprod()
    # Include initial capital: a first-day loss is a drawdown too.
    return wealth / wealth.cummax().clip(lower=1) - 1


def historical_tail(returns: pd.Series, confidence: float = .95) -> tuple[float, float]:
    """Empirical inverse-CDF VaR and fractional worst-tail average, as signed losses."""
    if not .5 < confidence < 1:
        raise ValueError("Confidence must be between 50% and 100%.")
    losses = np.sort(-returns.to_numpy(dtype=float))
    n = len(losses)
    if n == 0 or not np.isfinite(losses).all():
        raise ValueError("Tail risk needs finite, nonempty returns.")
    var = losses[max(0, math.ceil(confidence * n) - 1)]
    mass = n * (1 - confidence)
    whole = int(math.floor(mass))
    fraction = mass - whole
    descending = losses[::-1]
    total = descending[:whole].sum()
    if fraction > 0:
        total += fraction * descending[whole]
    return float(var), float(total / mass)


def summary(returns: pd.Series, risk_free: float = .04, confidence: float = .95) -> dict:
    if not np.isfinite(risk_free) or risk_free <= -1:
        raise ValueError("Annual risk-free rate must be finite and above -100%.")
    total = float((1 + returns).prod() - 1)
    vol_daily = float(returns.std(ddof=1))
    var, es = historical_tail(returns, confidence)
    rf_daily = (1 + risk_free) ** (1 / TRADING_DAYS) - 1
    sharpe = ((returns.mean() - rf_daily) / vol_daily * np.sqrt(TRADING_DAYS)
              if vol_daily > 1e-12 else None)
    return {
        "total_return": total,
        "annualized_return": float((1 + total) ** (TRADING_DAYS / len(returns)) - 1),
        "annualized_volatility": vol_daily * np.sqrt(TRADING_DAYS),
        "sharpe_ratio": None if sharpe is None else float(sharpe),
        "max_drawdown": float(drawdown(returns).min()),
        "daily_var": var,
        "daily_expected_shortfall": es,
        "best_day": float(returns.max()),
        "worst_day": float(returns.min()),
        "observations": len(returns),
    }


def risk_contributions(returns: pd.DataFrame, weights) -> pd.DataFrame:
    """Euler contributions to volatility at the specified fixed weights."""
    w = validate_weights(weights, returns.columns)
    covariance = returns.cov().to_numpy() * TRADING_DAYS
    volatility = float(np.sqrt(max(0, w @ covariance @ w)))
    contributions = w * (covariance @ w) / volatility if volatility > 1e-12 else np.zeros(len(w))
    return pd.DataFrame({"Weight": w, "Volatility contribution": contributions,
                         "Risk share": contributions / volatility if volatility > 1e-12 else np.nan},
                        index=returns.columns)


def bootstrap_paths(returns: pd.Series, days: int = 252, simulations: int = 1000,
                    seed: int = 42) -> pd.DataFrame:
    """IID resampling of observed portfolio days; reproducible, not a forecast."""
    if not 1 <= days <= 756 or not 10 <= simulations <= 5000:
        raise ValueError("Choose 1–756 days and 10–5000 simulations.")
    rng = np.random.default_rng(seed)
    draws = rng.choice(returns.to_numpy(), size=(days, simulations), replace=True)
    paths = np.vstack([np.ones(simulations), (1 + draws).cumprod(axis=0)])
    return pd.DataFrame(np.quantile(paths, [.05, .5, .95], axis=1).T,
                        columns=["5th percentile", "Median", "95th percentile"]).rename_axis("Trading day")


def resample_indices(observations: int, days: int, simulations: int,
                     block_size: int, seed: int = 42) -> np.ndarray:
    """Circular block bootstrap: rows stay consecutive inside each sampled block."""
    if (not all(isinstance(v, (int, np.integer)) for v in
                [observations, days, simulations, block_size]) or
            observations < 2 or not 1 <= days <= 756 or
            not 10 <= simulations <= 5000 or not 1 <= block_size <= observations):
        raise ValueError("Use 2+ observations, 1–756 days, 10–5000 paths, and a valid block length.")
    rng = np.random.default_rng(seed)
    starts = rng.integers(0, observations, size=(math.ceil(days / block_size), simulations))
    offsets = np.arange(block_size)[None, :, None]
    return ((starts[:, None, :] + offsets) % observations).reshape(-1, simulations)[:days]


@dataclass
class Simulation:
    bands: pd.DataFrame
    loss_probability: float
    terminal_returns: np.ndarray


def simulate_assets(returns: pd.DataFrame, weights, days: int = 252,
                    simulations: int = 1000, block_size: int = 5,
                    rebalance: str = "Daily", seed: int = 42) -> Simulation:
    """Jointly sample asset rows, then apply the portfolio policy to each path."""
    w = validate_weights(weights, returns.columns)
    values = returns.to_numpy(dtype=float)
    if not np.isfinite(values).all() or (values <= -1).any():
        raise ValueError("Simulation needs finite asset returns above -100%.")
    if rebalance not in ["Daily", "Buy and hold"]:
        raise ValueError("Unknown rebalancing policy.")
    indices = resample_indices(len(returns), days, simulations, block_size, seed)
    wealth = np.ones((days + 1, simulations))
    holdings = np.tile(w, (simulations, 1))
    for day, sampled_rows in enumerate(indices, start=1):
        sampled = values[sampled_rows]
        if rebalance == "Daily":
            wealth[day] = wealth[day - 1] * (1 + sampled @ w)
        else:
            holdings *= 1 + sampled
            wealth[day] = holdings.sum(axis=1)
    bands = pd.DataFrame(np.quantile(wealth, [.05, .5, .95], axis=1).T,
                         columns=["5th percentile", "Median", "95th percentile"])
    bands.index.name = "Trading day"
    terminal = wealth[-1] - 1
    return Simulation(bands, float(np.mean(terminal < 0)), terminal)


def rolling_volatility(returns: pd.Series, window: int = 63) -> pd.Series:
    if not 2 <= window <= len(returns):
        raise ValueError("Rolling window must be between 2 and the number of returns.")
    return returns.rolling(window, min_periods=window).std(ddof=1).mul(np.sqrt(TRADING_DAYS))


def asset_statistics(returns: pd.DataFrame) -> pd.DataFrame:
    """Standalone asset statistics on the same dates used by the portfolio."""
    rows = []
    for name in returns.columns:
        metrics = summary(returns[name])
        rows.append({"Asset": name, "Total return": metrics["total_return"],
                     "Annualized return": metrics["annualized_return"],
                     "Annualized volatility": metrics["annualized_volatility"],
                     "Maximum drawdown": metrics["max_drawdown"]})
    return pd.DataFrame(rows).set_index("Asset")


@dataclass
class Analysis:
    prices: pd.DataFrame
    asset_returns: pd.DataFrame
    portfolio: pd.Series
    equal_weight: pd.Series
    metrics: dict
    contributions: pd.DataFrame
    dropped_dates: int


def analyze(prices, weights, risk_free=.04, confidence=.95, rebalance="Daily") -> Analysis:
    clean = validate_prices(prices)
    w = validate_weights(weights, clean.columns)
    returns = clean.pct_change(fill_method=None).iloc[1:]
    portfolio = portfolio_returns(returns, w, rebalance)
    equal = portfolio_returns(returns, np.ones(len(w)) / len(w), rebalance).rename("Equal weight")
    return Analysis(clean, returns, portfolio, equal, summary(portfolio, risk_free, confidence),
                    risk_contributions(returns, w), len(prices) - len(clean))
