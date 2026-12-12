from pathlib import Path
import numpy as np
import pandas as pd
import pytest
import streamlit as st
from streamlit.testing.v1 import AppTest
from data import demo_prices

APP = Path(__file__).resolve().parents[1] / "main.py"


def app():
    a = AppTest.from_file(APP, default_timeout=60).run()
    a.button(key="open_notebook").click().run()
    return a


def control(items, label):
    return next(item for item in items if item.label == label)


def assert_clean(a):
    assert not a.exception, [e.message for e in a.exception]
    assert not a.error, [e.value for e in a.error]


def test_overview_renders_and_simulation_does_not_run_implicitly():
    a = app()
    assert_clean(a)
    assert len(a.metric) == 4
    assert any("source-line" in m.value and "invented assets" in m.value and "Not actual investment performance" in m.value for m in a.markdown)
    assert not any(k.startswith("simulation_") for k in a.session_state.filtered_state)


def test_quiet_controls_preserve_analysis_and_session_navigation():
    a = app()
    original = [metric.value for metric in a.metric]
    a.toggle(key="scene_motion").set_value(False).run()
    a.toggle(key="focus_mode").set_value(True).run()
    assert_clean(a)
    assert [metric.value for metric in a.metric] == original
    assert not any('class="analyst-note"' in item.value for item in a.markdown)
    a.radio(key="view").set_value("Risk & allocation").run()
    a.radio(key="view").set_value("Overview").run()
    assert_clean(a)
    assert [metric.value for metric in a.metric] == original
    assert a.toggle(key="scene_motion").value is False
    assert a.toggle(key="focus_mode").value is True


@pytest.mark.parametrize("view", ["Risk & allocation", "Stress lab", "Data & report"])
def test_all_workspace_views_render(view):
    a = app()
    a.radio(key="view").set_value(view).run()
    assert_clean(a)
    if view == "Stress lab":
        assert any("runs only when requested" in x.value for x in a.info)


@pytest.mark.parametrize("source", ["Upload CSV", "Market data"])
def test_sources_without_data_show_actionable_empty_states(source):
    a = app()
    a.selectbox(key="source").select(source).run()
    assert not a.exception
    assert any("Load historical prices" in x.value for x in a.info)


def test_presets_change_metrics_and_effective_holdings():
    a = app()
    original = a.metric[0].value
    control(a.selectbox, "Starting mix").select("Growth example").run()
    assert_clean(a)
    assert a.metric[0].value != original
    control(a.selectbox, "Starting mix").select("Balanced example").run()
    assert a.metric[0].value == original


def test_zero_allocation_recovers_when_weight_is_added():
    a = app()
    for label in ["Equity", "Growth", "Bonds", "Gold"]:
        control(a.number_input, label).set_value(0)
    a.run()
    assert not a.exception
    assert any("positive total" in e.value for e in a.error)
    control(a.number_input, "Equity").set_value(10).run()
    assert_clean(a)
    assert any("scaled proportionally" in x.value for x in a.info)


def test_position_values_determine_starting_capital_and_currency_is_label_only():
    a = app()
    control(a.radio, "Enter allocation as").set_value("Position values").run()
    control(a.number_input, "Equity").set_value(5000).run()
    dollar = a.metric[0].value
    control(a.selectbox, "Display currency").select("EUR").run()
    assert_clean(a)
    assert a.metric[0].value.replace("€", "$") == dollar


def test_monthly_policy_costs_and_single_asset_comparison_work():
    a = app()
    a.selectbox(key="rebalance").select("Monthly").run()
    control(a.number_input, "Cost per dollar traded (basis points)").set_value(10).run()
    control(a.selectbox, "Compare against").select("Gold").run()
    a.radio(key="view").set_value("Risk & allocation").run()
    assert_clean(a)
    control(a.selectbox, "Rolling window (observations)").select(126).run()
    assert_clean(a)


def test_simulation_explicit_run_and_stale_result_hidden_after_holdings_change():
    a = app()
    a.radio(key="view").set_value("Stress lab").run()
    control(a.button, "Run simulation").click().run()
    assert_clean(a)
    assert any(m.label == "Paths ending below their start" for m in a.metric)
    control(a.number_input, "Equity").set_value(60).run()
    assert_clean(a)
    assert any("Settings changed" in x.value for x in a.info)
    assert not any(m.label == "Paths ending below their start" for m in a.metric)


def test_saved_comparison_survives_holdings_edit():
    a = app()
    control(a.button, "Pin this allocation for comparison").click().run()
    control(a.number_input, "Equity").set_value(60).run()
    assert_clean(a)
    assert any("Pinned mix" in x.value for x in a.caption)
    assert len(a.table) >= 1


