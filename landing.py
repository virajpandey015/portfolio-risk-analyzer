"""The scenic entry to the portfolio notebook."""
import streamlit as st

ROOM_LIGHTS = (("Evening", "saturate(.92) brightness(.96)"),
               ("Warm lamp", "sepia(.12) saturate(.96) brightness(1.02)"),
               ("Moonlit", "saturate(.68) brightness(.84)"))


def _open_research_path(page):
    st.session_state.update(notebook_open=True, view=page)


def homepage():
    """A scenic entry. The hidden notebook stays mounted to retain every input."""
    paused = st.session_state.get("landing_paused", False)
    rainy = st.session_state.get("_landing_rain", False)
    rain_markup = '<div class="window-rain">'+"".join(f'<span class="rain-streak r{i}"></span>' for i in range(8))+'</div>' if rainy else ""
    light = st.session_state.get("_landing_light", 0)
    if type(light) is not int or not 0 <= light < len(ROOM_LIGHTS):
        light = 0
    def remember_rain():
        st.session_state["_landing_rain"] = bool(st.session_state["landing_rain"])
    def change_light():
        st.session_state["_landing_light"] = (light + 1) % len(ROOM_LIGHTS)
    st.markdown('''<style>
    [data-testid="stSidebar"],[data-testid="stHeader"],.st-key-workspace {display:none!important;}
    .block-container {max-width:none;padding:0!important;}
    [data-testid="stMain"] {overflow-x:hidden;}
    .st-key-homepage {min-height:100svh;box-sizing:border-box;padding:clamp(28px,6vw,90px)!important;justify-content:flex-end;gap:12px!important;}
    .window-scene {position:fixed;inset:0;overflow:hidden;z-index:0;pointer-events:none;background:#172B39;}
    .window-art {position:absolute;inset:-2%;background:url("app/static/art/after-hours-study.png") 65% 50%/cover no-repeat;animation:window-drift 55s ease-in-out infinite alternate;transition:filter 1s ease;}
    .window-veil {position:absolute;inset:0;background:linear-gradient(90deg,#0A1B2EB0,transparent 80%),linear-gradient(0deg,#0A192BE8,transparent 85%);}
    .window-glow {position:absolute;right:18%;bottom:8%;width:30%;height:60%;background:radial-gradient(ellipse,#E9B36230,transparent 66%);animation:lamp-glow 12s ease-in-out infinite;}
    .window-cloud {position:absolute;left:38%;top:18%;width:32%;height:15%;background:radial-gradient(ellipse,#CFDAE510,transparent 70%);filter:blur(15px);animation:cloud-pass 85s ease-in-out infinite alternate;}
    /* Keep effects in the artwork's own coordinate space as cover crops or pans. */
    .smoke-map {position:absolute;width:max(100%,184.8svh);aspect-ratio:1672/941;left:65%;top:50%;transform:translate(-65%,-50%);pointer-events:none;}
    .train-smoke {position:absolute;left:64%;top:36%;width:1.8%;height:3.2%;border-radius:50%;background:radial-gradient(ellipse,rgba(220,230,235,.65),rgba(191,207,218,.22) 48%,transparent 74%);filter:blur(2px);opacity:0;transform-origin:center bottom;animation:train-smoke-rise 10s linear infinite;}
    .train-smoke.puff-1{animation-delay:-2s}.train-smoke.puff-2{animation-delay:-4s}.train-smoke.puff-3{animation-delay:-6s}.train-smoke.puff-4{animation-delay:-8s}
    .cup-steam {position:absolute;left:85%;top:72%;width:1.1%;height:9%;border-left:1px solid rgba(244,237,211,.45);border-radius:55% 25% 50% 35%;filter:blur(.8px);opacity:0;animation:cup-steam-rise 8s ease-out infinite;}
    .cup-steam.two {left:85.7%;animation-delay:-2s}.cup-steam.three {left:84.5%;animation-delay:-4s}
    @keyframes train-smoke-rise {0%{opacity:0;transform:translate(0,0) scale(.35)}15%{opacity:.5}55%{opacity:.32;transform:translate(75%,-100%) scale(1.35)}100%{opacity:0;transform:translate(190%,-250%) scale(2.3)}}
    @keyframes cup-steam-rise {0%{opacity:0;transform:translate(0,12%) scaleY(.65)}20%{opacity:.6}55%{opacity:.3;transform:translate(-30%,-35%) scaleY(1)}100%{opacity:0;transform:translate(40%,-100%) scaleY(1.2)}}
    @media(max-width:700px){.smoke-map{left:64%;top:45%;transform:translate(-64%,-45%);}}
    .landing-copy {position:relative;max-width:580px;color:#FAF0DB;padding-top:15svh;}
    .landing-overline {font:11px ui-monospace,monospace;letter-spacing:3px;color:#DEC99C;margin-bottom:20px;}
    .landing-copy h1 {font:clamp(3rem,6.4vw,5.1rem)/1.08 Georgia,serif!important;color:#FFF3DB!important;letter-spacing:-1.5px;margin:0 0 18px!important;}
    .landing-copy h1 {padding:0!important;}
    .landing-copy [data-testid="stHeaderActionElements"] {display:none!important;}
    .landing-copy p {color:#E8E2D4;font-size:1rem;line-height:1.8;max-width:390px;}
    .st-key-homepage [data-testid="stElementContainer"] {position:relative;z-index:1;}
    .st-key-open_notebook button {background:#F2E5C5!important;color:#203E36!important;border:1px solid #D6BB80!important;padding:14px 25px!important;border-radius:10px!important;min-height:52px;box-shadow:0 5px 24px #081B2D40;}
    .st-key-open_notebook button:hover {background:#FFF3D8!important;box-shadow:0 6px 28px #E0BA6333;}
    .st-key-landing_import button {background:#193C35!important;color:#F2E5C5!important;border:1px solid #A89464!important;border-radius:9px!important;min-height:44px;}
    .st-key-landing_pause button {background:transparent!important;color:#E8DDC5!important;border:0!important;padding:8px 0!important;font-size:.8rem;}
    .landing-foot {position:relative;color:#CABFA8;font:10px ui-monospace,monospace;letter-spacing:1px;margin-top:10px;}
    @keyframes window-drift {from {transform:scale(1);}to {transform:scale(1.018) translateX(-.2%);}}
    @keyframes cloud-pass {from {transform:translateX(-5%);}to {transform:translateX(30%);}}
    @media(max-width:700px){.st-key-homepage {padding:32px 25px!important;min-height:100svh;}.window-art {background-position:64% 45%;}.window-veil {background:linear-gradient(0deg,#091A2AF0, #0A1D2C25 95%);}.landing-copy {padding-top:16svh;}.landing-copy h1 {font-size:3.1rem!important;}.landing-copy p {font-size:.95rem;max-width:290px;}.landing-overline {font-size:9px;letter-spacing:2px;}}

    .ambient-star {position:absolute;width:3px;height:3px;border-radius:50%;background:#F6ECD0;opacity:.3;box-shadow:0 0 6px #E4E5CA40;animation:quiet-starlight 13s ease-in-out infinite alternate;}
    .ambient-star.s1{left:57%;top:9%;animation-delay:-3s}.ambient-star.s2{left:66%;top:5%;width:2px;height:2px;animation-delay:-8s}.ambient-star.s3{left:76%;top:12%;animation-delay:-11s}.ambient-star.s4{left:82%;top:7%;width:2px;height:2px;animation-delay:-5s}
    .room-mote {position:absolute;width:3px;height:3px;border-radius:50%;background:#EBD1A1;opacity:0;filter:blur(.4px);animation:quiet-mote 19s linear infinite;}
    .room-mote.m1{left:76%;top:61%;animation-delay:-5s}.room-mote.m2{left:82%;top:67%;animation-delay:-13s}.room-mote.m3{left:72%;top:58%;width:2px;height:2px;animation-delay:-9s}
    @keyframes quiet-starlight{0%{opacity:.22}100%{opacity:.55}}
    @keyframes quiet-mote{0%{opacity:0;transform:translate(0,0)}25%{opacity:.28}70%{opacity:.18}100%{opacity:0;transform:translate(22px,-52px)}}
    .st-key-landing_light button {background:#142C2D80!important;color:#ECE1C9!important;border:1px solid #AD9B7155!important;border-radius:8px!important;min-height:40px;font-size:.8rem;}
    .st-key-landing_pause button {min-height:40px;text-align:left;}
    .landing-copy {text-shadow:0 2px 16px #071A2580;}
    .landing-foot {line-height:1.8;}
    @media(max-height:650px){.landing-copy{padding-top:6svh!important}.st-key-homepage{padding-top:24px!important;padding-bottom:24px!important}.landing-copy h1{font-size:3rem!important}}

    .passing-star {position:absolute;left:58%;top:10%;width:4.5%;height:1px;opacity:0;background:linear-gradient(90deg,transparent,#E6E4CE);transform:rotate(24deg);animation:rare-sky-trail 70s ease-in-out infinite;}
    @keyframes rare-sky-trail {0%{opacity:0;transform:translate(0,0) rotate(24deg)}1.5%{opacity:.32}5%{opacity:0;transform:translate(75px,34px) rotate(24deg)}100%{opacity:0;transform:translate(75px,34px) rotate(24deg)}}
    .window-rain {position:absolute;left:46%;top:0;width:45%;height:68%;overflow:hidden;opacity:.45;mask-image:linear-gradient(to bottom,#000 65%,transparent);pointer-events:none;}
    .rain-streak {position:absolute;top:-12%;width:1px;height:9%;opacity:0;background:linear-gradient(0deg,#D8E4EA80,transparent);animation:quiet-window-rain 6s linear infinite;}
    .rain-streak.r0{left:5%;animation-delay:-.2s}.rain-streak.r1{left:17%;animation-delay:-1.1s}.rain-streak.r2{left:29%;animation-delay:-2.8s}.rain-streak.r3{left:41%;animation-delay:-4.3s}.rain-streak.r4{left:53%;animation-delay:-.8s}.rain-streak.r5{left:65%;animation-delay:-3.8s}.rain-streak.r6{left:77%;animation-delay:-1.9s}.rain-streak.r7{left:89%;animation-delay:-5.2s}
    @keyframes quiet-window-rain {0%{opacity:0;transform:translate(0,0) rotate(10deg)}15%{opacity:.45}80%{opacity:.25}100%{opacity:0;transform:translate(-24px,1100%) rotate(10deg)}}
    .landing-scroll {display:inline-block;color:#E0D6BB!important;font-size:.85rem;text-decoration:underline;text-underline-offset:5px;padding:8px 0;}
    .st-key-homepage [data-testid="stCheckbox"] label p {color:#E0D6BB!important;font-size:.8rem;}
    .st-key-home_paths {position:relative;z-index:1;max-width:1320px;margin:0 auto;padding:24px clamp(24px,5vw,64px) 70px;box-sizing:border-box;}
    .st-key-home_paths h2,.st-key-home_paths h3 {color:#F5ECD8!important;font-family:Georgia,serif!important;}
    .st-key-home_paths h2 {font-size:1.8rem!important;letter-spacing:-.4px;}
    .st-key-home_paths p {color:#D6DFD4!important;line-height:1.75;}
    .st-key-home_paths [data-testid="stCaptionContainer"] {color:#C8D2C4!important;}
    .st-key-home_path_card_replay,.st-key-home_path_card_detective,.st-key-home_path_card_keep {background:rgba(18,42,40,.96);border:1px solid #8A9B804D;border-radius:14px;padding:24px;box-sizing:border-box;min-height:265px;animation:room-panel-appear .8s ease both;}
    .st-key-home_path_card_detective {animation-delay:.08s}.st-key-home_path_card_keep{animation-delay:.16s}
    .path-stamp {font:10px ui-monospace,monospace;letter-spacing:1.5px;color:#D3C49E;padding:0 0 12px;border-bottom:1px solid #A7B49A40;margin-bottom:5px;}
    .st-key-home_paths [data-testid="stButton"] button {background:#F0E7D0;color:#2D4A3E;border:1px solid #C0B18B;border-radius:9px;min-height:44px;}
    .st-key-home_paths [data-testid="stButton"] button p {color:#2D4A3E!important;}
    .st-key-home_paths [data-testid="stButton"] button:hover {background:#FFF3DA;border-color:#D5C295;}
    @keyframes room-panel-appear {from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
    @media(max-width:700px){.st-key-home_paths{padding:12px 24px 40px}.st-key-home_path_card_replay,.st-key-home_path_card_detective,.st-key-home_path_card_keep{min-height:0;padding:21px}.landing-scroll{font-size:.8rem}}
    @media(prefers-reduced-motion:reduce){.window-scene *{animation:none!important;}}
    </style>''', unsafe_allow_html=True)
    st.markdown(f"<style>.window-art{{filter:{ROOM_LIGHTS[light][1]};}}</style>", unsafe_allow_html=True)
    if paused:
        st.markdown('<style>.window-scene *{animation:none!important;transition:none!important;}</style>', unsafe_allow_html=True)
    with st.container(key="homepage"):
        scene = '''<div class="window-scene" aria-hidden="true"><div class="window-art"><div class="smoke-map"><span class="passing-star"></span>__RAIN_MARKUP__<span class="ambient-star s1"></span><span class="ambient-star s2"></span><span class="ambient-star s3"></span><span class="ambient-star s4"></span><span class="room-mote m1"></span><span class="room-mote m2"></span><span class="room-mote m3"></span><span class="train-smoke puff-0"></span><span class="train-smoke puff-1"></span><span class="train-smoke puff-2"></span><span class="train-smoke puff-3"></span><span class="train-smoke puff-4"></span><span class="cup-steam"></span><span class="cup-steam two"></span><span class="cup-steam three"></span></div></div><div class="window-veil"></div><div class="window-cloud"></div><div class="window-glow"></div><span class="firefly one"></span><span class="firefly two"></span></div><div class="landing-copy"><div class="landing-overline">AFTER HOURS · PORTFOLIO RESEARCH</div><h1>Portfolio Lab.</h1><p>Bring your portfolio. Follow the numbers.<br>Keep a notebook of what you learn.</p></div>'''
        st.markdown(scene.replace("__RAIN_MARKUP__", rain_markup), unsafe_allow_html=True)
        st.button("Open your notebook →", key="open_notebook", on_click=lambda: st.session_state.update(notebook_open=True))
        st.button("Bring your portfolio", key="landing_import", on_click=lambda: st.session_state.update(notebook_open=True, source="Import portfolio"))
        motion, lighting = st.columns([1, 1])
        motion.button("Resume scene motion" if paused else "Pause scene motion", key="landing_pause", on_click=lambda: st.session_state.update(landing_paused=not paused))
        lighting.button("Room light · "+ROOM_LIGHTS[light][0], key="landing_light", on_click=change_light, help="Change the artwork's lighting. This is an appearance preference, unrelated to portfolio risk.", width="stretch")
        st.checkbox("Rain at the window", value=rainy, key="landing_rain", on_change=remember_rain, help="Decorative atmosphere only. It follows the scene pause and your reduced-motion preference.")
        st.markdown('<a class="landing-scroll" href="#research-paths">Choose a starting point ↓</a>', unsafe_allow_html=True)
        st.markdown('<div class="landing-foot">PORTFOLIO RESEARCH · AFTER HOURS</div>', unsafe_allow_html=True)



    with st.container(key="home_paths"):
        st.markdown('<div id="research-paths"></div>', unsafe_allow_html=True)
        st.subheader("Choose a starting point")
        st.caption("These paths use your current study. A new notebook starts with invented demo prices; you can bring your own holdings at any time.")
        replay, detective, keep = st.columns(3)
        with replay, st.container(key="home_path_card_replay"):
            st.markdown('<div class="path-stamp">01 · REPLAY</div>', unsafe_allow_html=True)
            st.subheader("Watch two timelines")
            st.write("Take two allocations through the same history. Pause at a turning point and follow the money.")
            st.button("Open Time Machine", key="home_path_replay", on_click=_open_research_path, args=("Time Machine",), width="stretch")
        with detective, st.container(key="home_path_card_detective"):
            st.markdown('<div class="path-stamp">02 · INVESTIGATE</div>', unsafe_allow_html=True)
            st.subheader("Open a case file")
            st.write("Break a drawdown into its holding-by-holding contributions. Lock a hypothesis and test a later period.")
            st.button("Open Risk Detective", key="home_path_detective", on_click=_open_research_path, args=("Risk Detective",), width="stretch")
        with keep, st.container(key="home_path_card_keep"):
            st.markdown('<div class="path-stamp">03 · KEEP</div>', unsafe_allow_html=True)
            st.subheader("Keep your workings")
            st.write("Name your study, save its inputs and notes, and take a readable summary with you.")
            st.button("Save & resume a study", key="home_path_keep", on_click=_open_research_path, args=("Data & report",), width="stretch")
