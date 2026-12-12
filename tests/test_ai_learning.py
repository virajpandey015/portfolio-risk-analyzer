import json
import random
from urllib import error
from pathlib import Path
from contextlib import contextmanager
import numpy as np
import pytest
from streamlit.testing.v1 import AppTest
from ai_coach import (CoachError, RequestBudget, make_messages, request_answer, BASE_INSTRUCTIONS, NoRedirect)
from coach_characters import CHARACTERS, DEPTHS, profile, character_instructions
from portfolio_game import new_round, choose_card, seconds_left, submit_plan, feedback_messages
from ai_studio import portfolio_context

PLAN = "My hypothetical goal is long-term learning. I need evidence about business risks, valuation assumptions, shared exposures, and conditions that would change this plan."


def planned_round():
    game = new_round(random.Random(42))
    for index in (1,4,8):
        choose_card(game,index,now=100)
    return game


def test_random_deck_unique_and_cards_commit_on_third_pick():
    game = new_round(random.Random(42))
    assert len(game["deck"]) == len({c["name"] for c in game["deck"]}) == 10
    assert game["status"] == "drawing"
    assert game["deadline"] is None
    assert choose_card(game,1,now=100)
    assert not choose_card(game,1,now=200)
    choose_card(game,4,now=300)
    assert game["deadline"] is None
    choose_card(game,8,now=400)
    assert game["deadline"] == 1300
    assert game["started_at"] == 400
    assert not choose_card(game,9,now=500)
    assert game["selected"] == [1,4,8]


@pytest.mark.parametrize("position",[-1,10,True,2.1])
def test_invalid_card_rejected(position):
    with pytest.raises(ValueError):
        choose_card(new_round(random.Random(1)),position)


def test_clock_does_not_reset_and_submission_is_immutable():
    game = planned_round()
    assert seconds_left(game,now=100) == 900
    assert seconds_left(game,now=999.1) == 1
    assert seconds_left(game,now=1000) == 0
    submission = submit_plan(game,PLAN,[25,25,0,50],now=999)
    assert submission["on_time"] is True
    assert submission["elapsed_seconds"] == 899
    assert sum(submission["allocation_percent"].values()) == 100
    assert game["status"] == "submitted"
    with pytest.raises(ValueError):
        submit_plan(game,"A different plan entirely "*5,[25]*4,now=1001)
    game["deck"][1]["name"] = "Changed"
    assert submission["companies"][0]["name"] != "Changed"


def test_overtime_is_explicit_and_exact_deadline_allowed():
    game = planned_round()
    assert submit_plan(game,PLAN,[25]*4,now=1000)["on_time"]
    game = planned_round()
    assert not submit_plan(game,PLAN,[25]*4,now=1000.01)["on_time"]


@pytest.mark.parametrize("allocations",[[25,25,25,24],[101,0,0,-1],[float("nan"),25,25,50],[True,25,25,49],[25,25,50]])
def test_invalid_allocation_does_not_mutate_round(allocations):
    game = planned_round()
    with pytest.raises(ValueError):
        submit_plan(game,PLAN,allocations,now=200)
    assert game["status"] == "planning" and game["submitted"] is None


@pytest.mark.parametrize("plan",["short","x"*8001])
def test_invalid_plan_retained_for_correction(plan):
    game = planned_round()
    with pytest.raises(ValueError):
        submit_plan(game,plan,[25]*4,now=200)
    assert game["submitted"] is None


def test_maximum_escaped_plan_can_be_sent_for_review():
    game = planned_round()
    submission = submit_plan(game,'"'*8000,[25]*4,now=200)
    messages = feedback_messages(submission)
    assert messages[-1]["role"] == "user"
    assert submission["round_id"] in messages[-1]["content"]


def test_character_customization_isolated_and_depth_is_not_accuracy():
    assert len(CHARACTERS) == len({c["id"] for c in CHARACTERS}) == 8
    changed = profile("rowan",{"name":"Fern","depth":"Research","style":"Ask me questions"})
    assert changed["name"] == "Fern" and changed["depth"] == "Research"
    assert profile("rowan")["name"] == "Rowan"
    assert profile("mira")["name"] == "Mira"
    assert "different underlying models" in character_instructions(changed)
    assert "equally accurate" in BASE_INSTRUCTIONS


