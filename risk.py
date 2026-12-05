"""Validated, deterministic portfolio research calculations; independent of the UI."""
from __future__ import annotations
from dataclasses import dataclass
import math
import numpy as np
import pandas as pd

TRADING_DAYS = 252
POLICIES = ("Daily", "Monthly", "Buy and hold")


def validate_prices(prices: pd.DataFrame, minimum_rows: int = 31,
                    periods_per_year: int = 252) -> pd.DataFrame:
    if not isinstance(prices, pd.DataFrame) or prices.empty or not 1 <= prices.shape[1] <= 12:
        raise ValueError("Provide 1–12 assets with daily price history.")
    if len(prices) > 20000:
        raise ValueError("Use at most 20,000 daily price rows.")
    if periods_per_year not in (252, 365):
        raise ValueError("Choose a 252-day or 365-day calendar.")
    if not all(isinstance(c, str) and c.strip() and len(c) <= 60 for c in prices.columns):
        raise ValueError("Asset names must be nonempty text of at most 60 characters.")
    result = prices.copy()
    result.columns = result.columns.str.strip()
    if result.columns.duplicated().any():
        raise ValueError("Asset names must be unique after trimming spaces.")
    if pd.api.types.is_numeric_dtype(result.index.dtype):
        raise ValueError("Use calendar dates, not numeric row numbers.")
    try:
        index = pd.to_datetime(result.index, errors="raise", utc=True).tz_convert(None)
        if index.isna().any() or not index.equals(index.normalize()):
            raise ValueError("Use one closing price per calendar date, without times.")
        result.index = index.rename("Date")
        if any(pd.api.types.is_bool_dtype(t) for t in result.dtypes):
            raise ValueError("Boolean values are not prices.")
        result = result.apply(pd.to_numeric, errors="raise").astype(float)
    except (ValueError, TypeError, OverflowError) as exc:
        raise ValueError("Dates and prices must be valid daily dates and numeric values.") from exc
    if result.index.duplicated().any():
        raise ValueError("Each date must be valid and unique.")
    values = result.to_numpy()
    if np.isinf(values).any() or (values[~np.isnan(values)] <= 0).any():
        raise ValueError("Prices must be positive and finite.")
    result = result.sort_index()
    complete = result.notna().all(axis=1)
    if not complete.any():
        raise ValueError("No complete price dates are shared by all assets.")
    first, last = result.index[complete][[0, -1]]
    common = result.loc[first:last]
    if common.isna().any().any():
        count = int(common.isna().any(axis=1).sum())
        raise ValueError(f"Missing prices on {count} interior dates. Repair those rows or use assets with a common daily calendar; gaps cannot be counted as daily returns.")
    if len(common) < minimum_rows:
        raise ValueError(f"Need at least {minimum_rows} complete price dates shared by all assets.")
    gaps = common.index.to_series().diff().dropna().dt.days
    if periods_per_year == 252 and (common.index.dayofweek >= 5).any():
        raise ValueError("Weekend prices found. Choose the 365-day calendar for every-day markets, or upload weekday prices.")
    if periods_per_year == 365 and not (common.index.dayofweek >= 5).any():
        raise ValueError("The 365-day calendar requires daily observations including weekends. Use 252 for weekday markets.")
    if gaps.median() > (2 if periods_per_year == 252 else 1) or (gaps > 7).any():
        raise ValueError("Data must contain daily observations. Weekly, monthly, or widely spaced prices cannot be annualized as daily data.")
    common = common.copy()
    common.attrs["trimmed_dates"] = len(result) - len(common)
    return common


def validate_weights(weights, columns) -> np.ndarray:
    try:
        w = np.asarray(weights, dtype=float)
    except (TypeError, ValueError) as exc:
        raise ValueError("Weights must be numeric.") from exc
    if w.ndim != 1 or len(w) != len(columns) or len(w) == 0:
        raise ValueError("Provide exactly one weight per asset.")
    if not np.isfinite(w).all() or (w < 0).any() or not np.isclose(w.sum(), 1, atol=1e-6, rtol=0):
        raise ValueError("Weights must be nonnegative, finite, and sum to 100%.")
    return w / w.sum()


def normalize_weights(weights) -> np.ndarray:
    try:
        w = np.asarray(weights, dtype=float)
    except (TypeError, ValueError) as exc:
        raise ValueError("Enter numeric allocations.") from exc
    if w.ndim != 1 or not np.isfinite(w).all() or (w < 0).any() or not np.isfinite(w.sum()) or w.sum() <= 0:
        raise ValueError("Enter positive total allocation with no negative or missing weights.")
    return w / w.sum()


