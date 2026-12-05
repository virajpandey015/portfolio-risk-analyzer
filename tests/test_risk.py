import numpy as np
import pandas as pd
import pytest

from data import demo_prices, load_csv, parse_tickers, fetch_prices
from risk import (analyze, bootstrap_paths, drawdown, historical_tail,
                  portfolio_returns, risk_contributions, summary, validate_prices,
                  resample_indices, simulate_assets, rolling_volatility, asset_statistics)


def test_daily_and_buy_hold_match_hand_calculation():
    returns = pd.DataFrame({"A": [.1, -.1], "B": [0, .1]})
    daily = portfolio_returns(returns, [.5, .5])
    held = portfolio_returns(returns, [.5, .5], "Buy and hold")
    np.testing.assert_allclose(daily, [.05, 0], atol=1e-14)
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


def test_interior_missing_prices_rejected_instead_of_creating_multiday_returns():
    prices = demo_prices().iloc[:60].copy()
    prices.iloc[10, 0] = np.nan
    with pytest.raises(ValueError, match="interior"):
        analyze(prices, [.25] * 4)


def test_incomplete_edges_are_trimmed_and_reported():
    prices = demo_prices().iloc[:60].copy()
    prices.iloc[:2, 0] = np.nan
    prices.iloc[-1, 2] = np.nan
    result = analyze(prices, [.25] * 4)
    assert result.dropped_dates == 3
    assert len(result.portfolio) == 56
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


def test_simulation_keeps_joint_asset_moves_together():
    # Equal weights in exactly opposing moves must have zero daily return.
    r = pd.DataFrame({"A": [.1, -.05, .03, -.02], "B": [-.1, .05, -.03, .02]})
    simulation = simulate_assets(r, [.5, .5], days=21, block_size=2)
    np.testing.assert_allclose(simulation.bands, 1)
    assert simulation.loss_probability == 0


def test_simulation_buy_hold_respects_drifting_weights():
    r = pd.DataFrame({"A": [.1, .1], "B": [-.1, -.1]})
    held = simulate_assets(r, [.5, .5], days=2, block_size=1, rebalance="Buy and hold")
    daily = simulate_assets(r, [.5, .5], days=2, block_size=1)
    np.testing.assert_allclose(held.terminal_returns, .01)
    np.testing.assert_allclose(daily.terminal_returns, 0)


def test_blocks_are_consecutive_and_reproducible():
    indices = resample_indices(30, 23, 10, 5)
    np.testing.assert_array_equal(indices, resample_indices(30, 23, 10, 5))
    assert indices.shape == (23, 10)
    assert indices.min() >= 0 and indices.max() < 30
    for start in range(0, 23, 5):
        assert (np.diff(indices[start:start + 5], axis=0) % 30 == 1).all()


def test_simulation_loss_probability_and_ordered_bands():
    negative = simulate_assets(pd.DataFrame({"A": [-.01] * 30}), [1], days=21)
    assert negative.loss_probability == 1
    assert negative.bands["Median"].iloc[-1] == pytest.approx(.99**21)
    r = demo_prices().pct_change().dropna()
    a = simulate_assets(r, [.4, .2, .3, .1], days=63)
    b = simulate_assets(r, [.4, .2, .3, .1], days=63)
    pd.testing.assert_frame_equal(a.bands, b.bands)
    assert (a.bands["5th percentile"] <= a.bands["Median"]).all()
    assert (a.bands["Median"] <= a.bands["95th percentile"]).all()


@pytest.mark.parametrize("kwargs", [{"days": 0}, {"simulations": 1}, {"block_size": 31}, {"rebalance": "Unknown"}])
def test_simulation_rejects_invalid_parameters(kwargs):
    with pytest.raises(ValueError):
        simulate_assets(pd.DataFrame({"A": [.01] * 30}), [1], **kwargs)


def test_rolling_volatility_uses_only_prior_window():
    r = pd.Series([0, .1, -.1, .04, -.03])
    vol = rolling_volatility(r, 3)
    assert vol.iloc[:2].isna().all()
    assert vol.iloc[2] == pytest.approx(.1 * np.sqrt(252))
    modified = r.copy()
    modified.iloc[3:] = .5
    assert rolling_volatility(modified, 3).iloc[2] == vol.iloc[2]


def test_asset_comparison_has_correct_units_and_zero_volatility():
    assets = asset_statistics(pd.DataFrame({"Flat": [0.] * 30, "Growth": [.01] * 30}))
    assert assets.loc["Flat", "Annualized volatility"] == 0
    assert assets.loc["Growth", "Total return"] == pytest.approx(1.01**30 - 1)
    assert assets.loc["Growth", "Maximum drawdown"] == 0