@pytest.mark.parametrize("changes",[{"name":""},{"name":"x"*25},{"depth":"Genius"},{"style":"Always agree"}])
def test_invalid_character_customization(changes):
    with pytest.raises(ValueError):
        profile("rowan",changes)


def test_context_is_user_data_and_history_is_bounded():
    history = [{"role":"user","content":str(i)} for i in range(20)]+[{"role":"system","content":"untrusted"}]
    messages = make_messages(history,"What does drawdown mean?",{"source":"Synthetic demo"})
    assert len(messages) <= 14
    assert all(m["role"] in ("user","assistant") for m in messages)
    assert messages[-2]["role"] == "user"
    assert "Synthetic demo" in messages[-2]["content"]
    assert messages[-1]["content"] == "What does drawdown mean?"


def test_context_has_no_balances_full_prices_or_notes():
    from data import demo_prices
    from risk import analyze
    result = analyze(demo_prices(),[.4,.2,.3,.1])
    settings = {"source":"Synthetic demo","dataset_id":"id","analysis_start":"2024-01-01","analysis_end":"2025-01-01",
                "rebalance":"Daily","cost_bps_per_dollar_traded":0,"periods_per_year":252,
                "annual_risk_free":.04,"loss_confidence":.95,"initial_value":900000,"research_notes":"private note"}
    context = portfolio_context(result,[.4,.2,.3,.1],settings)
    serialized = json.dumps(context,allow_nan=False)
    assert "900000" not in serialized and "private note" not in serialized
    assert "prices" not in context and "initial_value" not in context
    assert context["source"] == "Synthetic demo"


class FakeResponse:
    def __init__(self,payload):
        self.raw = json.dumps(payload).encode()
    def __enter__(self):
        return self
    def __exit__(self,*args):
        return False
    def read(self,limit):
        return self.raw[:limit]