def validate_returns(returns):
    try:
        values = np.asarray(returns, dtype=float)
    except (ValueError, TypeError) as exc:
        raise ValueError("Returns must be numeric.") from exc
    if values.ndim not in (1, 2) or values.shape[0] < 2 or not np.isfinite(values).all() or (values <= -1).any():
        raise ValueError("Use at least two finite daily returns, all greater than -100%.")
    return values


def validate_settings(rebalance="Daily", fee_bps=0., periods_per_year=252):
    if rebalance not in POLICIES:
        raise ValueError("Unknown rebalancing policy.")
    if not np.isfinite(fee_bps) or not 0 <= fee_bps <= 100:
        raise ValueError("Trading costs must be between 0 and 100 basis points per dollar traded.")
    if periods_per_year not in (252, 365):
        raise ValueError("Choose a 252-day or 365-day calendar.")


def rebalance_holdings(holdings, targets, fee_bps):
    """Self-financing rebalance; solve fees on actual buys and sells after fees."""
    total = np.sum(holdings, axis=-1)
    rate = fee_bps / 10000
    cost = np.zeros_like(total, dtype=float)
    for _ in range(12):
        new = np.sum(np.abs((total - cost)[..., None] * targets - holdings), axis=-1) * rate
        cost = new
    updated = (total - cost)[..., None] * targets
    traded = np.sum(np.abs(updated - holdings), axis=-1)
    return updated, cost, traded


@dataclass
class PortfolioPath:
    returns: pd.Series
    wealth: pd.Series
    weights: pd.DataFrame
    turnover: pd.Series
    costs: pd.Series


def portfolio_path(returns: pd.DataFrame, weights, rebalance="Daily", fee_bps=0.) -> PortfolioPath:
    values = validate_returns(returns)
    w = validate_weights(weights, returns.columns)
    validate_settings(rebalance, fee_bps)
    if rebalance == "Monthly" and not isinstance(returns.index, pd.DatetimeIndex):
        raise ValueError("Monthly rebalancing requires dated daily returns.")
    holdings = w.copy()
    previous = 1.
    changes, wealth, history, turnover, costs = [], [], [], [], []
    months = returns.index.to_period("M") if rebalance == "Monthly" else None
    with np.errstate(over="ignore", invalid="ignore", divide="ignore"):
        for day, row in enumerate(values):
            trade = 0.
            cost = 0.
            due = day > 0 and (rebalance == "Daily" or
                                     (rebalance == "Monthly" and months[day] != months[day - 1]))
            if due:
                # Both buys and sells are charged. Initial construction is excluded.
                holdings, cost, trade = rebalance_holdings(holdings, w, fee_bps)
                cost, trade = float(cost), float(trade)
            holdings *= 1 + row
            total = float(holdings.sum())
            if not np.isfinite(total) or total <= 0:
                raise ValueError("Price changes exceed the supported numerical range. Check adjustment errors or extreme prices.")
            changes.append(total / previous - 1)
            wealth.append(total)
            history.append(holdings / total)
            turnover.append(trade / previous)
            costs.append(cost / previous)
            previous = total
    return PortfolioPath(pd.Series(changes, index=returns.index, name="Portfolio"),
                         pd.Series(wealth, index=returns.index, name="Wealth"),
                         pd.DataFrame(history, index=returns.index, columns=returns.columns),
                         pd.Series(turnover, index=returns.index, name="Traded fraction"),
                         pd.Series(costs, index=returns.index, name="Cost fraction"))


def portfolio_returns(returns, weights, rebalance="Daily", fee_bps=0.):
    return portfolio_path(returns, weights, rebalance, fee_bps).returns


def wealth_curve(returns):
    validate_returns(returns)
    with np.errstate(over="ignore", invalid="ignore", divide="ignore"):
        wealth = np.exp(np.log1p(returns).cumsum())
    if not np.isfinite(wealth).all() or (wealth <= 0).any():
        raise ValueError("Returns exceed the supported numerical range.")
    return wealth


def drawdown(returns):
    wealth = wealth_curve(returns)
    return wealth / wealth.cummax().clip(lower=1) - 1


