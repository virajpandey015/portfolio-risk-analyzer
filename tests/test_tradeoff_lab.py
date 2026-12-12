from pathlib import Path
import numpy as np
import pandas as pd
import pytest
from streamlit.testing.v1 import AppTest
from risk import summary
from time_machine import replay_frame
from tradeoff_lab import transfer_weights, rough_day_evidence, experiment, gap_diagnostics
from evidence_notebook import evidence_rows, filter_evidence


def test_transfer_preserves_other_assets_and_total():
    original = np.array([60.,30.,10.])
    changed = transfer_weights(original,0,1,.15)
    np.testing.assert_allclose(changed,[.45,.45,.1])
    np.testing.assert_array_equal(original,[60.,30.,10.])
    assert changed.sum() == pytest.approx(1)


def test_zero_and_full_transfer():
    np.testing.assert_allclose(transfer_weights([.6,.4],0,1,0),[.6,.4])
    np.testing.assert_allclose(transfer_weights([.6,.4],0,1,.6),[0,1])


@pytest.mark.parametrize("donor,receiver,amount",[(0,0,.1),(-1,1,.1),(0,3,.1),(True,1,.1),(0,1,-.1),(0,1,.7),(0,1,np.nan),(0,1,True)])
def test_invalid_transfer_rejected(donor,receiver,amount):
    with pytest.raises(ValueError):
        transfer_weights([.6,.4],donor,receiver,amount)


@pytest.mark.parametrize("policy",["Daily","Monthly","Buy and hold"])
def test_experiment_uses_same_costs_calendar_and_risk_assumptions(policy):
    dates = pd.date_range("2024-01-28",periods=7)
    returns = pd.DataFrame({"A":[.1,-.2,.15,-.1,.2,-.1],"B":[-.02,.05,-.03,.02,-.01,.04]},index=dates[1:])
    settings = {"rebalance":policy,"cost_bps_per_dollar_traded":100,
                "annual_risk_free":.1,"loss_confidence":.9,"periods_per_year":365}
    changed,frame,impacts,metrics = experiment(returns,[.7,.3],0,1,.2,1000,settings,dates[0])
    expected,_ = replay_frame(returns,[.5,.5],policy,100,1000,dates[0])
    pd.testing.assert_frame_equal(frame,expected)
    expected_metrics = summary(frame["Daily return"].iloc[1:],risk_free=.1,confidence=.9,periods_per_year=365)
    for name,expected_value in expected_metrics.items():
        if expected_value is None:
            assert metrics[name] is None
        else:
            assert metrics[name] == pytest.approx(expected_value)
    np.testing.assert_allclose(impacts.sum(axis=1),frame.Value.diff().fillna(0),atol=1e-8)
    np.testing.assert_allclose(changed,[.5,.5])


def test_rough_days_chosen_only_from_original_and_skip_start():
    dates = pd.date_range("2024-01-01",periods=6)
    a = pd.DataFrame({"Daily return":[0,-.1,.02,-.1,.01,.03]},index=dates)
    b = pd.DataFrame({"Daily return":[0,-.05,-.9,-.2,.01,.03]},index=dates)
    rough = rough_day_evidence(a,b,.4)
    assert rough.index.tolist() == [dates[1],dates[3]]
    np.testing.assert_allclose(rough.Difference,[.05,-.1])
    # B's worst day must not influence which dates were selected.
    b.iloc[2,0] = -.99
    pd.testing.assert_frame_equal(rough,rough_day_evidence(a,b,.4))


def test_rough_days_round_up_and_keep_positive_days_if_sample_positive():
    dates = pd.date_range("2024-01-01",periods=22)
    a = pd.DataFrame({"Daily return":np.r_[0,np.arange(1,22)/1000]},index=dates)
    rough = rough_day_evidence(a,a)
    assert len(rough) == 2
    assert (rough["Original return"] > 0).all()
    assert rough.Difference.sum() == 0


def test_rough_days_reject_mismatched_dates():
    a = pd.DataFrame({"Daily return":[0,.01,-.01]},index=pd.date_range("2024-01-01",periods=3))
    with pytest.raises(ValueError):
        rough_day_evidence(a,a.shift(1,freq="D"))


