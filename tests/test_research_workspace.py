from pathlib import Path
import json
import numpy as np
import pandas as pd
import pytest
from streamlit.testing.v1 import AppTest
from data import demo_prices, dataset_id
from risk import analyze
from research_workspace import dump_workspace, load_workspace, apply_workspace, study_card, LIMIT

def sample():
    prices = demo_prices().iloc[:300]
    settings = {"source":"Synthetic demo · invented assets","initial_value":23000.,"currency":"EUR",
                "periods_per_year":252,"rebalance":"Monthly","cost_bps_per_dollar_traded":7.,
                "annual_risk_free":.0325,"loss_confidence":.9,
                "analysis_start":str(prices.index[20].date()),"analysis_end":str(prices.index[-1].date())}
    weights = [.1,.2,.3,.4]
    raw = dump_workspace(prices,weights,settings,"Gold","A reproducible study","Hypothesis <script>sample</script>")
    return prices,settings,weights,raw

def test_roundtrip_preserves_prices_allocation_settings_and_notes():
    prices,settings,weights,raw = sample()
    restored = load_workspace(raw)
    pd.testing.assert_frame_equal(restored["prices"],prices,check_freq=False)
    assert restored["weights"] == pytest.approx(weights)
    assert restored["value"] == 23000
    assert restored["currency"] == "EUR"
    assert restored["comparison_asset"] == "Gold"
    assert restored["settings"]["rebalance"] == "Monthly"
    assert restored["notes"] == "Hypothesis <script>sample</script>"
    assert len(raw) < LIMIT

@pytest.mark.parametrize("field,value", [
    ("version",True),("version",99),("starting_value",0),("starting_value",True),
    ("weights",[0,0,0,0]),("weights",[-.1,.3,.4,.4]),("weights",[1]),
    ("currency","XYZ"),("comparison_asset","UNKNOWN"),("notes","x"*4001),
])
def test_invalid_core_inputs_are_rejected(field,value):
    _,_,_,raw = sample()
    obj = json.loads(raw)
    obj[field] = value
    with pytest.raises(ValueError):
        load_workspace(json.dumps(obj).encode())

@pytest.mark.parametrize("field,value", [
    ("periods_per_year",365),("cost_bps_per_dollar_traded",101),
    ("annual_risk_free",.4),("loss_confidence",.92),("rebalance","Weekly"),
    ("analysis_start","2024/01/01"),("analysis_end","1900-01-01"),
])
def test_invalid_settings_are_rejected(field,value):
    _,_,_,raw = sample()
    obj = json.loads(raw)
    obj["settings"][field] = value
    with pytest.raises(ValueError):
        load_workspace(json.dumps(obj).encode())

def test_malformed_nonfinite_duplicate_keys_and_oversized_files_are_rejected():
    for raw in [b"",b"{bad",b'{"format":NaN}',b'{"x":1,"x":2}',b" "* (LIMIT+1),b"\xff"]:
        with pytest.raises(ValueError):
            load_workspace(raw)

def test_bad_price_shapes_values_and_too_short_selected_history():
    _,_,_,raw = sample()
    for value in [None, True, "1", -1, 0]:
        obj = json.loads(raw)
        obj["prices"]["values"][0][0] = value
        with pytest.raises(ValueError):
            load_workspace(json.dumps(obj).encode())
    obj = json.loads(raw)
    obj["prices"]["values"][0] = [1]
    with pytest.raises(ValueError):
        load_workspace(json.dumps(obj).encode())
    obj = json.loads(raw)
    obj["settings"]["analysis_start"] = obj["prices"]["dates"][-10]
    with pytest.raises(ValueError):
        load_workspace(json.dumps(obj).encode())

