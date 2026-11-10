from streamlit.testing.v1 import AppTest
from pathlib import Path

APP = Path(__file__).resolve().parents[1] / "main.py"


def test_demo_dashboard_renders_and_controls_work():
    app = AppTest.from_file(APP, default_timeout=30).run()
    assert not app.exception
    assert len(app.metric) >= 9
    assert "Synthetic" in " ".join(c.value for c in app.caption)
    next(s for s in app.selectbox if s.label == "Rebalancing").select("Buy and hold").run()
    assert not app.exception
    next(s for s in app.select_slider if s.label == "Loss confidence").set_value(.99).run()
    assert not app.exception
    next(s for s in app.select_slider if s.label == "Trading days ahead").set_value(21).run()
    assert not app.exception


def test_csv_and_market_modes_show_empty_state_without_crashing():
    app = AppTest.from_file(APP, default_timeout=30).run()
    app.radio[0].set_value("Upload CSV").run()
    assert not app.exception
    assert len(app.info) == 1
    app.radio[0].set_value("Market data").run()
    assert not app.exception
    assert len(app.info) == 1


def test_presets_change_results_and_return_to_previous_mix():
    app = AppTest.from_file(APP, default_timeout=30).run()
    original = app.metric[0].value
    next(s for s in app.selectbox if s.label == "Allocation preset").select("Growth example").run()
    assert not app.exception
    assert app.metric[0].value != original
    next(s for s in app.selectbox if s.label == "Allocation preset").select("Balanced example").run()
    assert app.metric[0].value == original


def test_rolling_window_and_block_controls_recompute_without_errors():
    app = AppTest.from_file(APP, default_timeout=30).run()
    next(s for s in app.selectbox if s.label == "Rolling window (trading days)").select(126).run()
    next(s for s in app.selectbox if s.label == "Resampling block (trading days)").select(21).run()
    assert not app.exception
    metric = next(m for m in app.metric if m.label == "Simulated chance of finishing below start")
    assert metric.value.endswith("%")


def test_invalid_allocation_can_be_rescaled_without_losing_edits():
    app = AppTest.from_file(APP, default_timeout=30).run()
    editor_key = "weights_Demo data_('Equity', 'Growth', 'Bonds', 'Gold')_Balanced example"
    app.session_state[editor_key] = {"edited_rows": {0: {"Weight (%)": 20.}},
                                     "added_rows": [], "deleted_rows": []}
    app.run()
    assert any("sum to 100%" in e.value for e in app.error)
    app.checkbox[0].check().run()
    assert not app.exception
    assert not app.error