def historical_tail(returns, confidence=.95):
    values = validate_returns(returns)
    if values.ndim != 1:
        raise ValueError("Tail risk needs a single return series.")
    if not np.isfinite(confidence) or not .5 < confidence < 1:
        raise ValueError("Confidence must be between 50% and 100%.")
    losses = np.sort(-values)
    n = len(losses)
    var = losses[math.ceil(confidence * n) - 1]
    mass = n * (1 - confidence)
    whole = int(math.floor(mass))
    fraction = mass - whole
    worst = losses[::-1]
    total = worst[:whole].sum()
    if fraction > 0:
        total += fraction * worst[whole]
    return float(var), float(total / mass)


def summary(returns, risk_free=.04, confidence=.95, periods_per_year=252):
    validate_returns(returns)
    validate_settings(periods_per_year=periods_per_year)
    if not np.isfinite(risk_free) or not -1 < risk_free <= 1:
        raise ValueError("Annual risk-free rate must be greater than -100% and at most 100%.")
    r = pd.Series(returns, copy=False)
    wealth = wealth_curve(r)
    log_growth = float(np.log1p(r).sum())
    with np.errstate(over="ignore", invalid="ignore"):
        annualized = float(np.expm1(log_growth * periods_per_year / len(r)))
    if not np.isfinite(annualized):
        raise ValueError("Annualized growth exceeds the supported numerical range. Check your prices.")
    daily_vol = float(r.std(ddof=1))
    var, es = historical_tail(r, confidence)
    rf_daily = math.expm1(math.log1p(risk_free) / periods_per_year)
    sharpe = float((r.mean() - rf_daily) / daily_vol * math.sqrt(periods_per_year)) if daily_vol > 1e-12 else None
    downside = float(np.sqrt(np.mean(np.minimum(r - rf_daily, 0) ** 2)))
    if not np.isfinite(daily_vol) or not np.isfinite(downside):
        raise ValueError("Risk estimates exceed the supported numerical range. Check extreme returns.")
    sortino = float((r.mean() - rf_daily) / downside * math.sqrt(periods_per_year)) if downside > 1e-12 else None
    return {"total_return": float(wealth.iloc[-1] - 1), "annualized_return": annualized,
            "annualized_volatility": daily_vol * math.sqrt(periods_per_year),
            "sharpe_ratio": sharpe, "sortino_ratio": sortino,
            "max_drawdown": float(drawdown(r).min()), "daily_var": var,
            "daily_expected_shortfall": es, "best_day": float(r.max()),
            "worst_day": float(r.min()), "positive_days": float((r > 0).mean()),
            "observations": len(r)}


def risk_contributions(returns, weights, periods_per_year=252):
    validate_returns(returns)
    validate_settings(periods_per_year=periods_per_year)
    w = validate_weights(weights, returns.columns)
    covariance = returns.cov().to_numpy() * periods_per_year
    if not np.isfinite(covariance).all():
        raise ValueError("Covariance exceeds the supported numerical range. Check extreme price changes.")
    volatility = float(np.sqrt(max(0, w @ covariance @ w)))
    contribution = w * (covariance @ w) / volatility if volatility > 1e-12 else np.zeros(len(w))
    return pd.DataFrame({"Weight": w, "Volatility contribution": contribution,
                         "Risk share": contribution / volatility if volatility > 1e-12 else np.nan}, index=returns.columns)


def resample_indices(observations, days, simulations, block_size, seed=42):
    if (not all(isinstance(v, (int, np.integer)) and not isinstance(v, bool) for v in
                [observations, days, simulations, block_size]) or observations < 2 or
            not 1 <= days <= 756 or not 10 <= simulations <= 5000 or not 1 <= block_size <= observations):
        raise ValueError("Use 2+ observations, 1–756 days, 10–5000 paths, and a valid block length.")
    rng = np.random.default_rng(seed)
    starts = rng.integers(0, observations, size=(math.ceil(days / block_size), simulations))
    return ((starts[:, None, :] + np.arange(block_size)[None, :, None]) % observations).reshape(-1, simulations)[:days]


@dataclass
class Simulation:
    bands: pd.DataFrame
    loss_probability: float
    terminal_returns: np.ndarray
    drawdown_quantiles: np.ndarray


