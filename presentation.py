"""An illustrated night desk around the portfolio notebook. No calculation logic."""
from html import escape
import pandas as pd
import plotly.graph_objects as go
import streamlit as st

COLORS = ["#32685B", "#B56748", "#B49351", "#537C94", "#8E6A87", "#768157"]
SCENE_URL = "app/static/art/after-hours-study.png"
GUIDE_URL = "app/static/art/desk-guide.png"
PAGES = ("Overview", "Risk & allocation", "Stress lab", "Data & report")


def theme(motion=True):
    css = r'''
    :root {--ink:#273F38;--muted:#6B756A;--paper:#F6F1E5;--line:#D5CDBA;--brass:#B6934F;--rust:#AD5D42;}
    .stApp {background-color:#F3EEE2;background-image:radial-gradient(#5867500b .7px,transparent .7px);background-size:5px 5px;}
    .block-container {max-width:1480px;padding-top:3.5rem;padding-bottom:2rem;}
    [data-testid="stHeader"] {background:rgba(243,238,226,.94);}
    h1,h2,h3 {color:var(--ink);}
    h1,h2 {font-family:Georgia,'Times New Roman',serif!important;font-weight:500!important;letter-spacing:-.6px;}
    h2 {font-size:1.55rem!important;} h3 {font-size:1.15rem!important;letter-spacing:-.25px;}
    hr {margin:.75rem 0!important;border-color:var(--line)!important;}
    [data-testid="stVerticalBlock"] {gap:.7rem;}
    [data-testid="stCaptionContainer"] {color:#687165;line-height:1.6;}
    [data-testid="stSidebar"] {background:#193C35;border-right:4px solid #A98B51;}
    [data-testid="stSidebar"] [data-testid="stSidebarContent"] {padding-top:.7rem;}
    [data-testid="stSidebar"] :is(h1,h2,h3,p,label,[data-testid="stCaptionContainer"]) {color:#EEE8D8!important;}
    [data-testid="stSidebar"] h3 {font-family:Georgia,serif;font-weight:400;font-size:1.13rem!important;}
    [data-testid="stSidebar"] hr {border-color:#52695B!important;}
    [data-testid="stSidebar"] input {color:#273F38!important;}
    [data-testid="stSidebar"] [data-testid="stExpander"] {border-color:#718174;}
    [data-testid="stSidebar"] [data-baseweb="select"] {color:#273F38;}
    [data-testid="stSidebar"] [role="combobox"] {color:#273F38!important;}
    .brand {display:flex;align-items:center;gap:10px;color:#F4EBD6;font:1.55rem Georgia,serif;}
    .brand-mark {font:1.65rem Georgia,serif;color:#DBBE78;border:1px solid #AD9869;border-radius:50%;width:37px;height:37px;display:grid;place-items:center;}
    .brand-small {font:10px ui-monospace,monospace;letter-spacing:2.1px;color:#D5C7A5;margin:6px 0 12px 47px;}
    [data-testid="stRadio"] [role="radiogroup"] {gap:.45rem;flex-wrap:wrap;}
    [data-testid="stRadio"] [role="radiogroup"] label {padding:8px 14px;border:1px solid #C3BEAC;border-radius:3px;transition:background .18s,transform .18s;}
    [data-testid="stRadio"] [role="radiogroup"] label:hover {background:#E7E3D4;transform:translateY(-1px);}
    [data-testid="stRadio"] [role="radiogroup"] label:has(input:checked) {background:#2E594B;border-color:#2E594B;}
    [data-testid="stRadio"] [role="radiogroup"] label:has(input:checked) p {color:#FFF8E8!important;}
    [data-testid="stSidebar"] [data-testid="stRadio"] [role="radiogroup"] label {border-color:#637A68;}
    [data-testid="stSidebar"] [data-testid="stRadio"] [role="radiogroup"] label:hover {background:#35594B;}
    [data-testid="stSidebar"] [data-testid="stRadio"] [role="radiogroup"] label:has(input:checked) {background:#42644F;border-color:#D8BE7A;}
    [data-testid="stMetric"] {background:#FBF7ED;border:1px solid #D3C9B5;border-top:3px solid #476A55;border-radius:3px;padding:16px 17px 12px;min-height:114px;box-shadow:2px 3px 0 #D7D0BE55;animation:page-arrive .4s both;transition:transform .2s,box-shadow .2s;}
    [data-testid="stMetric"]:hover {transform:translateY(-2px);box-shadow:2px 5px 0 #D7D0BE88;}
    [data-testid="stMetricLabel"] {color:#5F695D;font-size:.82rem;}
    [data-testid="stMetricValue"] {font-family:Georgia,serif;color:#294C3C;font-size:1.95rem;letter-spacing:-.6px;}
    [data-testid="stVerticalBlockBorderWrapper"] {border-radius:4px;}
    [data-testid="stMain"] [data-testid="stDataFrame"] {border:1px solid #D5CCB9;border-radius:3px;}
    [data-testid="stMain"] [data-testid="stPlotlyChart"] {animation:page-arrive .45s both;}
    div[data-testid="stHorizontalBlock"] {gap:1.05rem;}
    button {transition:transform .18s,box-shadow .18s!important;}
    button:hover {transform:translateY(-1px);}
    button:focus-visible,a:focus-visible {outline:3px solid #A65A36!important;outline-offset:3px;}
    .desk-scene {position:relative;isolation:isolate;overflow:hidden;min-height:330px;border:1px solid #768271;border-bottom:4px solid #AE8D51;border-radius:5px;background:#162C35;margin-bottom:15px;box-shadow:0 6px 18px #233D2517;}
    .desk-bg {position:absolute;inset:-2%;z-index:-2;background:url("app/static/art/after-hours-study.png") center 53%/cover no-repeat;animation:room-breathe 32s ease-in-out infinite alternate;}
    .desk-shade {position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,#0A1D2BE6 0%,#102532A8 42%,#10253211 75%);}
    .desk-copy {position:relative;z-index:2;max-width:62%;padding:37px 34px 47px;}
    .desk-kicker {font:10px ui-monospace,monospace;letter-spacing:2.2px;color:#DCC593;margin-bottom:17px;}
    .desk-scene h1 {font-family:Georgia,serif!important;color:#FBF0D8;font-size:clamp(2rem,3.5vw,3.55rem)!important;line-height:1.05!important;letter-spacing:-1.2px;max-width:580px;margin:0 0 15px!important;}
    .desk-copy p {font-size:.95rem;color:#EBE4D3;max-width:420px;line-height:1.6;}
    .desk-tab {display:inline-block;border-top:1px solid #D4B87C70;padding-top:12px;margin-top:7px;color:#E1CCA1;font:11px ui-monospace,monospace;}
    .desk-character {position:absolute;z-index:1;right:5%;bottom:-5px;width:auto;height:94%;max-width:37%;object-fit:contain;filter:drop-shadow(0 6px 8px #061D2499);animation:guide-breathe 6s ease-in-out infinite;}
    .art-label {position:absolute;bottom:8px;right:12px;color:#F1DEB6;font:9px ui-monospace,monospace;letter-spacing:.6px;text-shadow:0 1px 4px #17292A;z-index:3;}
    .lamp-halo {position:absolute;right:16%;top:27%;width:24%;height:50%;border-radius:50%;background:radial-gradient(ellipse,#E8B96F1A,transparent 65%);animation:lamp-glow 7s ease-in-out infinite;pointer-events:none;}
    .firefly {position:absolute;background:#FFE0A2;width:3px;height:3px;border-radius:50%;box-shadow:0 0 9px #FFE0A2;opacity:0;animation:firefly-drift 8s infinite ease-in-out;pointer-events:none;}
    .firefly.one {left:61%;top:44%;animation-delay:-1s;}.firefly.two {left:79%;top:21%;animation-delay:-4s;}.firefly.three {left:53%;top:68%;animation-delay:-6s;}
    .steam {position:absolute;right:16%;bottom:8%;width:8px;height:50px;border-left:1px solid #EEE5C64D;border-radius:60%;animation:steam-rise 5s linear infinite;pointer-events:none;}
    .steam.second {right:17%;animation-delay:-2.7s;}
    .quiet-heading {border-bottom:2px solid #B69B62;padding:8px 0 14px;margin-bottom:15px;}
    .quiet-heading h1 {font-size:2rem!important;margin:5px 0;}
    .source-line {display:flex;gap:9px;align-items:center;flex-wrap:wrap;margin:6px 0 8px;color:#5E6D5D;font-size:.78rem;}
    .source-chip {padding:5px 9px;background:#E6E8D8;color:#33513C;border:1px solid #ABB89C;border-radius:2px;font:10px ui-monospace,monospace;letter-spacing:.7px;}
    .folio {display:flex;justify-content:space-between;gap:10px;align-items:center;border-top:1px dashed #B9AD90;border-bottom:1px dashed #B9AD90;padding:10px 0;margin:10px 0;color:#596553;font:11px ui-monospace,monospace;}
    .folio-pages {display:flex;gap:7px;align-items:center;}
    .folio-stamp {display:grid;place-items:center;width:23px;height:23px;border:1px solid #C0B79D;border-radius:50%;color:#A59B84;}
    .folio-stamp.opened {border-color:#59735B;color:#3D654A;background:#DDE5D3;transform:rotate(-9deg);}
    .folio-stamp.current {background:#365F48;color:#FFF6DD;transform:rotate(6deg);}
    .guide-note {display:flex;gap:14px;align-items:center;background:#E8E8D9;border:1px solid #BDC6AC;border-left:4px solid #75845C;padding:11px 16px 11px 7px;margin:7px 0 18px;animation:page-arrive .45s both;}
    .guide-portrait {width:74px;height:82px;object-fit:cover;object-position:center 10%;flex:0 0 74px;align-self:flex-end;}
    .guide-name {font:10px ui-monospace,monospace;letter-spacing:1.2px;color:#59704E;margin-bottom:5px;}
    .guide-line {font:1.05rem/1.5 Georgia,serif;color:#304D3D;}
    .guide-disclosure {font-size:.65rem;color:#66765E;margin-top:4px;}
    .note-card {border-top:1px solid #AC9F7C;padding:14px 2px 7px;}
    .note-label {font:10px ui-monospace,monospace;text-transform:uppercase;letter-spacing:1px;color:#74745E;margin-bottom:8px;}
    .note-title {font:1.1rem Georgia,serif;color:#314C39;margin-bottom:7px;}
    .note-body {font-size:.86rem;color:#66705E;line-height:1.65;}
    .footer-note {border-top:1px dashed #BDB197;padding-top:15px;margin-top:25px;color:#687260;font-size:.73rem;}
    @keyframes room-breathe {from {transform:scale(1) translateX(0);} to {transform:scale(1.025) translateX(-.35%);}}
    @keyframes guide-breathe {0%,100% {transform:translateY(0);}50% {transform:translateY(3px);}}
    @keyframes lamp-glow {0%,100% {opacity:.45;}50% {opacity:1;}}
    @keyframes firefly-drift {0%,100% {opacity:0;transform:translate(0,0);}35% {opacity:.75;}65% {opacity:.45;transform:translate(10px,-24px);}}
    @keyframes steam-rise {0% {opacity:0;transform:translate(0,5px) scale(.8);}25% {opacity:.6;}100% {opacity:0;transform:translate(-10px,-40px) scale(1.3);}}
    @keyframes page-arrive {from {opacity:.3;transform:translateY(6px);}to {opacity:1;transform:translateY(0);}}
    @media(max-width:700px){.block-container {padding:3.6rem .8rem 1.5rem;}.desk-scene {min-height:290px;}.desk-copy {max-width:79%;padding:25px 20px 30px;}.desk-scene h1 {font-size:2.25rem!important;}.desk-copy p {font-size:.85rem;max-width:230px;}.desk-character {height:65%;right:-7%;max-width:45%;opacity:.92;}.desk-shade {background:linear-gradient(90deg,#0A1D2BF0,#102532B5 65%,#10253244);}.desk-kicker {font-size:9px;letter-spacing:1px;}.art-label {font-size:8px;}[data-testid="stMetricValue"] {font-size:1.7rem;}.folio {font-size:10px;}.guide-portrait {width:58px;flex-basis:58px;height:72px;}.guide-line {font-size:.95rem;}}
    @media(prefers-reduced-motion:reduce){*,*::before,*::after {animation:none!important;transition:none!important;scroll-behavior:auto!important;}}
    '''
    if not motion:
        css += '\n*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important;}'
    st.markdown(f"<style>{css}</style>", unsafe_allow_html=True)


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
    .landing-copy {position:relative;max-width:520px;color:#FAF0DB;padding-top:25svh;}
    .landing-overline {font:11px ui-monospace,monospace;letter-spacing:3px;color:#DEC99C;margin-bottom:20px;}
    .landing-copy h1 {font:clamp(3rem,7vw,6rem)/1.02 Georgia,serif!important;color:#FFF3DB!important;letter-spacing:-2px;margin:0 0 18px!important;}
    .landing-copy h1 {padding:0!important;}
    .landing-copy [data-testid="stHeaderActionElements"] {display:none!important;}
    .landing-copy p {color:#E8E2D4;font-size:1.05rem;line-height:1.7;max-width:365px;}
    .st-key-homepage [data-testid="stElementContainer"] {position:relative;z-index:1;}
    .st-key-open_notebook button {background:#F2E5C5!important;color:#203E36!important;border:1px solid #D6BB80!important;padding:14px 25px!important;border-radius:3px!important;min-height:54px;box-shadow:0 5px 24px #081B2D40;}
    .st-key-open_notebook button:hover {background:#FFF3D8!important;box-shadow:0 6px 28px #E0BA6333;}
    .st-key-landing_pause button {background:transparent!important;color:#E8DDC5!important;border:0!important;padding:8px 0!important;font-size:.8rem;}
    .landing-foot {position:relative;color:#CABFA8;font:10px ui-monospace,monospace;letter-spacing:1px;margin-top:10px;}
    @keyframes window-drift {from {transform:scale(1);}to {transform:scale(1.035) translateX(-.4%);}}
    @keyframes cloud-pass {from {transform:translateX(-5%);}to {transform:translateX(30%);}}
    @media(max-width:700px){.st-key-homepage {padding:32px 25px!important;min-height:100svh;}.window-art {background-position:64% 45%;}.window-veil {background:linear-gradient(0deg,#091A2AF0, #0A1D2C25 95%);}.landing-copy {padding-top:35svh;}.landing-copy h1 {font-size:3.6rem!important;}.landing-copy p {font-size:.95rem;max-width:290px;}.landing-overline {font-size:9px;letter-spacing:2px;}}
    @media(prefers-reduced-motion:reduce){.window-scene *{animation:none!important;}}
    </style>''', unsafe_allow_html=True)
    if paused:
        st.markdown('<style>.window-scene *{animation:none!important;}</style>', unsafe_allow_html=True)
    with st.container(key="homepage"):
        st.markdown('''<div class="window-scene" aria-hidden="true"><div class="window-art"></div><div class="window-veil"></div><div class="window-cloud"></div><div class="window-glow"></div><span class="firefly one"></span><span class="firefly two"></span><span class="steam"></span><span class="steam second"></span></div><div class="landing-copy"><div class="landing-overline">A LITTLE ROOM TO THINK</div><h1>Portfolio Lab.</h1><p>Your portfolio, a notebook, and a view.<br>Take a closer look at the numbers.</p></div>''', unsafe_allow_html=True)
        st.button("Open your notebook →", key="open_notebook", on_click=lambda: st.session_state.update(notebook_open=True))
        st.button("Resume scene motion" if paused else "Pause scene motion", key="landing_pause", on_click=lambda: st.session_state.update(landing_paused=not paused))
        st.markdown('<div class="landing-foot">PORTFOLIO RESEARCH · AFTER HOURS</div>', unsafe_allow_html=True)


def desk_header(page="Overview", focus=False):
    titles = {"Overview": ("Your portfolio.<br>Let's take a look.", "Settle in. Change the mix, follow the history, and keep the bits that surprise you.", "01 / THE DESK"),
              "Risk & allocation": ("Where the<br>weight really sits.", "A big holding isn't always your biggest risk. Let's separate the two.", "02 / UNDER THE LAMP"),
              "Stress lab": ("A rough day.<br>On paper, first.", "Turn the dials. Try a bad day here before drawing conclusions about the next one.", "03 / THE WEATHER ROOM"),
              "Data & report": ("Keep your<br>workings.", "Prices, assumptions, and results. Everything you need to pick this up again.", "04 / FIELD NOTES")}
    title, subtitle, chapter = titles.get(page, titles["Overview"])
    if focus:
        st.markdown(f'<div class="quiet-heading"><div class="note-label">PORTFOLIO LAB / {escape(chapter)}</div><h1>{title.replace("<br>", " ")}</h1></div>', unsafe_allow_html=True)
        return
    st.markdown(f'''<section class="desk-scene" aria-label="Illustrated evening study"><div class="desk-bg" aria-hidden="true"></div><div class="desk-shade" aria-hidden="true"></div><div class="lamp-halo" aria-hidden="true"></div><span class="firefly one" aria-hidden="true"></span><span class="firefly two" aria-hidden="true"></span><span class="firefly three" aria-hidden="true"></span><span class="steam" aria-hidden="true"></span><span class="steam second" aria-hidden="true"></span><div class="desk-copy"><div class="desk-kicker">PORTFOLIO LAB · AFTER HOURS</div><h1>{title}</h1><p>{escape(subtitle)}</p><div class="desk-tab">{escape(chapter)} &nbsp; / &nbsp; NOTEBOOK OPEN</div></div><img class="desk-character" src="{GUIDE_URL}" alt="Rowan, the illustrated notebook guide"><div class="art-label">AN ORIGINAL ILLUSTRATED DESK</div></section>''', unsafe_allow_html=True)


def folio(page, visited):
    stamps = ''.join(f'<span class="folio-stamp {"current" if p == page else "opened" if p in visited else ""}" aria-label="Page {i}, {"opened" if p in visited else "not opened"}">{i:02d}</span>' for i, p in enumerate(PAGES, 1))
    st.markdown(f'<div class="folio"><span>FIELD NOTEBOOK &nbsp; / &nbsp; {len(visited)} OF 4 PAGES OPENED</span><div class="folio-pages" aria-label="Pages opened in this browser session">{stamps}</div></div>', unsafe_allow_html=True)


def guide_note(page, metrics, comparison_label, risk_shares):
    if page == "Overview":
        outcome = "ahead of" if metrics["total_return"] >= 0 else "behind"
        line = f"This mix ended {abs(metrics['total_return']):.1%} {outcome} where it started. The next question is how much of a dip you had to sit through."
    elif page == "Risk & allocation":
        if risk_shares.notna().any():
            asset = risk_shares.idxmax()
            line = f"{asset} accounts for {risk_shares[asset]:.0%} of modeled risk at the latest weights. Compare that with its share of your money. They can be quite different."
        else:
            line = "These prices barely moved. Some risk measures won't have a useful value here; a dash is more honest than a made-up score."
    elif page == "Stress lab":
        line = "The shocks are yours to choose. The numbers show what they'd do to this mix—not what the market is about to do."
    else:
        line = "Take the workings with you. The research pack has the prices, settings, and results, so you don't have to trust a screenshot."
    st.markdown(f'<aside class="guide-note" aria-label="Notebook guide note"><img class="guide-portrait" src="{GUIDE_URL}" alt=""><div><div class="guide-name">ROWAN / A NOTE IN THE MARGIN</div><div class="guide-line">{escape(line)}</div><div class="guide-disclosure">Illustrated guide · fixed notes tied to this analysis, not a live adviser</div></div></aside>', unsafe_allow_html=True)


def note(title, body, label="IN THE MARGIN"):
    st.markdown(f'<div class="note-card"><div class="note-label">{escape(label)}</div><div class="note-title">{escape(str(title))}</div><div class="note-body">{escape(str(body))}</div></div>', unsafe_allow_html=True)


def plot(fig, percent=False, height=350, key=None):
    fig.update_layout(template="plotly_white", paper_bgcolor="rgba(0,0,0,0)",
                      plot_bgcolor="rgba(0,0,0,0)", font=dict(family="Georgia, serif", color="#51644F", size=12),
                      height=height, margin=dict(l=10, r=15, t=35, b=15),
                      colorway=COLORS, legend=dict(orientation="h", y=1.14, x=0),
                      hoverlabel=dict(bgcolor="#FCF7E9", font_color="#274C39", bordercolor="#B4A47D"),
                      hovermode=fig.layout.hovermode or "x unified")
    fig.update_xaxes(showgrid=False, zeroline=False)
    fig.update_yaxes(gridcolor="rgba(190,184,159,0.33)", zeroline=False)
    if percent:
        fig.update_yaxes(tickformat=".0%")
    st.plotly_chart(fig, width="stretch", key=key,
                    config={"displaylogo": False, "scrollZoom": False})


def growth_chart(result, comparison, value, label):
    frame = pd.concat([result.portfolio.rename("Your portfolio"), comparison.rename(label)], axis=1)
    wealth = (1 + frame).cumprod() * value
    first = pd.DataFrame([[value, value]], index=[result.prices.index[0]], columns=wealth.columns)
    wealth = pd.concat([first, wealth])
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=wealth.index, y=wealth.iloc[:, 0], name="Your portfolio", mode="lines",
                            line=dict(color=COLORS[0], width=2.7), hovertemplate="%{y:,.2f}<extra>Your portfolio</extra>"))
    fig.add_trace(go.Scatter(x=wealth.index, y=wealth.iloc[:, 1], name=label, mode="lines",
                            line=dict(color=COLORS[1], width=1.8, dash="dot"), hovertemplate="%{y:,.2f}<extra>Comparison</extra>"))
    return fig, wealth


def pct(value, decimals=1):
    return "—" if value is None or pd.isna(value) else f"{value:.{decimals}%}"


def ratio(value):
    return "—" if value is None or pd.isna(value) else f"{value:.2f}"
