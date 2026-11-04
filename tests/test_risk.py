import numpy as np
import pandas as pd
import pytest

from data import demo_prices, load_csv, parse_tickers, fetch_prices
from risk import (analyze, bootstrap_paths, drawdown, historical_tail,
                  portfolio_returns, risk_contributions, summary, validate_prices)


def test_daily_and_buy_hold_match_hand_calculation():
    returns = pd.DataFrame({"A": [.1, -.1], "B": [0, .1]})
    daily = portfolio_returns(returns, [.5, .5])
    held = portfolio_returns(returns, [.5, .5], "Buy and hold")
    np.testing.assert_allclose(daily, [.05, 0])
    # A finishes at .495 initial capital, B at .55: total wealth 1.045.
    assert (1 + held).prod() == pytest.approx(1.045)
    assert held.iloc[1] == pytest.approx(1.045 / 1.05 - 1)


def test_drawdown_counts_first_day_loss():
    np.testing.assert_allclose(drawdown(pd.Series([-.2, .1])), [-.2, -.12])


def test_tail_risk_exact_fractional_and_signed_losses():
    returns = pd.Series([-.1, -.05, 0, .1])
    assert historical_tail(returns, .75) == pytest.approx((.05, .1))
    assert historical_tail(returns, .6) == pytest.approx((.05, (.1 + .6 * .05) / 1.6))
    assert historical_tail(pd.Series([.01, .02, .03]), .95) == pytest.approx((-.01, -.01))


def test_summary_known_growth_and_zero_volatility():
    metrics = summary(pd.Series([.01] * 252), risk_free=0)
    assert metrics["annualized_return"] == pytest.approx(1.01**252 - 1)
    assert metrics["max_drawdown"] == 0
    assert metrics["sharpe_ratio"] is None


def test_euler_contributions_add_to_portfolio_volatility():
    r = demo_prices().pct_change().dropna()
    weights = [.4, .3, .2, .1]
    contributions = risk_contributions(r, weights)
    expected = portfolio_returns(r, weights).std(ddof=1) * np.sqrt(252)
    assert contributions["Volatility contribution"].sum() == pytest.approx(expected)
    assert contributions["Risk share"].sum() == pytest.approx(1)


@pytest.mark.parametrize("weights", [[.5, .5], [.4, .3, .2, .2], [-.1, .5, .3, .3], [np.nan, .3, .3, .4]])
def test_bad_weights_rejected(weights):
    with pytest.raises(ValueError):
        analyze(demo_prices(), weights)


def test_cleaning_aligns_without_filling_and_reports_drops():
    prices = demo_prices().iloc[:60].copy()
    prices.iloc[10, 0] = np.nan
    result = analyze(prices, [.25] * 4)
    assert result.dropped_dates == 1
    assert len(result.portfolio) == 58
    assert not result.prices.isna().any().any()


@pytest.mark.parametrize("bad", [0, -1, np.inf, "oops"])
def test_invalid_prices_rejected(bad):
    prices = demo_prices().astype(object)
    prices.iloc[5, 0] = bad
    with pytest.raises(ValueError):
        validate_prices(prices)


def test_duplicate_dates_short_history_and_sparse_data_rejected():
    prices = demo_prices()
    with pytest.raises(ValueError, match="unique"):
        validate_prices(pd.concat([prices, prices.iloc[:1]]))
    with pytest.raises(ValueError, match="31"):
        validate_prices(prices.iloc[:20])
    with pytest.raises(ValueError, match="daily"):
        validate_prices(prices.iloc[::20])


def test_csv_roundtrip_and_duplicate_columns():
    prices = demo_prices()
    pd.testing.assert_frame_equal(load_csv(prices.to_csv()), prices, check_freq=False)
    with pytest.raises(ValueError, match="unique"):
        load_csv("Date,A,A\n2024-01-01,1,2")
    with pytest.raises(ValueError, match="Date"):
        load_csv("date,A\n2024-01-01,1")
    with pytest.raises(ValueError):
        load_csv(b"\xff")


def test_paths_reproducible_and_ordered():
    r = analyze(demo_prices(), [.25] * 4).portfolio
    a = bootstrap_paths(r, days=21)
    pd.testing.assert_frame_equal(a, bootstrap_paths(r, days=21))
    np.testing.assert_allclose(a.iloc[0], 1)
    assert (a["5th percentile"] <= a["Median"]).all()
    assert (a["Median"] <= a["95th percentile"]).all()


def test_tickers_validated():
    assert parse_tickers("spy, brk-b") == ["SPY", "BRK-B"]
    for invalid in ["", "SPY,spy", "<script>"]:
        with pytest.raises(ValueError):
            parse_tickers(invalid)


def test_market_import_uses_adjusted_prices_and_preserves_ticker_order(monkeypatch):
    import yfinance
    expected = demo_prices().iloc[:60, :2].rename(columns={"Equity": "SPY", "Growth": "QQQ"})

    def fake_download(tickers, **kwargs):
        assert kwargs["auto_adjust"] is True
        return pd.concat({"Close": expected[["QQQ", "SPY"]]}, axis=1)

    monkeypatch.setattr(yfinance, "download", fake_download)
    actual = fetch_prices(["SPY", "QQQ"], "2022-01-01", "2023-01-01")
    pd.testing.assert_frame_equal(actual, expected)


def test_market_import_rejects_partial_download(monkeypatch):
    import yfinance
    prices = demo_prices().iloc[:60, :1].rename(columns={"Equity": "SPY"})
    monkeypatch.setattr(yfinance, "download", lambda *a, **k: pd.concat({"Close": prices}, axis=1))
    with pytest.raises(ValueError, match="QQQ"):
        fetch_prices(["SPY", "QQQ"], "2022-01-01", "2023-01-01")
