import json
import numpy as np
import pandas as pd
import pytest
from streamlit.testing.v1 import AppTest
from pathlib import Path
from time_machine import replay_frame, landmarks, discovery_record
from data import demo_prices
from risk import analyze

@pytest.mark.parametrize("policy", ["Buy and hold", "Daily", "Monthly"])
@pytest.mark.parametrize("fee", [0., 100.])
def test_daily_impacts_reconcile_including_fee_timing(policy, fee):
    idx = pd.to_datetime(["2024-01-30", "2024-01-31", "2024-02-01", "2024-02-02"])
    r = pd.DataFrame({"A":[.1, -.1, .05, .02], "B":[0., .02, -.04, 0.]}, index=idx)
    frame, impact = replay_frame(r, [.6,.4], policy, fee, 1000., "2024-01-29")
    assert frame.Value.iloc[0] == 1000.
    assert impact.iloc[1]["A"] == pytest.approx(60)
    assert impact.iloc[1]["B"] == 0
    np.testing.assert_allclose(impact.sum(axis=1), frame.Value.diff().fillna(0), atol=1e-9)
    if fee and policy != "Buy and hold":
        assert (impact["Trading costs"] < 0).any()
    assert (frame.Drawdown <= 0).all()

def test_no_future_return_leaks_into_a_prefix():
    r = pd.DataFrame({"A":[-.1, .2, -.4, .8]}, index=pd.date_range("2024-01-02", periods=4))
    first, _ = replay_frame(r, [1.], "Buy and hold", 0, 100, "2024-01-01")
    r.iloc[-1] = -.9
    second, _ = replay_frame(r, [1.], "Buy and hold", 0, 100, "2024-01-01")
    pd.testing.assert_frame_equal(first.iloc[:-1], second.iloc[:-1])

def test_landmarks_and_recovery_include_initial_capital():
    r = pd.DataFrame({"A":[-.2, .125, 1/9, .1]}, index=pd.date_range("2024-01-02", periods=4))
    frame, impact = replay_frame(r, [1.], "Buy and hold", 0, 100, "2024-01-01")
    marks = landmarks(frame)
    assert marks["Roughest day"] == 1
    assert marks["Deepest dip"] == 1
    assert marks["Recovery"] == 3
    note = discovery_record(frame, frame, impact, 1, [("A",1.)], [("A",1.)], {"source":"test"}, "<script>my note</script>")
    assert note["timeline_a"]["value"] == pytest.approx(80)
    assert note["difference_b_minus_a"] == 0
    assert json.loads(json.dumps(note, allow_nan=False))["date"] == "2024-01-02"

def test_zero_return_history_has_no_fake_recovery():
    r = pd.DataFrame({"A":[0.,0.]}, index=pd.date_range("2024-01-02", periods=2))
    frame, _ = replay_frame(r, [1.], "Daily", 0, 100, "2024-01-01")
    assert "Recovery" not in landmarks(frame)

def test_player_renders_forks_and_saves_real_snapshot():
    a = AppTest.from_file(Path(__file__).resolve().parents[1] / "main.py", default_timeout=90).run()
    a.button(key="open_notebook").click().run()
    a.radio(key="view").set_value("Time Machine").run()
    assert not a.exception, [e.message for e in a.exception]
    assert not a.error
    next(x for x in a.slider if x.label == "Replay date").set_value(10).run()
    next(x for x in a.text_area if x.label == "What did you notice?").set_value("My discovery").run()
    next(x for x in a.button if x.label == "Save to research notebook").click().run()
    assert not a.exception, [e.message for e in a.exception]
    saved = a.session_state["_replay_discoveries"][0]
    assert saved["date"] == str(demo_prices().index[10].date())
    assert saved["annotation"] == "My discovery"
    assert "Trading costs" in saved["b_daily_impacts"]
    next(x for x in a.button if x.label == "Deepest dip").click().run()
    assert not a.exception, [e.message for e in a.exception]
    next(x for x in a.button if x.label == "Restart").click().run()
    assert next(x for x in a.slider if x.label == "Replay date").value == 0
    expected = analyze(demo_prices(), [.4,.2,.3,.1], rebalance="Buy and hold")
    assert saved["timeline_a"]["value"] == pytest.approx(expected.path.wealth.iloc[9]*10000)
    # An invalid fork retains the previous valid comparison.
    for item in a.number_input:
        if item.label.endswith(" · B (%)"):
            item.set_value(0.)
    next(x for x in a.button if x.label == "Apply timeline B").click().run()
    assert not a.exception
    assert a.error
    a.radio(key="view").set_value("Data & report").run()
    assert not a.exception

def test_roughest_day_excludes_start_even_when_all_returns_are_positive():
    r = pd.DataFrame({"Trading costs":[.1,.2]}, index=pd.date_range("2024-01-02", periods=2))
    frame, impacts = replay_frame(r, [1.], "Daily", 100, 100, "2024-01-01")
    assert landmarks(frame)["Roughest day"] == 1
    assert len(impacts.columns) == 2
    assert impacts.iloc[1, 0] == pytest.approx(10)
