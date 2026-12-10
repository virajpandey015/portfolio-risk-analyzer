from pathlib import Path
import pytest
from streamlit.testing.v1 import AppTest
from data import demo_prices

APP = Path(__file__).resolve().parents[1]/"main.py"

@pytest.mark.parametrize("button,page", [
    ("home_path_replay","Time Machine"),
    ("home_path_detective","Risk Detective"),
    ("home_path_keep","Data & report"),
])
def test_home_research_paths_keep_the_current_study(button,page):
    a = AppTest.from_file(APP,default_timeout=90).run()
    a.button(key="open_notebook").click().run()
    prices = demo_prices().iloc[:90]
    a.session_state["market_dataset"] = {"prices":prices,"source":"Test prices",
        "fetched":"2026-12-09T00:00:00+00:00","calendar":252}
    a.selectbox(key="source").select("Market data").run()
    a.number_input(key="starting_capital").set_value(27000).run()
    next(x for x in a.number_input if x.label == "Equity").set_value(60).run()
    before = {asset:next(x for x in a.number_input if x.label==asset).value for asset in prices.columns}
    a.button(key="back_home").click().run()
    a.button(key=button).click().run()
    assert not a.exception, [e.message for e in a.exception]
    assert not a.error, [e.value for e in a.error]
    assert a.radio(key="view").value == page
    assert a.selectbox(key="source").value == "Market data"
    assert a.number_input(key="starting_capital").value == 27000
    assert {asset:next(x for x in a.number_input if x.label==asset).value for asset in prices.columns} == before

def test_rain_preference_survives_notebook_navigation_and_pause():
    a = AppTest.from_file(APP,default_timeout=90).run()
    a.checkbox(key="landing_rain").check().run()
    a.button(key="landing_pause").click().run()
    assert a.session_state["landing_paused"] is True
    a.button(key="open_notebook").click().run()
    a.number_input(key="starting_capital").set_value(19000).run()
    a.button(key="back_home").click().run()
    assert not a.exception, [e.message for e in a.exception]
    assert a.checkbox(key="landing_rain").value is True
    assert a.session_state["landing_paused"] is True
    a.button(key="open_notebook").click().run()
    assert a.number_input(key="starting_capital").value == 19000