def test_notebook_search_type_dataset_and_summary_preserve_original_position():
    records = [
        {"type":"rolling_window","end":"2024-02-01","annotation":"A rough stretch","settings":{"dataset_id":"one","source":"Demo"}},
        {"type":"allocation_transfer","to_asset":"BOND","annotation":"Less movement","settings":{"dataset_id":"two","analysis_end":"2024-04-01","source":"Uploaded"}},
        {"type":"drawdown_case","trough":"2023-12-01","annotation":"Check","settings":{"dataset_id":"one"}}]
    assert filter_evidence(records," bond ")[0][0] == 1
    assert filter_evidence(records,kind="Window finding",dataset_id="one") == [(0,records[0])]
    assert filter_evidence(records,"no match") == []
    assert [i for i,_ in filter_evidence(records,dataset_id="one")] == [0,2]
    rows = evidence_rows(records)
    assert rows.Date.tolist() == ["2024-02-01","2024-04-01","2023-12-01"]
    assert evidence_rows([]).empty


def test_tradeoff_save_search_remove_and_replay():
    a = AppTest.from_file(Path(__file__).resolve().parents[1]/"main.py",default_timeout=90).run()
    a.button(key="open_notebook").click().run()
    a.button(key="open_detective").click().run()
    assert not a.exception, [e.message for e in a.exception]
    assert not a.error
    next(x for x in a.text_area if x.label=="Tradeoff finding").set_value("Testing a smaller growth holding").run()
    next(x for x in a.button if x.label=="Save tradeoff finding").click().run()
    assert not a.exception, [e.message for e in a.exception]
    record = a.session_state["_detective_cases"][-1]
    assert record["type"] == "allocation_transfer"
    assert record["amount"] == pytest.approx(.05)
    assert sum(record["weights_b"]) == pytest.approx(1)
    assert record["rough_dates"]
    a.text_input(key="evidence_search").set_value("no matching evidence").run()
    assert any("No findings match" in x.value for x in a.info)
    a.text_input(key="evidence_search").set_value("smaller growth").run()
    assert any("Allocation experiment" in x.label for x in a.expander)
    next(x for x in a.button if x.label=="Replay this allocation experiment").click().run()
    assert a.radio(key="view").value == "Time Machine"
    assert not a.exception, [e.message for e in a.exception]
    a.radio(key="view").set_value("Risk Detective").run()
    next(x for x in a.button if x.label=="Remove this finding").click().run()
    assert not a.session_state["_detective_cases"]
    assert not a.exception, [e.message for e in a.exception]


def test_gap_streaks_reset_on_ties_and_exclude_common_start():
    dates = pd.date_range("2024-01-01",periods=7)
    a = pd.DataFrame({"Value":[100.]*7},index=dates)
    b = pd.DataFrame({"Value":[100,90,80,100,90,110,120]},index=dates)
    stats = gap_diagnostics(a,b)
    assert stats["days_ahead"] == 2
    assert stats["observations"] == 6
    assert stats["longest_behind"] == 2
    assert stats["lowest_relative_gap"] == pytest.approx(-.2)
    assert stats["highest_relative_gap"] == pytest.approx(.2)


def test_gap_equal_paths_have_no_false_advantage():
    a = pd.DataFrame({"Value":[100.,110.,120.]},index=pd.date_range("2024-01-01",periods=3))
    stats = gap_diagnostics(a,a)
    assert stats["days_ahead"] == 0
    assert stats["longest_behind"] == 0
    assert stats["lowest_relative_gap"] == 0


@pytest.mark.parametrize("values",[[100,0,110],[100,np.inf,110],[100,-1,110]])
def test_gap_invalid_wealth_rejected(values):
    dates = pd.date_range("2024-01-01",periods=3)
    a = pd.DataFrame({"Value":[100.,100.,100.]},index=dates)
    b = pd.DataFrame({"Value":values},index=dates)
    with pytest.raises(ValueError):
        gap_diagnostics(a,b)


def test_gap_overflow_rejected_before_export():
    dates = pd.date_range("2024-01-01",periods=3)
    a = pd.DataFrame({"Value":[1.,1e-300,1.]},index=dates)
    b = pd.DataFrame({"Value":[1.,1e300,1.]},index=dates)
    with pytest.raises(ValueError):
        gap_diagnostics(a,b)
