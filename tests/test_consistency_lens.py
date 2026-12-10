from pathlib import Path
import numpy as np
import pandas as pd
import pytest
from streamlit.testing.v1 import AppTest
from consistency_lens import window_diagnostics, monthly_returns, calendar_figure
from time_machine import replay_frame


def wealth(values):
    return pd.Series(values,index=pd.date_range("2024-01-01",periods=len(values)),dtype=float)


def test_window_return_drawdown_budget_and_dates():
    values = wealth([100,90,110,80,120])
    result = window_diagnostics(values,2,.2)
    np.testing.assert_allclose(result.Return,[.1,80/90-1,120/110-1])
    np.testing.assert_allclose(result.Drawdown,[-.1,80/110-1,80/110-1])
    assert result["Over budget"].tolist() == [False,True,True]
    assert result.Start.tolist() == values.index[:-2].tolist()
    assert result.End.tolist() == values.index[2:].tolist()
    assert result.Volatility.iloc[0] == pytest.approx(np.std([-.1,110/90-1],ddof=1)*np.sqrt(252))


def test_window_peak_resets_and_equal_budget_is_not_exceeded():
    result = window_diagnostics(wealth([200,100,90,95]),2,.1)
    assert result.Drawdown.iloc[0] == pytest.approx(-.55)
    assert result.Drawdown.iloc[1] == pytest.approx(-.1)
    assert not result["Over budget"].iloc[1]


def test_earlier_windows_do_not_depend_on_future_values():
    original = wealth([100,90,110,80,120,130])
    changed = original.copy()
    changed.iloc[-1] = 5
    pd.testing.assert_frame_equal(window_diagnostics(original,2).iloc[:-1],
                                  window_diagnostics(changed,2).iloc[:-1])


@pytest.mark.parametrize("window",[True,1,5,2.5])
def test_invalid_window_rejected(window):
    with pytest.raises(ValueError):
        window_diagnostics(wealth([100,90,110,80,120]),window)


@pytest.mark.parametrize("values",[[100,0,110],[100,np.nan,110],[100,np.inf,110],[100,-1,110]])
def test_invalid_wealth_rejected(values):
    with pytest.raises(ValueError):
        window_diagnostics(wealth(values),2)


@pytest.mark.parametrize("budget",[True,-.1,1.1,np.nan])
def test_invalid_budget_rejected(budget):
    with pytest.raises(ValueError):
        window_diagnostics(wealth([100,90,110]),2,budget)


def test_duplicate_and_unsorted_dates_rejected():
    values = wealth([100,90,110])
    with pytest.raises(ValueError):
        window_diagnostics(values.iloc[::-1],2)
    values.index = [values.index[0]]*3
    with pytest.raises(ValueError):
        window_diagnostics(values,2)


def test_months_compound_and_do_not_fill_missing_months():
    returns = pd.Series([.1,-.1,.2],index=pd.to_datetime(["2024-01-02","2024-01-03","2024-03-01"]))
    result = monthly_returns(returns)
    np.testing.assert_allclose(result.Return,[-.01,.2])
    assert result.Observations.tolist() == [2,1]
    assert result["Sample edge"].tolist() == [True,True]
    assert pd.Period("2024-02") not in result.index
    fig = calendar_figure(result)
    assert np.isnan(fig.data[0].z[0,1])
    assert fig.data[0].z[0,0] == pytest.approx(-1)
    assert fig.data[0].hoverongaps is False


def test_month_edges_and_flat_interior_month():
    returns = pd.Series([.1,0,0,-.1],index=pd.to_datetime(["2024-01-31","2024-02-01","2024-02-02","2024-03-01"]))
    result = monthly_returns(returns)
    assert result["Sample edge"].tolist() == [True,False,True]
    assert result.Return.iloc[1] == 0


@pytest.mark.parametrize("values",[[True,False],[-1,.1],[np.nan,.1]])
def test_invalid_monthly_returns_rejected(values):
    returns = pd.Series(values,index=pd.date_range("2024-01-01",periods=2))
    with pytest.raises(ValueError):
        monthly_returns(returns)


def test_rolling_path_keeps_actual_modeled_costs_and_calendar():
    dates = pd.date_range("2024-01-01",periods=5)
    returns = pd.DataFrame({"A":[.1,-.1,.2,-.2],"B":[-.1,.1,-.1,.1]},index=dates[1:])
    frame,_ = replay_frame(returns,[.5,.5],"Daily",100,1000,dates[0])
    result = window_diagnostics(frame.Value,2,.2,365)
    assert result.Return.iloc[1] == pytest.approx(frame.Value.iloc[3]/frame.Value.iloc[1]-1)
    daily = frame.Value.iloc[1:4].pct_change().dropna()
    assert result.Volatility.iloc[1] == pytest.approx(daily.std()*np.sqrt(365))


def test_save_interval_notebook_and_replay_flow():
    a = AppTest.from_file(Path(__file__).resolve().parents[1]/"main.py",default_timeout=90).run()
    a.button(key="open_notebook").click().run()
    a.button(key="open_detective").click().run()
    assert not a.exception, [e.message for e in a.exception]
    assert not a.error
    next(x for x in a.text_area if x.label == "Window finding").set_value("Investigate this rough stretch").run()
    next(x for x in a.button if x.label == "Save window finding").click().run()
    assert not a.exception, [e.message for e in a.exception]
    record = a.session_state["_detective_cases"][-1]
    assert record["type"] == "rolling_window"
    assert record["annotation"] == "Investigate this rough stretch"
    assert record["start"] < record["end"]
    assert isinstance(record["over_budget"],bool)
    assert any("Window finding" in x.label for x in a.expander)
    next(x for x in a.button if x.label == "Replay this interval end").click().run()
    assert not a.exception, [e.message for e in a.exception]
    assert a.radio(key="view").value == "Time Machine"
    assert next(x for x in a.slider if x.label == "Replay date").value > 0
    a.radio(key="view").set_value("Data & report").run()
    assert not a.exception, [e.message for e in a.exception]
