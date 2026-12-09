from pathlib import Path
import numpy as np
import pandas as pd
import pytest
from streamlit.testing.v1 import AppTest
from risk_detective import episodes, episode_impacts, chronological_trial
from time_machine import replay_frame

def test_disjoint_cases_and_unrecovered_episode():
    frame = pd.DataFrame({"Value":[100.,90.,80.,100.,110.,100.,90.]})
    cases = episodes(frame)
    assert len(cases) == 2
    assert cases[0]["depth"] == pytest.approx(-.2)
    assert cases[0]["end"] == 3
    assert cases[0]["peak"] == 0 and cases[0]["trough"] == 2 and cases[0]["recovery"] == 3
    assert cases[1]["peak"] == 4 and cases[1]["trough"] == 6 and cases[1]["recovery"] is None
    assert cases[1]["depth"] == pytest.approx(90/110-1)

def test_flat_or_growing_history_has_no_invented_case():
    assert episodes(pd.DataFrame({"Value":[100.,100.,101.,102.]})) == []

@pytest.mark.parametrize("policy",["Daily","Monthly","Buy and hold"])
def test_case_dollars_reconcile_even_with_fees_and_offsets(policy):
    r = pd.DataFrame({"A":[-.1,-.2,.05,.4],"B":[.01,.02,-.01,.03]},
                     index=pd.date_range("2024-01-30", periods=4))
    frame, impact = replay_frame(r, [.7,.3], policy, 100, 1000, "2024-01-29")
    case = episodes(frame)[0]
    contribution = episode_impacts(frame, impact, case)
    assert contribution.sum() == pytest.approx(frame.Value.iloc[case["trough"]]-frame.Value.iloc[case["peak"]])
    assert contribution["B"] > 0
    assert contribution["A"] < 0

def test_later_path_starts_fresh_and_training_does_not_use_later_values():
    dates = pd.date_range("2024-01-01", periods=31)
    r = pd.DataFrame({"A":np.repeat(.01,30),"B":np.repeat(-.002,30)},index=dates[1:])
    first = chronological_trial(r,[.6,.4],[.2,.8],20,1000,"Buy and hold",0,252,dates)
    changed = r.copy()
    changed.iloc[20:,0] = -.05
    second = chronological_trial(changed,[.6,.4],[.2,.8],20,1000,"Buy and hold",0,252,dates)
    pd.testing.assert_frame_equal(first["train_a"], second["train_a"])
    assert first["test_a"].Value.iloc[0] == 1000
    assert first["test_a"].index[0] == dates[20]
    assert first["test_a"].Value.iloc[1] == pytest.approx(1000*(1+.6*.01+.4*(-.002)))
    assert first["test_a"].Value.iloc[-1] != second["test_a"].Value.iloc[-1]

@pytest.mark.parametrize("cut",[0,9,21,30])
def test_trial_rejects_too_short_segments(cut):
    dates = pd.date_range("2024-01-01", periods=31)
    r = pd.DataFrame({"A":np.repeat(.01,30)},index=dates[1:])
    with pytest.raises(ValueError):
        chronological_trial(r,[1.],[1.],cut,1000,"Daily",0,252,dates)

def test_case_trial_notebook_and_time_machine_link():
    a = AppTest.from_file(Path(__file__).resolve().parents[1]/"main.py", default_timeout=90).run()
    a.button(key="open_notebook").click().run()
    a.button(key="open_detective").click().run()
    assert a.radio(key="view").value == "Risk Detective"
    assert not a.exception, [e.message for e in a.exception]
    assert not a.error
    next(x for x in a.text_area if x.label == "Case annotation").set_value("Investigate the decline").run()
    next(x for x in a.button if x.label == "Save this case").click().run()
    assert a.session_state["_detective_cases"][0]["annotation"] == "Investigate the decline"
    next(x for x in a.text_area if x.label == "My hypothesis").set_value("Try a different mix").run()
    next(x for x in a.button if x.label == "Lock this trial").click().run()
    assert not a.exception
    assert not any(x.label == "Save trial to evidence notebook" for x in a.button)
    next(x for x in a.button if x.label == "Reveal later-period results").click().run()
    assert not a.exception, [e.message for e in a.exception]
    next(x for x in a.button if x.label == "Save trial to evidence notebook").click().run()
    assert len(a.session_state["_detective_cases"]) == 2
    assert a.session_state["_detective_cases"][1]["hypothesis"] == "Try a different mix"
    next(x for x in a.button if x.label == "Explore this comparison in Time Machine").click().run()
    assert a.radio(key="view").value == "Time Machine"
    assert not a.exception, [e.message for e in a.exception]
    assert next(x for x in a.slider if x.label == "Replay date").value > 0
    a.radio(key="view").set_value("Data & report").run()
    assert not a.exception

def test_trial_metrics_respect_configured_risk_assumptions():
    dates = pd.date_range("2024-01-01", periods=31)
    r = pd.DataFrame({"A":np.tile([.01,-.02,.03],10)}, index=dates[1:])
    trial = chronological_trial(r,[1.],[1.],20,1000,"Daily",0,252,dates,risk_free=.1,confidence=.9)
    from risk import summary
    expected = summary(r.iloc[20:,0], risk_free=.1, confidence=.9, periods_per_year=252)
    assert trial["metrics_a"]["sharpe_ratio"] == pytest.approx(expected["sharpe_ratio"])
    assert trial["metrics_a"]["daily_var"] == pytest.approx(expected["daily_var"])
