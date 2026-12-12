"""Eight editable teaching characters; shared model and accuracy standards."""
from html import escape
import json
import streamlit as st
import streamlit.components.v1 as components

DEPTHS = ["First steps","Foundations","Applied","Analytical","Quantitative","Research"]
STYLES = ["Calm and clear","Direct and practical","Ask me questions"]
CHARACTERS = [
    {"id":"rowan","name":"Rowan","icon":"🌿","focus":"A patient guide to your first portfolio questions.","depth":"First steps","style":"Calm and clear","pitch":1.0},
    {"id":"mira","name":"Mira","icon":"🧭","focus":"Turns big ideas into a clear research plan.","depth":"Foundations","style":"Ask me questions","pitch":1.15},
    {"id":"jun","name":"Jun","icon":"🛠️","focus":"Works through practical examples and assumptions.","depth":"Applied","style":"Direct and practical","pitch":.9},
    {"id":"sage","name":"Sage","icon":"🔎","focus":"Looks for concentration, uncertainty, and missing evidence.","depth":"Analytical","style":"Calm and clear","pitch":.85},
    {"id":"iris","name":"Iris","icon":"📊","focus":"Explains what the data can and cannot establish.","depth":"Quantitative","style":"Direct and practical","pitch":1.1},
    {"id":"theo","name":"Theo","icon":"📐","focus":"Explores models, statistics, and their limitations.","depth":"Research","style":"Ask me questions","pitch":.8},
    {"id":"nova","name":"Nova","icon":"✨","focus":"Finds a fresh question when a study gets stuck.","depth":"Applied","style":"Ask me questions","pitch":1.2},
    {"id":"ellis","name":"Ellis","icon":"📓","focus":"Helps turn observations into a thoughtful written argument.","depth":"Analytical","style":"Calm and clear","pitch":1.0},
]


def profile(character, changes=None):
    base = next((dict(c) for c in CHARACTERS if c["id"]==character),None)
    if base is None:
        raise ValueError("Choose an available character.")
    changes = changes or {}
    name = changes.get("name",base["name"])
    if not isinstance(name,str) or not name.strip() or len(name.strip()) > 24:
        raise ValueError("Use a character name of 1–24 characters.")
    depth,style = changes.get("depth",base["depth"]),changes.get("style",base["style"])
    if depth not in DEPTHS or style not in STYLES:
        raise ValueError("Choose an available explanation depth and style.")
    return {**base,"name":name.strip(),"depth":depth,"style":style}


def character_instructions(persona):
    return ("Teaching character settings (name is only a display label):\n"+
            json.dumps({k:persona[k] for k in ("name","depth","style","focus")},ensure_ascii=False)+
            "\nAdapt explanation depth to the selected setting. At First steps/Foundations define terms and use small examples; at Quantitative/Research explain assumptions and equations when useful. Do not pretend that different characters have different access to facts or different underlying models.")


def choose_character(prefix):
    st.caption("Eight AI teaching characters · one shared accuracy standard")
    selected = st.selectbox("Choose your assistant",[c["id"] for c in CHARACTERS],
                            format_func=lambda i:next(c["icon"]+" "+c["name"] for c in CHARACTERS if c["id"]==i),
                            key=prefix+"_character")
    saved = st.session_state.setdefault("_coach_profiles",{})
    persona = profile(selected,saved.get(selected))
    st.write(persona["icon"]+" **"+persona["name"]+"** · "+persona["focus"])
    with st.expander("Customize this character"):
        with st.form(prefix+"_profile_"+selected):
            name = st.text_input("Character name",persona["name"],max_chars=24)
            depth = st.select_slider("Portfolio explanation depth",options=DEPTHS,value=persona["depth"])
            style = st.selectbox("Teaching style",STYLES,index=STYLES.index(persona["style"]))
            if st.form_submit_button("Save character"):
                try:
                    persona = profile(selected,{"name":name,"depth":depth,"style":style})
                    saved[selected] = {k:persona[k] for k in ("name","depth","style")}
                    st.success("Character updated for this session.")
                except ValueError as exc:
                    st.error(str(exc))
    st.caption("Depth changes the explanation, not the facts, model, or reliability. Customizations are kept in this session.")
    return persona


def speak_button(text, persona, key):
    # JSON is escaped for a script context; speech only starts after a real click.
    payload = json.dumps(text[:16000]).replace("<","\\u003c").replace(">","\\u003e").replace("&","\\u0026")
    name = escape(persona["name"])
    components.html(f"""<!doctype html><html><head><meta charset="utf-8"></head>
<body style="margin:0;font:14px system-ui;color:#304A40">
<button id="speak" style="padding:9px 14px;border:1px solid #c9cebf;border-radius:10px;background:#fffcf5;color:#304A40">Listen to {name}</button>
<button id="stop" style="padding:9px;border:0;background:transparent;color:#607064">Stop</button>
<span id="status" role="status"></span>
<script>
const text={payload}; const status=document.getElementById('status');
const supported=('speechSynthesis' in window);
if(!supported){{document.getElementById('speak').disabled=true;status.textContent='Voice is unavailable in this browser.';}}
document.getElementById('speak').onclick=()=>{{window.speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.lang='en-US';utterance.rate=0.95;utterance.pitch={float(persona['pitch'])};utterance.onend=()=>status.textContent='';utterance.onerror=()=>status.textContent='Voice unavailable; the answer remains above.';status.textContent=' Speaking';window.speechSynthesis.speak(utterance);}};
document.getElementById('stop').onclick=()=>{{if(supported)window.speechSynthesis.cancel();status.textContent='';}};
window.addEventListener('pagehide',()=>{{if(supported)window.speechSynthesis.cancel();}});
</script></body></html>""",height=56)
    st.caption("Optional browser voice · availability and sound depend on your browser/device. No microphone is used.")
