from io import BytesIO
import json
from zipfile import ZipFile
import numpy as np
import pandas as pd
import pytest
from data import demo_prices, load_csv, dataset_id, fetch_prices
from reporting import report_bundle, safe_csv
from risk import (analyze, normalize_weights, portfolio_path, summary, validate_prices, validate_returns,
                  simulate_assets, stress_test, risk_contributions, drawdown_episode)


@pytest.mark.parametrize("frequency", ["W-MON", "BMS", "3B"])
def test_sparse_prices_cannot_masquerade_as_daily(frequency):
    p = pd.DataFrame({"A": np.arange(40) + 100.}, index=pd.date_range("2023-01-02", periods=40, freq=frequency))
    with pytest.raises(ValueError, match="daily"):
        validate_prices(p)


def test_everyday_calendar_has_correct_annualization_and_rejects_wrong_calendar():
    p = pd.DataFrame({"A": 100 * 1.001**np.arange(60)}, index=pd.date_range("2024-01-01", periods=60))
    with pytest.raises(ValueError, match="Weekend"):
        analyze(p, [1])
    a = analyze(p, [1], periods_per_year=365)
    assert a.metrics["annualized_return"] == pytest.approx(1.001**365 - 1)


@pytest.mark.parametrize("index", [range(40), pd.date_range("2024-01-01 12:00", periods=40, freq="B")])
def test_numeric_or_intraday_dates_are_not_daily_closes(index):
    with pytest.raises(ValueError):
        validate_prices(pd.DataFrame({"A": [100.] * 40}, index=index))


@pytest.mark.parametrize("value", [float("nan"), float("inf"), -1., -1.1])
def test_invalid_returns_rejected_before_statistics(value):
    with pytest.raises(ValueError):
        summary(pd.Series([.01, value]))


@pytest.mark.parametrize("weights", [[0,0], [np.inf,1], [-1,2], [np.nan,1], ["x",1]])
def test_normalization_rejects_invalid_allocation(weights):
    with pytest.raises(ValueError):
        normalize_weights(weights)


def test_normalization_accepts_arbitrary_position_values():
    np.testing.assert_allclose(normalize_weights([3000,1000]), [.75,.25])


def test_costs_charge_both_buys_and_sells_without_future_information():
    r = pd.DataFrame({"A":[.1,-.1], "B":[0.,.1]})
    p = portfolio_path(r,[.5,.5],"Daily",10)
    # First wealth=1.05; targets=.525 each; trade .025+.025=.05; fee=.00005.
    assert p.wealth.iloc[-1] == pytest.approx(1.04995)
    assert p.turnover.iloc[0] == 0
    assert p.turnover.iloc[1] == pytest.approx(.05/1.05)
    assert p.costs.iloc[1] == pytest.approx(.00005/1.05)
    np.testing.assert_allclose(p.weights.sum(axis=1), 1, atol=1e-14)


def test_monthly_rebalances_at_first_new_month_observation():
    r=pd.DataFrame({"A":[.1,0.,-.1],"B":[0.,0.,.1]},index=pd.to_datetime(["2024-01-30","2024-01-31","2024-02-01"]))
    p=portfolio_path(r,[.5,.5],"Monthly",10)
    assert p.turnover.iloc[1] == 0
    assert p.turnover.iloc[2] == pytest.approx(.05/1.05)
    assert p.wealth.iloc[-1] == pytest.approx(1.04995)


def test_buy_hold_does_not_invent_rebalancing_fees():
    r=pd.DataFrame({"A":[.1,-.1],"B":[0.,.1]})
    p=portfolio_path(r,[.5,.5],"Buy and hold",100)
    assert p.costs.sum() == 0
    assert p.wealth.iloc[-1] == pytest.approx(1.045)
    assert p.weights.iloc[-1,0] == pytest.approx(.495/1.045)


def test_current_contributions_use_drifted_weights():
    a=analyze(demo_prices(),[.4,.2,.3,.1],rebalance="Buy and hold")
    expected=risk_contributions(a.asset_returns,a.path.weights.iloc[-1])
    pd.testing.assert_frame_equal(a.current_contributions,expected)
    assert not np.allclose(a.current_contributions["Weight"],a.contributions["Weight"])


def test_simulation_fees_reduce_terminal_wealth_for_same_sampled_paths():
    r=demo_prices().pct_change().dropna()
    free=simulate_assets(r,[.4,.2,.3,.1],days=63,fee_bps=0)
    paid=simulate_assets(r,[.4,.2,.3,.1],days=63,fee_bps=20)
    assert (paid.terminal_returns <= free.terminal_returns+1e-12).all()
    assert np.any(paid.terminal_returns < free.terminal_returns)