def test_365_calendar_rejects_weekday_demo_with_clear_message():
    a = app()
    a.selectbox(key="calendar").select("Every-day markets · 365").run()
    assert not a.exception
    assert any("365-day calendar" in x.value for x in a.error)


def test_failed_market_refresh_preserves_and_labels_last_successful_dataset(monkeypatch):
    import data
    st.cache_data.clear()
    calls = []
    def fake_fetch(*args):
        calls.append(args)
        if len(calls) > 1:
            raise ValueError("Provider unavailable for test")
        return demo_prices().rename(columns={"Equity":"SPY", "Growth":"QQQ", "Bonds":"IEF", "Gold":"GLD"})
    monkeypatch.setattr(data, "fetch_prices", fake_fetch)
    a = app()
    a.selectbox(key="source").select("Market data").run()
    control(a.button, "Load historical prices").click().run()
    assert_clean(a)
    first_value = a.metric[0].value
    control(a.text_input, "Ticker symbols").set_value("SPY, QQQ, IEF").run()
    control(a.button, "Load historical prices").click().run()
    assert not a.exception
    assert any("Provider unavailable" in x.value for x in a.error)
    assert a.metric[0].value == first_value
    assert any("last successful" in c.value for c in a.caption)


def test_constant_asset_dataset_does_not_break_risk_view_or_exports(monkeypatch):
    import data
    st.cache_data.clear()
    flat = pd.DataFrame({"Flat": [100.] * 70}, index=pd.bdate_range("2024-01-01", periods=70)).rename_axis("Date")
    monkeypatch.setattr(data, "fetch_prices", lambda *args: flat)
    a = app()
    a.selectbox(key="source").select("Market data").run()
    control(a.button, "Load historical prices").click().run()
    a.radio(key="view").set_value("Risk & allocation").run()
    assert_clean(a)
    assert any("Correlation is undefined" in x.value for x in a.info)
    a.radio(key="view").set_value("Data & report").run()
    assert_clean(a)


def test_homepage_entry_and_return_preserve_the_working_notebook():
    a = AppTest.from_file(APP, default_timeout=60).run()
    assert_clean(a)
    assert not a.session_state.filtered_state.get("notebook_open", False)
    a.button(key="open_notebook").click().run()
    control(a.number_input, "Starting portfolio value").set_value(23000).run()
    a.radio(key="view").set_value("Stress lab").run()
    a.button(key="back_home").click().run()
    assert_clean(a)
    assert not a.session_state["notebook_open"]
    a.button(key="landing_pause").click().run()
    assert a.session_state["landing_paused"] is True
    a.button(key="landing_light").click().run()
    a.button(key="landing_light").click().run()
    assert_clean(a)
    assert a.button(key="landing_light").label == "Room light · Moonlit"
    assert a.session_state["landing_paused"] is True
    a.button(key="open_notebook").click().run()
    assert_clean(a)
    assert a.radio(key="view").value == "Stress lab"
    assert control(a.number_input, "Starting portfolio value").value == 23000


def test_analyst_notes_cover_edge_cases():
    from types import SimpleNamespace
    from presentation import _analyst_lines
    days = pd.bdate_range("2024-01-01", periods=3)
    flat = SimpleNamespace(metrics={"total_return": -.05, "max_drawdown": -.05, "daily_var": -.01, "worst_day": -.03},
                           prices=pd.DataFrame({"A": [1., 1, 1], "B": [1., 1, 1]}, index=days),
                           portfolio=pd.Series([0., -.03, -.02], index=days),
                           current_contributions=pd.DataFrame({"Weight": [.5, .5], "Risk share": [np.nan, np.nan]}, index=["A", "B"]))
    args = (flat, {"total_return": .01}, "Equal weight", .95, "$", 100)
    assert "fell to $95" in _analyst_lines("Overview", *args)[0] and "behind Equal weight" in _analyst_lines("Overview", *args)[0]
    assert "can't be measured" in _analyst_lines("Risk & allocation", *args)[0]
    assert "were not losses" in _analyst_lines("Stress lab", *args)[0]


def test_money_puts_a_true_minus_before_the_symbol():
    from presentation import money
    assert money(-1312.4, "$") == "−\u2060$1,312"
    assert money(1312, "$", signed=True) == "+\u2060$1,312"
    assert money(-0.4, "$", signed=True) == "$0"
    assert money(float("nan"), "€") == "—"
    assert money(-12.345, "", 2) == "−\u206012.35"
    from presentation import pct
    assert pct(-0.194) == "−19.4%"
    assert pct(-0.0004) == "0.0%"
    assert pct(0.07) == "7.0%"
