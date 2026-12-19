"""Character-based educational AI chat, optionally grounded in a compact study summary."""
import json
import streamlit as st
from reporting import native
from ai_coach import configuration, answer, make_messages, CoachError
from coach_characters import choose_character, character_instructions, speak_button


def portfolio_context(result,weights,settings):
    return native({"kind":"Historical research summary, not actual account performance",
                   "source":settings["source"],"dataset_id":settings["dataset_id"],
                   "analysis_start":settings["analysis_start"],"analysis_end":settings["analysis_end"],
                   "rebalance":settings["rebalance"],"cost_bps_per_dollar_traded":settings["cost_bps_per_dollar_traded"],
                   "periods_per_year":settings["periods_per_year"],"annual_risk_free":settings["annual_risk_free"],
                   "loss_confidence":settings["loss_confidence"],
                   "starting_weights":dict(zip(result.prices.columns,map(float,weights))),
                   "observations":len(result.portfolio),"metrics":result.metrics,
                   "limitations":"No live prices, economic causes, account balances, account transactions, or performance forecasts. Demo prices are sample data. No full price table is attached."})


def _clear(character):
    st.session_state.setdefault("_coach_chats",{})[character] = []
    st.session_state.setdefault("_coach_drafts",{})[character] = ""
    st.session_state["_clear_coach_prompt_"+character] = True


def _save_prompt(character):
    st.session_state.setdefault("_coach_drafts",{})[character] = st.session_state.get("coach_prompt_"+character,"")


def render_studio(context=None):
    st.subheader("A second pair of questions.")
    st.write("Choose a character, ask freely, and work through an idea together. Each character is an AI teaching style, with its own editable explanation depth.")
    persona = choose_character("studio")
    config = configuration()
    if not config["key"]:
        st.info("Live AI is not connected yet. Character customization works now; the site owner can enable answers through server settings.")
    st.caption("AI replies can be wrong. This assistant has no live market feed or broker access. It can explain and question a plan; it does not place trades or choose investments for you.")
    consent = st.checkbox("Send my messages to OpenAI to generate replies",key="studio_ai_consent")
    attached = None
    if context:
        include = st.checkbox("Attach the last research summary I opened",value=False,key="studio_attach_context")
        st.caption("Last study: "+context["source"]+" · "+context["analysis_start"]+" → "+context["analysis_end"]+". This is a saved snapshot, not a live feed.")
        with st.expander("Preview the summary before sharing"):
            st.json(context,expanded=False)
        if include:
            attached = context
    else:
        st.caption("To ask about your own study, open the Research notebook first, then return here and choose whether to share its summary.")
    chats = st.session_state.setdefault("_coach_chats",{})
    history = chats.setdefault(persona["id"],[])
    st.button("Start a fresh chat with this character",key="clear_coach_"+persona["id"],on_click=_clear,args=(persona["id"],))
    st.caption("Each character has a separate session conversation. Earlier replies may refer to earlier studies; start fresh when you want a clean context. Refresh clears chats and customizations.")
    if not history:
        st.write("Try: “Explain risk concentration with a small example,” “What evidence is missing from my plan?” or “Help me understand drawdown.”")
    for item in history:
        with st.chat_message(item["role"],avatar=persona["icon"] if item["role"]=="assistant" else None):
            if item["role"] == "user":
                st.text(item["content"])
            else:
                st.markdown(item["content"])
    if st.session_state.pop("_clear_coach_prompt_"+persona["id"],False):
        st.session_state["coach_prompt_"+persona["id"]] = ""
    drafts = st.session_state.setdefault("_coach_drafts",{})
    prompt = st.text_area("Message your assistant",value=drafts.get(persona["id"],""),max_chars=5000,height=100,
                          key="coach_prompt_"+persona["id"],on_change=_save_prompt,args=(persona["id"],))
    send = st.button("Send message",disabled=not consent or not config["key"],type="primary",key="send_coach_"+persona["id"])
    if send and consent and config["key"]:
        try:
            messages = make_messages(history,prompt,attached)
            with st.spinner(persona["name"]+" is working through it…"):
                text = answer(config,character_instructions(persona),messages)
            history.extend([{"role":"user","content":prompt.strip()},{"role":"assistant","content":text}])
            chats[persona["id"]] = history[-40:]
            drafts[persona["id"]] = ""
            st.session_state["_clear_coach_prompt_"+persona["id"]] = True
            st.rerun()
        except CoachError as exc:
            st.error(str(exc))
    if history and history[-1]["role"]=="assistant":
        speak_button(history[-1]["content"],persona,"studio_voice_"+persona["id"])
        st.download_button("Download this conversation",json.dumps({"character":persona,"conversation":history},indent=2,allow_nan=False),
                            "assistant_conversation.json","application/json",on_click="ignore",key="coach_chat_download_"+persona["id"])
    with st.expander("Connection and privacy"):
        st.write("Requests are made by the server. Messages and the optional previewed summary go to OpenAI only when you send. No full price file, uploaded document, credential, or account balance is attached automatically. Avoid typing private identifiers. Browser speech is optional and uses your device/browser's available voices; some browsers use a system speech service.")
        st.caption("Provider response storage is disabled in requests; provider processing and retention policies still apply. Limits: 20 requests per session/hour, 100 across this server process/hour, and two simultaneous requests. These counters reset when the server restarts and are not a persistent billing cap.")
        st.markdown("[AI provider data controls](https://platform.openai.com/docs/guides/your-data)")