def test_study_card_escapes_notes_titles_and_source():
    prices,settings,weights,_ = sample()
    settings["source"] = "<img src=x onerror=alert(1)>"
    result = analyze(prices,weights,rebalance="Monthly",fee_bps=7)
    html = study_card(result,weights,settings,"<script>title</script>","<script>notes</script>")
    assert "<script>" not in html and "<img" not in html
    assert "&lt;script&gt;" in html and "&lt;img" in html
    assert f"{result.metrics['total_return']:+.1%}" in html

def test_restore_callback_recalculates_without_a_provider_and_keeps_good_state_on_error(monkeypatch):
    import data
    def forbidden(*args,**kwargs):
        raise AssertionError("A restored study must not fetch prices")
    monkeypatch.setattr(data,"fetch_prices",forbidden)
    prices,settings,weights,raw = sample()
    a = AppTest.from_file(Path(__file__).resolve().parents[1]/"main.py",default_timeout=90).run()
    a.button(key="open_notebook").click().run()
    a.radio(key="workspace_method").set_value("Paste JSON text").run()
    a.text_area(key="workspace_paste").set_value(raw.decode()).run()
    a.button(key="restore_workspace").click().run()
    assert not a.exception, [e.message for e in a.exception]
    assert not a.error, [e.value for e in a.error]
    assert a.selectbox(key="source").value == "Saved workspace"
    assert a.selectbox(key="currency_label").value == "EUR"
    assert a.number_input(key="starting_capital").value == 23000
    assert a.number_input(key="fee_bps").value == 7
    assert a.selectbox(key="comparison_asset").value == "Gold"
    assert a.session_state["_research_notes"] == "Hypothesis <script>sample</script>"
    for asset,weight in zip(prices.columns,weights):
        assert next(x for x in a.number_input if x.label == asset).value == pytest.approx(weight*100)
    first,last = pd.Timestamp(settings["analysis_start"]),pd.Timestamp(settings["analysis_end"])
    expected = analyze(prices.loc[first:last],weights,settings["annual_risk_free"],.9,"Monthly",7,252)
    assert a.metric[0].value == f"€{23000*(1+expected.metrics['total_return']):,.0f}"
    before = [x.value for x in a.metric]
    a.text_area(key="workspace_paste").set_value('{"format":"wrong"}').run()
    a.button(key="restore_workspace").click().run()
    assert not a.exception
    assert a.error
    assert [x.value for x in a.metric] == before
    assert a.selectbox(key="source").value == "Saved workspace"

def test_apply_workspace_stops_replay_and_restores_exact_date_range():
    _,_,_,raw = sample()
    restored = load_workspace(raw)
    state = {"_active_replay":"abc","replay_play_abc":True}
    apply_workspace(restored,state)
    assert state["replay_play_abc"] is False
    assert state["allocation_units"] == "Percentages"
    identity = dataset_id(restored["prices"])
    assert state[f"preset_{identity}"] == "Restored mix"
    assert len(state[f"range_{identity}"]) == 2

def test_invalid_unicode_and_overflowing_json_numbers_are_rejected():
    _,_,_,raw = sample()
    for field in ["source_label","name","notes"]:
        obj = json.loads(raw)
        obj[field] = chr(0xD800)
        with pytest.raises(ValueError):
            load_workspace(json.dumps(obj).encode())
    obj = json.loads(raw)
    obj["prices"]["columns"][0] = chr(0xD800)
    with pytest.raises(ValueError):
        load_workspace(json.dumps(obj).encode())
    with pytest.raises(ValueError):
        load_workspace(b'{"unused":1e999}')

def test_null_text_is_rejected_but_a_literal_escape_in_notes_is_allowed():
    _,_,_,raw = sample()
    obj = json.loads(raw)
    obj["notes"] = "bad"+chr(0)+"text"
    with pytest.raises(ValueError):
        load_workspace(json.dumps(obj).encode())
    obj["notes"] = "literal "+chr(92)+"x00 notation"
    assert load_workspace(json.dumps(obj).encode())["notes"] == obj["notes"]
