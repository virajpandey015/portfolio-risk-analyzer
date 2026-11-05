from streamlit.testing.v1 import AppTest
from pathlib import Path

APP = Path(__file__).resolve().parents[1] / "main.py"


def test_demo_dashboard_renders_and_controls_work():
    app = AppTest.from_file(APP, default_timeout=30).run()
    assert not app.exception
    assert len(app.metric) >= 9
    assert "Synthetic" in " ".join(c.value for c in app.caption)
    app.selectbox[0].select("Buy and hold").run()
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