@pytest.mark.parametrize("shock", [[np.nan,0],[-1.1,0],[6,0],[0]])
def test_invalid_stress_inputs_rejected(shock):
    with pytest.raises(ValueError):
        stress_test([.5,.5],shock)


def test_stress_supports_complete_loss_and_exact_dollar_weighting():
    assert stress_test([.25,.75],[-1,-.2]) == pytest.approx(-.4)
    assert stress_test([.25,.75],[-1,-1]) == -1


def test_drawdown_recovery_includes_initial_capital():
    dates=pd.bdate_range("2024-01-01",periods=4)
    ep=drawdown_episode(pd.Series([-.2,.1,.1,.1],index=dates))
    assert ep["peak"] is None
    assert ep["trough"] == dates[0]
    assert ep["recovery"] == dates[3]


@pytest.mark.parametrize("csv", ["Date,A\n2024-01-01,1,2", "Date,A,B\n2024-01-01,1", "Date,A\n01/02/2024,1", "Date,A,A\n2024-01-01,1,2"])
def test_malformed_csv_is_rejected_without_silent_field_truncation(csv):
    with pytest.raises(ValueError):
        load_csv(csv)


def test_csv_bom_and_header_whitespace_are_normalized():
    raw=demo_prices().iloc[:40,:1].to_csv().replace("Date,Equity"," Date , Equity ")
    result=load_csv("\ufeff"+raw)
    assert list(result.columns)==["Equity"]


def test_dataset_identity_changes_with_prices_not_just_column_names():
    p=demo_prices()
    changed=p.copy();changed.iloc[0,0]+=1
    assert dataset_id(p)!=dataset_id(changed)
    assert dataset_id(p)==dataset_id(p.copy())


def test_market_rejects_future_dates_before_contacting_provider(monkeypatch):
    import yfinance
    monkeypatch.setattr(yfinance,"download",lambda *a,**k:pytest.fail("must not fetch"))
    with pytest.raises(ValueError,match="future"):
        fetch_prices(["SPY"],"2099-01-01","2100-01-01")


def test_provider_failure_has_friendly_message(monkeypatch):
    import yfinance
    def fail(*a,**k):
        raise RuntimeError("private provider internals")
    monkeypatch.setattr(yfinance,"download",fail)
    with pytest.raises(ValueError,match="could not be reached"):
        fetch_prices(["SPY"],"2024-01-01","2025-01-01")


def test_report_pack_is_complete_strict_json_and_escaped_html():
    p=demo_prices().rename(columns={"Equity":"<script>alert(1)</script>"})
    a=analyze(p,[.4,.2,.3,.1])
    payload,raw,html=report_bundle(a,{"source":"<img src=x onerror=alert(1)>","currency":"USD","research_notes":"My question: <script>notes</script>"},[.4,.2,.3,.1],a.equal_weight,"Equal weight")
    parsed=json.loads(raw,parse_constant=lambda x:pytest.fail("nonfinite JSON"))
    assert parsed["version"]=="3.0"
    assert parsed["settings"]["research_notes"] == "My question: <script>notes</script>"
    assert "<script>" not in html and "<img src=x" not in html
    assert "&lt;script&gt;" in html
    with ZipFile(BytesIO(payload)) as z:
        assert {"analysis.json","report.html","adjusted_prices.csv","daily_results.csv","allocation.csv","risk_contributions.csv","asset_statistics.csv"} <= set(z.namelist())
        exported=pd.read_csv(z.open("daily_results.csv"))
        assert len(exported)==len(a.portfolio)
        assert exported["Portfolio"].iloc[-1]==pytest.approx(a.portfolio.iloc[-1])


def test_csv_export_neutralizes_formula_headers_and_text_cells():
    f=pd.DataFrame({"=1+1":["@cmd","+formula"]},index=["-formula","safe"])
    csv=safe_csv(f).decode("utf-8-sig")
    assert "'=1+1" in csv and "'@cmd" in csv and "'-formula" in csv


def test_simulation_starts_at_latest_holdings_but_rebalances_to_target():
    r=pd.DataFrame({"A":[.1,.1],"B":[0.,0.]})
    sim=simulate_assets(r,[.9,.1],days=2,block_size=1,target_weights=[.5,.5])
    np.testing.assert_allclose(sim.terminal_returns,1.09*1.05-1,atol=1e-14)


def test_rebalancing_fee_is_self_financing_on_actual_trades():
    from risk import rebalance_holdings
    before=np.array([.88,.2])
    after,cost,traded=rebalance_holdings(before,np.array([.8,.2]),10)
    assert cost == pytest.approx(.000032/(1-.0006))
    assert cost == pytest.approx(np.abs(after-before).sum()*.001)
    assert after.sum()+cost == pytest.approx(before.sum())