def simulate_assets(returns, weights, days=252, simulations=1000, block_size=5,
                    rebalance="Daily", seed=42, fee_bps=0., periods_per_year=252, target_weights=None):
    values = validate_returns(returns)
    w = validate_weights(weights, returns.columns)
    validate_settings(rebalance, fee_bps, periods_per_year)
    target = w if target_weights is None else validate_weights(target_weights, returns.columns)
    indices = resample_indices(len(returns), days, simulations, block_size, seed)
    wealth = np.ones((days + 1, simulations))
    holdings = np.tile(w, (simulations, 1))
    interval = 21 if periods_per_year == 252 else 30
    with np.errstate(over="ignore", invalid="ignore", divide="ignore"):
        for day, sampled_rows in enumerate(indices):
            if day > 0 and (rebalance == "Daily" or (rebalance == "Monthly" and day % interval == 0)):
                holdings, _, _ = rebalance_holdings(holdings, target, fee_bps)
            holdings *= 1 + values[sampled_rows]
            wealth[day + 1] = holdings.sum(axis=1)
    if not np.isfinite(wealth).all() or (wealth <= 0).any():
        raise ValueError("Simulated paths exceeded the supported numerical range. Check extreme price moves or shorten the horizon.")
    bands = pd.DataFrame(np.quantile(wealth, [.05, .5, .95], axis=1).T,
                         columns=["5th percentile", "Median", "95th percentile"]).rename_axis("Trading day")
    terminal = wealth[-1] - 1
    worst_dd = (wealth / np.maximum.accumulate(wealth, axis=0) - 1).min(axis=0)
    return Simulation(bands, float(np.mean(terminal < -1e-12)), terminal,
                      np.quantile(worst_dd, [.05, .5, .95]))


def bootstrap_paths(returns, days=252, simulations=1000, seed=42):
    series = pd.Series(returns, name="Portfolio")
    return simulate_assets(series.to_frame(), [1], days, simulations, 1, seed=seed).bands


def rolling_volatility(returns, window=63, periods_per_year=252):
    validate_returns(returns)
    validate_settings(periods_per_year=periods_per_year)
    if not isinstance(window, (int, np.integer)) or not 2 <= window <= len(returns):
        raise ValueError("Rolling window must be between 2 and the number of returns.")
    return returns.rolling(window, min_periods=window).std(ddof=1) * math.sqrt(periods_per_year)


def asset_statistics(returns, periods_per_year=252):
    rows = []
    for name in returns.columns:
        m = summary(returns[name], periods_per_year=periods_per_year)
        rows.append({"Asset": name, "Total return": m["total_return"],
                     "Annualized return": m["annualized_return"],
                     "Annualized volatility": m["annualized_volatility"],
                     "Maximum drawdown": m["max_drawdown"]})
    return pd.DataFrame(rows).set_index("Asset")


def drawdown_episode(returns):
    dd = drawdown(returns)
    trough = dd.idxmin()
    if dd.min() >= -1e-12:
        return {"peak": None, "trough": None, "recovery": None, "depth": 0.}
    before = wealth_curve(returns).loc[:trough]
    high = max(1., before.max())
    peaks = before[before >= high * (1 - 1e-12)]
    peak = peaks.index[-1] if not peaks.empty else None
    after = wealth_curve(returns).loc[trough:]
    recovered = after[after >= high * (1 - 1e-12)]
    return {"peak": peak, "trough": trough,
            "recovery": recovered.index[0] if not recovered.empty else None, "depth": float(dd.min())}


def stress_test(weights, shocks):
    w = validate_weights(weights, range(len(weights)))
    s = np.asarray(shocks, dtype=float)
    if s.ndim != 1 or len(s) != len(w) or not np.isfinite(s).all() or (s < -1).any() or (s > 5).any():
        raise ValueError("Enter one finite shock per asset, between -100% and +500%.")
    return float(w @ s)


@dataclass
class Analysis:
    prices: pd.DataFrame
    asset_returns: pd.DataFrame
    portfolio: pd.Series
    equal_weight: pd.Series
    metrics: dict
    contributions: pd.DataFrame
    dropped_dates: int
    path: PortfolioPath
    current_contributions: pd.DataFrame
    periods_per_year: int


def analyze(prices, weights, risk_free=.04, confidence=.95, rebalance="Daily", fee_bps=0., periods_per_year=252):
    clean = validate_prices(prices, periods_per_year=periods_per_year)
    w = validate_weights(weights, clean.columns)
    returns = clean.pct_change(fill_method=None).iloc[1:]
    validate_returns(returns)
    path = portfolio_path(returns, w, rebalance, fee_bps)
    equal = portfolio_returns(returns, np.ones(len(w)) / len(w), rebalance, fee_bps).rename("Equal weight")
    return Analysis(clean, returns, path.returns, equal, summary(path.returns, risk_free, confidence, periods_per_year),
                    risk_contributions(returns, w, periods_per_year), len(prices) - len(clean), path,
                    risk_contributions(returns, path.weights.iloc[-1], periods_per_year), periods_per_year)
