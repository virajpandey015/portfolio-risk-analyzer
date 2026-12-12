"""The scenic entry to the portfolio notebook."""
import streamlit as st


def homepage():
    """A scenic entry. The hidden notebook stays mounted to retain every input."""
    paused = st.session_state.get("landing_paused", False)
    st.markdown('''<style>
    [data-testid="stSidebar"],[data-testid="stHeader"],.st-key-workspace {display:none!important;}
    .block-container {max-width:none;padding:0!important;}
    [data-testid="stMain"] {overflow-x:hidden;}
    .st-key-homepage {min-height:100svh;box-sizing:border-box;padding:clamp(28px,6vw,90px)!important;justify-content:flex-end;gap:16px!important;}
    .window-scene {position:fixed;inset:0;overflow:hidden;z-index:0;pointer-events:none;background:#172B39;}
    .window-art {position:absolute;inset:-2%;background:url("app/static/art/after-hours-study.png") 65% 50%/cover no-repeat;animation:window-drift 38s ease-in-out infinite alternate;}
    .window-veil {position:absolute;inset:0;background:linear-gradient(90deg,#0A1B2EB0,transparent 80%),linear-gradient(0deg,#0A192BE8,transparent 85%);}
    .window-glow {position:absolute;right:18%;bottom:8%;width:30%;height:60%;background:radial-gradient(ellipse,#E9B36230,transparent 66%);animation:lamp-glow 7s ease-in-out infinite;}
    .window-cloud {position:absolute;left:38%;top:18%;width:32%;height:15%;background:radial-gradient(ellipse,#CFDAE510,transparent 70%);filter:blur(15px);animation:cloud-pass 60s ease-in-out infinite alternate;}
    .window-scene .steam {right:14%;bottom:9%;height:65px;}
    .window-scene .steam.second {right:15%;}
    .landing-copy {position:relative;max-width:520px;color:#FAF0DB;padding-top:18svh;}
    .landing-overline {font-family:inherit;font-size:.75rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#DEC99C;margin-bottom:20px;}
    .landing-copy h1 {font:clamp(3rem,7vw,6rem)/1.02 Georgia,serif!important;color:#FFF3DB!important;letter-spacing:-2px;margin:0 0 18px!important;}
    .landing-copy h1 {padding:0!important;}
    .landing-copy [data-testid="stHeaderActionElements"] {display:none!important;}
    .landing-copy p {color:#E8E2D4;font-size:1.05rem;line-height:1.7;max-width:365px;}
    .st-key-homepage [data-testid="stElementContainer"] {position:relative;z-index:1;}
    .st-key-open_notebook button {background:#F2E5C5!important;color:#203E36!important;border:1px solid #D6BB80!important;padding:14px 25px!important;border-radius:4px!important;min-height:54px;box-shadow:0 5px 24px #081B2D40;}
    .st-key-open_notebook button:hover {background:#FFF3D8!important;box-shadow:0 6px 28px #E0BA6333;}
    .st-key-landing_import button {background:#193C35!important;color:#F2E5C5!important;border:1px solid #A89464!important;}
    .st-key-landing_pause button {background:transparent!important;color:#E8DDC5!important;border:0!important;padding:8px 0!important;font-size:.8rem;}
    .landing-foot {position:relative;color:#CABFA8;font-family:inherit;font-size:.7rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;margin-top:10px;}
    @keyframes window-drift {from {transform:scale(1);}to {transform:scale(1.035) translateX(-.4%);}}
    @keyframes cloud-pass {from {transform:translateX(-5%);}to {transform:translateX(30%);}}
    @media(max-width:700px){.st-key-homepage {padding:32px 25px!important;min-height:100svh;}.window-art {background-position:64% 45%;}.window-veil {background:linear-gradient(0deg,#091A2AF0, #0A1D2C25 95%);}.landing-copy {padding-top:25svh;}.landing-copy h1 {font-size:3.6rem!important;}.landing-copy p {font-size:.95rem;max-width:290px;}.landing-overline {font-size:9px;letter-spacing:2px;}}
    @media(prefers-reduced-motion:reduce){.window-scene *{animation:none!important;}}
    </style>''', unsafe_allow_html=True)
    if paused:
        st.markdown('<style>.window-scene *{animation:none!important;}</style>', unsafe_allow_html=True)
    with st.container(key="homepage"):
        st.markdown('''<div class="window-scene" aria-hidden="true"><div class="window-art"></div><div class="window-veil"></div><div class="window-cloud"></div><div class="window-glow"></div><span class="firefly one"></span><span class="firefly two"></span><span class="steam"></span><span class="steam second"></span></div><div class="landing-copy"><div class="landing-overline">A LITTLE ROOM TO THINK</div><h1>Portfolio Lab.</h1><p>Your portfolio, a notebook, and a view.<br>Take a closer look at the numbers.</p></div>''', unsafe_allow_html=True)
        st.button("Open your notebook →", key="open_notebook", on_click=lambda: st.session_state.update(notebook_open=True))
        st.button("Bring your portfolio", key="landing_import", on_click=lambda: st.session_state.update(notebook_open=True, source="Import portfolio"))
        st.button("Resume scene motion" if paused else "Pause scene motion", key="landing_pause", on_click=lambda: st.session_state.update(landing_paused=not paused))
        st.markdown('<div class="landing-foot">PORTFOLIO RESEARCH · AFTER HOURS</div>', unsafe_allow_html=True)