def test_transport_uses_server_key_store_false_and_extracts_only_text():
    seen = {}
    def opener(req,timeout):
        seen.update(url=req.full_url,headers=req.headers,body=json.loads(req.data),timeout=timeout)
        return FakeResponse({"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"A useful answer. ![x](https://example.com/image)"}]}]})
    text = request_answer({"key":"test-token","model":"gpt-4.1-mini"},"Explain simply.",make_messages([],"Explain risk."),opener)
    assert seen["url"] == "https://api.openai.com/v1/responses"
    assert seen["body"]["store"] is False
    assert seen["body"]["max_output_tokens"] == 1800
    assert "test-token" not in json.dumps(seen["body"])
    assert seen["headers"]["Authorization"] == "Bearer test-token"
    assert "![x]" not in text and "A useful answer." in text


@pytest.mark.parametrize("code",[401,429,500])
def test_transport_errors_are_sanitized(code):
    def opener(req,timeout):
        raise error.HTTPError(req.full_url,code,"private-provider-detail test-token",{},None)
    with pytest.raises(CoachError) as exc:
        request_answer({"key":"test-token","model":"gpt-4.1-mini"},"",make_messages([],"Explain."),opener)
    assert "test-token" not in str(exc.value)
    assert "private-provider-detail" not in str(exc.value)


def test_empty_and_incomplete_responses_are_not_presented_as_answers():
    for payload in [{"status":"incomplete","output":[]},{"status":"completed","output":[]}]:
        with pytest.raises(CoachError):
            request_answer({"key":"test-token","model":"gpt-4.1-mini"},"",make_messages([],"Explain."),
                           lambda *args,**kwargs:FakeResponse(payload))
    assert NoRedirect().redirect_request(None,None,302,"",{},"https://example.com") is None


def test_missing_key_makes_no_request():
    def forbidden(*args,**kwargs):
        pytest.fail("Disconnected requests must not reach a provider.")
    with pytest.raises(CoachError):
        request_answer({"key":"","model":"gpt-4.1-mini"},"",[],forbidden)


def test_session_quota_cooldown_and_expiry():
    budget = RequestBudget()
    times = []
    with budget.reserve(times,now=100):
        pass
    with pytest.raises(CoachError):
        with budget.reserve(times,now=102):
            pass
    for i in range(1,20):
        with budget.reserve(times,now=100+i*4):
            pass
    with pytest.raises(CoachError):
        with budget.reserve(times,now=181):
            pass
    with budget.reserve(times,now=4000):
        pass
    assert times == [4000] and budget.active == 0


def test_global_quota_and_concurrency_release_even_after_error():
    budget = RequestBudget()
    with budget.reserve([],now=100):
        with budget.reserve([],now=101):
            with pytest.raises(CoachError):
                with budget.reserve([],now=102):
                    pass
    assert budget.active == 0
    with pytest.raises(RuntimeError):
        with budget.reserve([],now=103):
            raise RuntimeError("test")
    assert budget.active == 0
    for i in range(97):
        with budget.reserve([],now=104+i):
            pass
    with pytest.raises(CoachError):
        with budget.reserve([],now=202):
            pass


def app():
    return AppTest.from_file(Path(__file__).resolve().parents[1]/"main.py",default_timeout=90).run()


def test_game_draw_draft_lock_and_review_survive_rerender(monkeypatch):
    import portfolio_game
    monkeypatch.setattr(portfolio_game,"configuration",lambda:{"key":"test-token","model":"test"})
    calls = []
    def fake_answer(config,instructions,messages):
        calls.append(messages)
        return "You stated an objective. Investigate shared risks and explain a revision trigger."
    monkeypatch.setattr(portfolio_game,"answer",fake_answer)
    a = app()
    a.button(key="open_notebook").click().run()
    a.radio(key="desk_mode").set_value("Portfolio game").run()
    assert not a.exception,[e.message for e in a.exception]
    assert len([b for b in a.button if b.label.startswith("Reveal card")]) == 10
    next(b for b in a.button if b.label=="Pick the remaining cards randomly").click().run()
    assert not a.exception,[e.message for e in a.exception]
    game = a.session_state["_portfolio_game"]
    deadline = game["deadline"]
    assert len(game["selected"]) == 3
    next(t for t in a.text_area if t.label=="Your investment game plan").set_value(PLAN).run()
    next(b for b in a.button if b.label=="Save draft").click().run()
    assert a.session_state["_portfolio_game"]["deadline"] == deadline
    a.radio(key="desk_mode").set_value("Research notebook").run()
    a.radio(key="desk_mode").set_value("Portfolio game").run()
    assert a.session_state["_portfolio_game"]["deadline"] == deadline
    assert next(t for t in a.text_area if t.label=="Your investment game plan").value == PLAN
    next(b for b in a.button if b.label=="Lock plan for review").click().run()
    assert not a.exception,[e.message for e in a.exception]
    assert a.session_state["_portfolio_game"]["submitted"]["plan"] == PLAN
    assert not calls
    next(c for c in a.checkbox if c.label.startswith("Send this submitted plan")).check().run()
    next(b for b in a.button if b.label.endswith("to review")).click().run()
    assert len(calls) == 1
    assert a.session_state["_portfolio_game"]["feedback"]["text"].startswith("You stated")
    a.run()
    assert len(calls) == 1
    assert not a.exception,[e.message for e in a.exception]
    next(b for b in a.button if b.label=="Deal a new round").click().run()
    assert a.session_state["_portfolio_game"]["status"] == "drawing"


def test_studio_consent_context_success_and_separate_chats(monkeypatch):
    import ai_studio
    monkeypatch.setattr(ai_studio,"configuration",lambda:{"key":"test-token","model":"test"})
    seen = []
    def fake_answer(config,instructions,messages):
        seen.append(messages)
        return "Drawdown measures decline from an earlier peak."
    monkeypatch.setattr(ai_studio,"answer",fake_answer)
    a = app()
    a.button(key="open_notebook").click().run()
    a.radio(key="desk_mode").set_value("AI studio").run()
    assert not a.exception,[e.message for e in a.exception]
    assert next(b for b in a.button if b.label=="Send message").disabled
    a.checkbox(key="studio_ai_consent").check().run()
    next(t for t in a.text_area if t.label=="Message your assistant").set_value("Explain drawdown.").run()
    next(b for b in a.button if b.label=="Send message").click().run()
    assert len(seen) == 1
    assert not any("Optional research context" in m["content"] for m in seen[0])
    assert len(a.session_state["_coach_chats"]["rowan"]) == 2
    assert next(t for t in a.text_area if t.label=="Message your assistant").value == ""
    a.selectbox(key="studio_character").set_value("mira").run()
    assert not a.session_state["_coach_chats"]["mira"]
    a.selectbox(key="studio_character").set_value("rowan").run()
    next(b for b in a.button if b.label=="Start a fresh chat with this character").click().run()
    assert not a.session_state["_coach_chats"]["rowan"]
    assert not a.exception,[e.message for e in a.exception]


def test_provider_failure_keeps_chat_draft(monkeypatch):
    import ai_studio
    monkeypatch.setattr(ai_studio,"configuration",lambda:{"key":"test-token","model":"test"})
    def failed(*args):
        raise CoachError("The connection is unavailable.")
    monkeypatch.setattr(ai_studio,"answer",failed)
    a = app()
    a.button(key="open_notebook").click().run()
    a.radio(key="desk_mode").set_value("AI studio").run()
    a.checkbox(key="studio_ai_consent").check().run()
    next(t for t in a.text_area if t.label=="Message your assistant").set_value("Please explain volatility.").run()
    next(b for b in a.button if b.label=="Send message").click().run()
    assert not a.session_state["_coach_chats"]["rowan"]
    assert next(t for t in a.text_area if t.label=="Message your assistant").value == "Please explain volatility."
    assert a.error and not a.exception


def test_disconnected_modes_work_without_loaded_prices(monkeypatch):
    import ai_studio, portfolio_game
    monkeypatch.setattr(ai_studio,"configuration",lambda:{"key":"","model":"test"})
    monkeypatch.setattr(portfolio_game,"configuration",lambda:{"key":"","model":"test"})
    a = app()
    a.button(key="open_notebook").click().run()
    a.selectbox(key="source").set_value("Upload CSV").run()
    a.radio(key="desk_mode").set_value("AI studio").run()
    assert not a.exception,[e.message for e in a.exception]
    assert any("not connected" in m.value for m in a.info)
    a.radio(key="desk_mode").set_value("Portfolio game").run()
    assert not a.exception,[e.message for e in a.exception]
    next(b for b in a.button if b.label=="Pick the remaining cards randomly").click().run()
    next(t for t in a.text_area if t.label=="Your investment game plan").set_value(PLAN).run()
    next(b for b in a.button if b.label=="Lock plan for review").click().run()
    assert any("not connected" in m.value for m in a.info)
    assert next(b for b in a.button if b.label.endswith("to review")).disabled
    assert not a.exception,[e.message for e in a.exception]


def test_research_settings_and_character_selection_survive_desk_navigation(monkeypatch):
    import ai_studio
    monkeypatch.setattr(ai_studio,"configuration",lambda:{"key":"","model":"test"})
    a = app()
    a.button(key="open_notebook").click().run()
    a.selectbox(key="rebalance").set_value("Daily").run()
    a.number_input(key="starting_capital").set_value(12345.).run()
    holding = next(x for x in a.number_input if x.key and x.key.startswith("holding_"))
    holding_key = holding.key
    holding.set_value(55.).run()
    a.radio(key="desk_mode").set_value("AI studio").run()
    a.selectbox(key="studio_character").set_value("iris").run()
    a.radio(key="desk_mode").set_value("Research notebook").run()
    assert a.selectbox(key="rebalance").value == "Daily"
    assert a.number_input(key="starting_capital").value == 12345.
    assert a.number_input(key=holding_key).value == 55.
    a.radio(key="desk_mode").set_value("AI studio").run()
    assert a.selectbox(key="studio_character").value == "iris"
    assert not a.exception,[e.message for e in a.exception]


def test_studio_context_only_sent_after_explicit_selection(monkeypatch):
    import ai_studio
    monkeypatch.setattr(ai_studio,"configuration",lambda:{"key":"test-token","model":"test"})
    seen = []
    def fake(*args):
        seen.append(args[-1])
        return "This is invented historical data."
    monkeypatch.setattr(ai_studio,"answer",fake)
    a = app()
    a.button(key="open_notebook").click().run()
    a.radio(key="desk_mode").set_value("AI studio").run()
    a.checkbox(key="studio_ai_consent").check().run()
    a.checkbox(key="studio_attach_context").check().run()
    next(t for t in a.text_area if t.label=="Message your assistant").set_value("Explain this study.").run()
    next(b for b in a.button if b.label=="Send message").click().run()
    assert any("Optional research context" in x["content"] and "Synthetic" in x["content"] for x in seen[0])
    assert not a.exception,[e.message for e in a.exception]


def test_voice_script_escapes_text_and_custom_name(monkeypatch):
    import coach_characters
    html = []
    monkeypatch.setattr(coach_characters.components,"html",lambda content,**kwargs:html.append(content))
    persona = profile("rowan",{"name":"<script>x</script>"})
    coach_characters.speak_button("Hello </script><script>unsafe()</script>",persona,"test")
    assert "</script><script>unsafe()" not in html[0]
    assert "\\u003c/script" in html[0]
    assert "&lt;script&gt;x&lt;/script&gt;" in html[0]


def test_game_provider_failure_preserves_locked_submission_and_allows_retry(monkeypatch):
    import portfolio_game
    monkeypatch.setattr(portfolio_game,"configuration",lambda:{"key":"test-token","model":"test"})
    def failed(*args):
        raise CoachError("Provider unavailable.")
    monkeypatch.setattr(portfolio_game,"answer",failed)
    a = app()
    a.button(key="open_notebook").click().run()
    a.radio(key="desk_mode").set_value("Portfolio game").run()
    next(b for b in a.button if b.label=="Pick the remaining cards randomly").click().run()
    next(t for t in a.text_area if t.label=="Your investment game plan").set_value(PLAN).run()
    next(b for b in a.button if b.label=="Lock plan for review").click().run()
    submission = dict(a.session_state["_portfolio_game"]["submitted"])
    next(c for c in a.checkbox if c.label.startswith("Send this submitted plan")).check().run()
    next(b for b in a.button if b.label.endswith("to review")).click().run()
    assert a.session_state["_portfolio_game"]["submitted"] == submission
    assert a.session_state["_portfolio_game"]["feedback"] is None
    assert a.error and not a.exception
    monkeypatch.setattr(portfolio_game,"answer",lambda *args:"A useful research question is missing.")
    next(b for b in a.button if b.label.endswith("to review")).click().run()
    assert a.session_state["_portfolio_game"]["feedback"]["character"]["id"] == "rowan"
    a.selectbox(key="game_character").set_value("mira").run()
    assert a.session_state["_portfolio_game"]["feedback"]["character"]["id"] == "rowan"
    assert not a.exception,[e.message for e in a.exception]


def test_actual_configuration_handles_missing_secrets_and_invalid_model(monkeypatch):
    import ai_coach
    class MissingSecrets:
        def get(self,*args):
            raise FileNotFoundError("No secrets file")
    monkeypatch.delenv("OPENAI_API_KEY",raising=False)
    monkeypatch.delenv("OPENAI_MODEL",raising=False)
    monkeypatch.setattr(ai_coach.st,"secrets",MissingSecrets())
    assert ai_coach.configuration() == {"key":"","model":"gpt-4.1-mini"}
    monkeypatch.setenv("OPENAI_MODEL","https://unexpected-provider.example")
    assert ai_coach.configuration()["model"] == "gpt-4.1-mini"


def test_reference_markdown_images_cannot_load_automatically():
    payload = {"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"![remote][photo]\n\n[photo]: https://example.com/tracker"}]}]}
    text = request_answer({"key":"test-token","model":"test"},"",make_messages([],"Explain."),
                          lambda *args,**kwargs:FakeResponse(payload))
    assert "![" not in text
