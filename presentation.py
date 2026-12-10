"""An illustrated night desk around the portfolio notebook. No calculation logic."""
from html import escape
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

SCENE_URL = "app/static/art/after-hours-study.png"
GUIDE_URL = "app/static/art/desk-guide.png"
PAGES = ("Overview", "Time Machine", "Risk & allocation", "Stress lab", "Data & report")


# One palette per mode. Every interface color reads from these tokens, so a new theme is one more entry.
PALETTES = {
    "light": {
        "bg": "#F3EEE2", "bg-dot": "#5867500B", "header-bg": "rgba(243,238,226,.94)",
        "surface": "#FBF7ED", "surface-2": "#E7E3D4", "tint": "#E8E8D9", "field-bg": "#FFFFFF",
        "ink": "#273F38", "ink-strong": "#294C3C", "muted": "#5A6655", "field-ink": "#273F38",
        "line": "#D5CDBA", "line-strong": "#B9AD90", "tint-line": "#BDC6AC",
        "primary": "#38654B", "primary-strong": "#2E594B", "on-primary": "#FFF8E8",
        "accent": "#B6934F", "accent-soft": "#75845C", "rust": "#A65A36",
        "sidebar-bg": "#193C35", "sidebar-edge": "#A98B51", "sidebar-ink": "#EEE8D8",
        "sidebar-line": "#52695B", "sidebar-hover": "#35594B", "sidebar-checked": "#42644F",
        "sidebar-field-bg": "#F3EEE2", "shadow": "#D7D0BE55",
        "stamp-open-bg": "#DDE5D3", "chip-bg": "#E6E8D8", "chip-line": "#ABB89C",
    },
    "dark": {
        "bg": "#121C19", "bg-dot": "#EEE8D80A", "header-bg": "rgba(18,28,25,.94)",
        "surface": "#1A2723", "surface-2": "#22312C", "tint": "#1E2E27", "field-bg": "#22312C",
        "ink": "#EEE8D8", "ink-strong": "#F6EFDD", "muted": "#A9B3A6", "field-ink": "#EEE8D8",
        "line": "#34453E", "line-strong": "#566A5E", "tint-line": "#3C5246",
        "primary": "#6FA285", "primary-strong": "#3D6B54", "on-primary": "#FFF8E8",
        "accent": "#D2B474", "accent-soft": "#8FA06F", "rust": "#E09A73",
        "sidebar-bg": "#0D1613", "sidebar-edge": "#8F7743", "sidebar-ink": "#EEE8D8",
        "sidebar-line": "#2C3F37", "sidebar-hover": "#1F332B", "sidebar-checked": "#2C4A3C",
        "sidebar-field-bg": "#1A2723", "shadow": "#00000055",
        "stamp-open-bg": "#1E3027", "chip-bg": "#1E2E27", "chip-line": "#4B6252",
    },
}
# Chart series: first is "your portfolio", second the comparison. Brighter on dark backgrounds.
CHART_COLORS = {
    "light": ["#32685B", "#B56748", "#B49351", "#537C94", "#8E6A87", "#768157"],
    "dark": ["#7DB896", "#E08E6D", "#D8B76E", "#7FA9C4", "#B892B0", "#A5B27E"],
}
COLORS = CHART_COLORS["light"]  # Kept for existing imports; prefer chart_colors().
_PLOTLY_DEFAULTS = {c.lower(): i for i, c in enumerate(px.colors.qualitative.Plotly)}


def current_mode():
    return "dark" if st.session_state.get("dark_mode", False) else "light"


def palette(mode=None):
    return PALETTES[mode or current_mode()]


def chart_colors(mode=None):
    return CHART_COLORS[mode or current_mode()]


def _rgba(hex_color, alpha):
    h = hex_color.lstrip("#")
    return f"rgba({int(h[0:2], 16)},{int(h[2:4], 16)},{int(h[4:6], 16)},{alpha})"


def heatmap_scale(mode=None):
    p, c = palette(mode), chart_colors(mode)
    return [c[1], p["surface"], c[0]]


def band_fill(mode=None):
    return _rgba(chart_colors(mode)[0], .18)


# Streamlit's own widgets follow its light config theme, so dark mode restyles them here.
# st.dataframe draws on a canvas that CSS cannot reach, so it is framed as a cream paper card instead.
_DARK_WIDGETS = r'''
.stApp, [data-testid="stMain"] {color:var(--ink);}
[data-testid="stMain"] :is(p,li,label,[data-testid="stMarkdownContainer"],[data-testid="stWidgetLabel"]) {color:var(--ink);}
[data-testid="stMain"] [data-testid="stCaptionContainer"] * {color:var(--muted);}
[data-baseweb="input"],[data-baseweb="base-input"],[data-baseweb="textarea"],[data-baseweb="select"]>div,[data-testid="stTextInputRootElement"],[data-testid="stNumberInputContainer"],[data-testid="stSelectbox"] [role="group"],[data-testid="stDateInputField"] {color:var(--field-ink)!important;background:var(--field-bg)!important;border-color:var(--line)!important;}
[data-baseweb="input"] input,[data-baseweb="textarea"] textarea,[data-baseweb="select"] *,[data-testid="stNumberInput"] input,[data-testid="stSelectbox"] input,[data-testid="stTextInputRootElement"] input {color:var(--field-ink)!important;-webkit-text-fill-color:var(--field-ink);}
[data-testid="stNumberInput"] button {background:var(--surface-2)!important;color:var(--ink)!important;border-color:var(--line)!important;}
[data-baseweb="popover"] :is([data-baseweb="menu"],ul,[role="listbox"]) {background:var(--surface)!important;}
[data-baseweb="popover"] li {color:var(--ink)!important;}
[data-baseweb="popover"] li:hover,[data-baseweb="popover"] li[aria-selected="true"] {background:var(--surface-2)!important;}
[data-baseweb="calendar"],[data-baseweb="calendar"] * {background-color:var(--surface)!important;color:var(--ink)!important;}
[data-baseweb="calendar"] [aria-selected="true"] div {background-color:var(--primary-strong)!important;}
[data-baseweb="tooltip"] div {background:var(--surface-2)!important;color:var(--ink)!important;}
[data-testid="stExpander"] details {border-color:var(--line)!important;background:transparent;}
[data-testid="stExpander"] summary,[data-testid="stExpander"] summary * {color:var(--ink)!important;}
[data-testid="stExpander"] summary {background:transparent!important;}
[data-testid="stExpander"] summary:hover {background:var(--surface-2)!important;}
[data-testid="stVerticalBlockBorderWrapper"]:has(> div > [data-testid="stVerticalBlock"]) {border-color:var(--line);}
[data-testid="stFileUploaderDropzone"] {background:var(--surface)!important;color:var(--ink);}
[data-testid="stFileUploaderDropzone"] * {color:var(--ink)!important;}
:is([data-testid="stBaseButton-secondary"],[data-testid="stBaseButton-secondaryFormSubmit"],[data-testid="stBaseButton-minimal"]) {background:var(--surface-2)!important;color:var(--ink)!important;border-color:var(--line-strong)!important;}
:is([data-testid="stBaseButton-secondary"],[data-testid="stBaseButton-secondaryFormSubmit"]):hover {border-color:var(--accent)!important;color:var(--accent)!important;}
[data-testid="stBaseButton-primary"],[data-testid="stBaseButton-primaryFormSubmit"] {background:var(--primary-strong)!important;border-color:var(--primary-strong)!important;color:var(--on-primary)!important;}
[data-testid="stAlert"] {background:var(--surface)!important;border:1px solid var(--line);}
[data-testid="stAlert"] * {color:var(--ink)!important;}
[data-testid="stForm"] {border-color:var(--line)!important;}
[data-testid="stToolbar"] :is(button,span,svg),[data-testid="stHeader"] :is(button,svg) {color:var(--ink)!important;}
[data-testid="stMain"] [data-testid="stDataFrame"] {background:#F3EEE2;border:1px solid var(--accent)!important;padding:6px;}
[data-testid="stCode"] pre,code {background:var(--surface-2)!important;color:var(--ink)!important;}
'''


def theme(motion=True, mode=None):
    mode = mode or current_mode()
    tokens = lambda m: ";".join(f"--{k}:{v}" for k, v in palette(m).items()) + ";color-scheme:" + m
    # The toggle flips in the browser before Python reruns, so CSS follows it directly: no wait for the rerun.
    on, off = ":root:has(.st-key-dark_mode input:checked)", ":root:has(.st-key-dark_mode input:not(:checked))"
    css = ":root{" + tokens(mode) + ";}" + on + "{" + tokens("dark") + ";}" + off + "{" + tokens("light") + ";}" + r'''
    .stApp {background-color:var(--bg);background-image:radial-gradient(var(--bg-dot) .7px,transparent .7px);background-size:5px 5px;}
    .block-container {max-width:1480px;padding-top:3.5rem;padding-bottom:2rem;}
    [data-testid="stHeader"] {background:var(--header-bg);}
    h1,h2,h3 {color:var(--ink);}
    h1,h2 {font-family:Georgia,'Times New Roman',serif!important;font-weight:500!important;letter-spacing:-.6px;}
    h2 {font-size:1.55rem!important;} h3 {font-size:1.15rem!important;letter-spacing:-.25px;}
    hr {margin:.75rem 0!important;border-color:var(--line)!important;}
    [data-testid="stVerticalBlock"] {gap:.7rem;}
    [data-testid="stCaptionContainer"] {color:var(--muted);line-height:1.6;}
    [data-testid="stSidebar"] {background:var(--sidebar-bg);border-right:4px solid var(--sidebar-edge);}
    [data-testid="stSidebar"] [data-testid="stSidebarContent"] {padding-top:.7rem;}
    [data-testid="stSidebar"] :is(h1,h2,h3,p,label,[data-testid="stCaptionContainer"]) {color:var(--sidebar-ink)!important;}
    [data-testid="stSidebar"] h3 {font-family:Georgia,serif;font-weight:400;font-size:1.13rem!important;}
    [data-testid="stSidebar"] hr {border-color:var(--sidebar-line)!important;}
    [data-testid="stSidebar"] :is([data-baseweb="input"],[data-baseweb="base-input"],[data-baseweb="select"]>div,[data-baseweb="textarea"],[data-testid="stTextInputRootElement"],[data-testid="stNumberInputContainer"],[data-testid="stSelectbox"] [role="group"],[data-testid="stDateInputField"]) {background:var(--sidebar-field-bg)!important;}
    [data-testid="stSidebar"] :is(input,textarea) {color:var(--field-ink)!important;-webkit-text-fill-color:var(--field-ink);}
    [data-testid="stSidebar"] [data-testid="stExpander"] details {border-color:var(--sidebar-line)!important;}
    [data-testid="stSidebar"] [data-testid="stExpander"] summary {background:transparent!important;}
    [data-testid="stSidebar"] [data-testid="stExpander"] summary:hover {background:var(--sidebar-hover)!important;}
    [data-testid="stSidebar"] [data-testid="stIconMaterial"] {color:var(--sidebar-ink)!important;}
    [data-testid="stMetricDelta"]:has([data-testid="stMetricDeltaIcon-Up"]) {color:var(--primary)!important;}
    [data-testid="stMetricDelta"]:has([data-testid="stMetricDeltaIcon-Down"]) {color:var(--rust)!important;}
    [data-testid="stDateInputFieldsScroller"] span {color:inherit!important;}
    [data-testid="stMarkdownContainer"] a {color:var(--primary)!important;}
    .stApp :is(input,textarea)::placeholder {color:var(--muted)!important;-webkit-text-fill-color:var(--muted);opacity:1;}
    [data-testid="stSlider"] [data-testid="stSliderTickBarMin"],[data-testid="stSlider"] [data-testid="stSliderTickBarMax"],[data-testid="stSliderThumbValue"] {color:var(--muted)!important;}
    [data-testid="stSidebar"] :is([data-baseweb="select"] *,[data-testid="stSelectbox"] input) {color:var(--field-ink)!important;}
    [data-testid="stSidebar"] [role="combobox"] {color:var(--field-ink)!important;}
    [data-testid="stSidebar"] :is([data-testid="stBaseButton-secondary"],[data-testid="stBaseButton-secondaryFormSubmit"],[data-testid="stBaseButton-minimal"]) {background:transparent!important;border:1px solid var(--sidebar-edge)!important;}
    [data-testid="stSidebar"] :is([data-testid="stBaseButton-secondary"],[data-testid="stBaseButton-secondaryFormSubmit"],[data-testid="stBaseButton-minimal"]) :is(p,span) {color:var(--sidebar-ink)!important;}
    [data-testid="stSidebar"] :is([data-testid="stBaseButton-secondary"],[data-testid="stBaseButton-secondaryFormSubmit"]):hover {background:var(--sidebar-hover)!important;}
    [data-testid="stSidebar"] [data-testid="stNumberInput"] button {background:var(--sidebar-hover)!important;color:var(--sidebar-ink)!important;}
    [data-testid="stSidebar"] [data-testid="stDownloadButton"] button :is(p,span) {color:var(--sidebar-ink)!important;}
    .brand {display:flex;align-items:center;gap:10px;color:#F4EBD6;font:1.55rem Georgia,serif;}
    .brand-mark {font:1.65rem Georgia,serif;color:#DBBE78;border:1px solid #AD9869;border-radius:50%;width:37px;height:37px;display:grid;place-items:center;}
    .brand-small {font:10px ui-monospace,monospace;letter-spacing:2.1px;color:#D5C7A5;margin:6px 0 12px 47px;}
    [data-testid="stRadio"] [role="radiogroup"] {gap:.45rem;flex-wrap:wrap;}
    [data-testid="stRadio"] [role="radiogroup"] label {padding:8px 14px;border:1px solid var(--line-strong);border-radius:3px;transition:background .18s,transform .18s;}
    [data-testid="stRadio"] [role="radiogroup"] label:hover {background:var(--surface-2);transform:translateY(-1px);}
    [data-testid="stRadio"] [role="radiogroup"] label:has(input:checked) {background:var(--primary-strong);border-color:var(--primary-strong);}
    [data-testid="stRadio"] [role="radiogroup"] label:has(input:checked) p {color:var(--on-primary)!important;}
    [data-testid="stSidebar"] [data-testid="stRadio"] [role="radiogroup"] label {border-color:var(--sidebar-line);}
    [data-testid="stSidebar"] [data-testid="stRadio"] [role="radiogroup"] label:hover {background:var(--sidebar-hover);}
    [data-testid="stSidebar"] [data-testid="stRadio"] [role="radiogroup"] label:has(input:checked) {background:var(--sidebar-checked);border-color:#D8BE7A;}
    [data-testid="stMetric"] {background:var(--surface);border:1px solid var(--line);border-top:3px solid var(--primary);border-radius:3px;padding:16px 17px 12px;min-height:114px;box-shadow:2px 3px 0 var(--shadow);animation:page-arrive .4s both;transition:transform .2s,box-shadow .2s;}
    [data-testid="stMetric"]:hover {transform:translateY(-2px);box-shadow:2px 5px 0 var(--shadow);}
    [data-testid="stMetricLabel"],[data-testid="stMetricLabel"] p {color:var(--muted)!important;font-size:.82rem;}
    [data-testid="stMetricValue"] {font-family:Georgia,serif;color:var(--ink-strong);font-size:1.95rem;letter-spacing:-.6px;}
    [data-testid="stVerticalBlockBorderWrapper"] {border-radius:4px;}
    [data-testid="stMain"] [data-testid="stDataFrame"] {border:1px solid var(--line);border-radius:3px;}
    [data-testid="stMain"] [data-testid="stPlotlyChart"] {animation:page-arrive .45s both;}
    div[data-testid="stHorizontalBlock"] {gap:1.05rem;}
    button {transition:transform .18s,box-shadow .18s!important;}
    button:hover {transform:translateY(-1px);}
    button:focus-visible,a:focus-visible {outline:3px solid var(--rust)!important;outline-offset:3px;}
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
    .quiet-heading {border-bottom:2px solid var(--accent);padding:8px 0 14px;margin-bottom:15px;}
    .quiet-heading h1 {font-size:2rem!important;margin:5px 0;}
    .source-line {display:flex;gap:9px;align-items:center;flex-wrap:wrap;margin:6px 0 8px;color:var(--muted);font-size:.78rem;}
    .source-chip {padding:5px 9px;background:var(--chip-bg);color:var(--ink-strong);border:1px solid var(--chip-line);border-radius:2px;font:10px ui-monospace,monospace;letter-spacing:.7px;}
    .folio {display:flex;justify-content:space-between;gap:10px;align-items:center;border-top:1px dashed var(--line-strong);border-bottom:1px dashed var(--line-strong);padding:10px 0;margin:10px 0;color:var(--muted);font:11px ui-monospace,monospace;}
    .folio-pages {display:flex;gap:7px;align-items:center;}
    .folio-stamp {display:grid;place-items:center;width:23px;height:23px;border:1px solid var(--line-strong);border-radius:50%;color:var(--muted);}
    .folio-stamp.opened {border-color:var(--primary);color:var(--primary);background:var(--stamp-open-bg);transform:rotate(-9deg);}
    .folio-stamp.current {background:var(--primary-strong);color:var(--on-primary);transform:rotate(6deg);}
    .guide-note {display:flex;gap:14px;align-items:center;background:var(--tint);border:1px solid var(--tint-line);border-left:4px solid var(--accent-soft);padding:11px 16px 11px 7px;margin:7px 0 18px;animation:page-arrive .45s both;}
    .guide-portrait {width:74px;height:82px;object-fit:cover;object-position:center 10%;flex:0 0 74px;align-self:flex-end;}
    .guide-name {font:10px ui-monospace,monospace;letter-spacing:1.2px;color:var(--primary);margin-bottom:5px;}
    .guide-line {font:1.05rem/1.5 Georgia,serif;color:var(--ink-strong);}
    .guide-disclosure {font-size:.65rem;color:var(--muted);margin-top:4px;}
    .note-card {border-top:1px solid var(--line-strong);padding:14px 2px 7px;}
    .note-label {font:10px ui-monospace,monospace;text-transform:uppercase;letter-spacing:1px;color:var(--muted);margin-bottom:8px;}
    .note-title {font:1.1rem Georgia,serif;color:var(--ink-strong);margin-bottom:7px;}
    .note-body {font-size:.86rem;color:var(--muted);line-height:1.65;}
    .footer-note {border-top:1px dashed var(--line-strong);padding-top:15px;margin-top:25px;color:var(--muted);font-size:.73rem;}
    @keyframes room-breathe {from {transform:scale(1) translateX(0);} to {transform:scale(1.025) translateX(-.35%);}}
    @keyframes guide-breathe {0%,100% {transform:translateY(0);}50% {transform:translateY(3px);}}
    @keyframes lamp-glow {0%,100% {opacity:.45;}50% {opacity:1;}}
    @keyframes firefly-drift {0%,100% {opacity:0;transform:translate(0,0);}35% {opacity:.75;}65% {opacity:.45;transform:translate(10px,-24px);}}
    @keyframes steam-rise {0% {opacity:0;transform:translate(0,5px) scale(.8);}25% {opacity:.6;}100% {opacity:0;transform:translate(-10px,-40px) scale(1.3);}}
    @keyframes page-arrive {from {opacity:.3;transform:translateY(6px);}to {opacity:1;transform:translateY(0);}}
    @media(max-width:700px){.block-container {padding:3.6rem .8rem 1.5rem;}.desk-scene {min-height:290px;}.desk-copy {max-width:79%;padding:25px 20px 30px;}.desk-scene h1 {font-size:2.25rem!important;}.desk-copy p {font-size:.85rem;max-width:230px;}.desk-character {height:65%;right:-7%;max-width:45%;opacity:.92;}.desk-shade {background:linear-gradient(90deg,#0A1D2BF0,#102532B5 65%,#10253244);}.desk-kicker {font-size:9px;letter-spacing:1px;}.art-label {font-size:8px;}[data-testid="stMetricValue"] {font-size:1.7rem;}.folio {font-size:10px;}.guide-portrait {width:58px;flex-basis:58px;height:72px;}.guide-line {font-size:.95rem;}}
    @media(prefers-reduced-motion:reduce){*,*::before,*::after {animation:none!important;transition:none!important;scroll-behavior:auto!important;}}
    '''
    # shortcut: nested CSS needs Chrome 120 / Safari 17.2+; older browsers lose the dark widget styles, prefix each rule if that matters.
    # :where() keeps these rules' specificity as it was before they were gated.
    css += ":where(" + (":root:not(:has(.st-key-dark_mode input:not(:checked)))" if mode == "dark" else on) + "){" + _DARK_WIDGETS + "}"
    if motion:
        # Between the click and the rerun, the switch disagrees with the rendered mode: fade a cover of the old background out.
        # Opacity animates off the main thread, so it stays smooth while the rerun keeps the page busy.
        css += "@media(prefers-reduced-motion:no-preference){" + (on if mode == "light" else off) + " .stApp::after{content:'';position:fixed;inset:0;z-index:999999;pointer-events:none;will-change:opacity;background:" + palette(mode)["bg"] + ";animation:theme-fade .45s ease-out forwards;}}@keyframes theme-fade{to{opacity:0;}}"
    else:
        css += '\n*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important;}'
    st.markdown(f"<style>{css}</style>", unsafe_allow_html=True)


def desk_header(page="Overview", focus=False):
    titles = {"Time Machine": ("Two timelines.<br>One market history.", "Replay your mix. Fork the story. Keep what you discover.", "02 / TIME MACHINE"), "Overview": ("Your portfolio.<br>Let's take a look.", "Settle in. Change the mix, follow the history, and keep the bits that surprise you.", "01 / THE DESK"),
              "Risk & allocation": ("Where the<br>weight really sits.", "A big holding isn't always your biggest risk. Let's separate the two.", "03 / UNDER THE LAMP"),
              "Stress lab": ("A rough day.<br>On paper, first.", "Turn the dials. Try a bad day here before drawing conclusions about the next one.", "04 / THE WEATHER ROOM"),
              "Data & report": ("Keep your<br>workings.", "Prices, assumptions, and results. Everything you need to pick this up again.", "05 / FIELD NOTES")}
    title, subtitle, chapter = titles.get(page, titles["Overview"])
    if focus:
        st.markdown(f'<div class="quiet-heading"><div class="note-label">PORTFOLIO LAB / {escape(chapter)}</div><h1>{title.replace("<br>", " ")}</h1></div>', unsafe_allow_html=True)
        return
    st.markdown(f'''<section class="desk-scene" aria-label="Illustrated evening study"><div class="desk-bg" aria-hidden="true"></div><div class="desk-shade" aria-hidden="true"></div><div class="lamp-halo" aria-hidden="true"></div><span class="firefly one" aria-hidden="true"></span><span class="firefly two" aria-hidden="true"></span><span class="firefly three" aria-hidden="true"></span><span class="steam" aria-hidden="true"></span><span class="steam second" aria-hidden="true"></span><div class="desk-copy"><div class="desk-kicker">PORTFOLIO LAB · AFTER HOURS</div><h1>{title}</h1><p>{escape(subtitle)}</p><div class="desk-tab">{escape(chapter)} &nbsp; / &nbsp; NOTEBOOK OPEN</div></div><img class="desk-character" src="{GUIDE_URL}" alt="Rowan, the illustrated notebook guide"><div class="art-label">AN ORIGINAL ILLUSTRATED DESK</div></section>''', unsafe_allow_html=True)


def folio(page, visited):
    stamps = ''.join(f'<span class="folio-stamp {"current" if p == page else "opened" if p in visited else ""}" aria-label="Page {i}, {"opened" if p in visited else "not opened"}">{i:02d}</span>' for i, p in enumerate(PAGES, 1))
    st.markdown(f'<div class="folio"><span>FIELD NOTEBOOK &nbsp; / &nbsp; {len(visited)} OF {len(PAGES)} PAGES OPENED</span><div class="folio-pages" aria-label="Pages opened in this browser session">{stamps}</div></div>', unsafe_allow_html=True)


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


def _recolor(fig, series):
    """Swap Plotly's default colors, and light-mode series colors, for this mode's series."""
    lookup = dict(_PLOTLY_DEFAULTS)
    # Streamlit swaps Plotly Express colors for placeholders #000001, #000002, ... and fills them in later.
    lookup.update({f"#{i + 1:06x}": i for i in range(16)})
    lookup.update({c.lower(): i for i, c in enumerate(CHART_COLORS["light"])})

    def swap(color):
        if isinstance(color, str) and color.lower() in lookup:
            return series[lookup[color.lower()] % len(series)]
        return color
    for trace in fig.data:
        for part in ("marker", "line"):
            obj = getattr(trace, part, None)
            if obj is not None and getattr(obj, "color", None) is not None:
                obj.color = swap(obj.color)
    for shape in fig.layout.shapes or ():
        if shape.line and shape.line.color:
            shape.line.color = swap(shape.line.color)


def plot(fig, percent=False, height=350, key=None):
    mode = current_mode()
    p, series = palette(mode), chart_colors(mode)
    _recolor(fig, series)
    fig.update_layout(template="plotly_dark" if mode == "dark" else "plotly_white", paper_bgcolor="rgba(0,0,0,0)",
                      plot_bgcolor="rgba(0,0,0,0)", font=dict(family="Georgia, serif", color=p["muted"], size=12),
                      height=height, margin=dict(l=10, r=15, t=35, b=15),
                      colorway=series, legend=dict(orientation="h", y=1.14, x=0),
                      hoverlabel=dict(bgcolor=p["surface"], font_color=p["ink-strong"], bordercolor=p["accent"]),
                      hovermode=fig.layout.hovermode or "x unified")
    fig.update_xaxes(showgrid=False, zeroline=False, linecolor=p["line"])
    fig.update_yaxes(gridcolor=_rgba(p["line-strong"], .35), zeroline=False)
    if percent:
        fig.update_yaxes(tickformat=".0%")
    # theme=None: Streamlit's chart theme would otherwise override this palette and the legend text color.
    st.plotly_chart(fig, width="stretch", key=key, theme=None,
                    config={"displaylogo": False, "scrollZoom": False})


def growth_chart(result, comparison, value, label):
    frame = pd.concat([result.portfolio.rename("Your portfolio"), comparison.rename(label)], axis=1)
    wealth = (1 + frame).cumprod() * value
    first = pd.DataFrame([[value, value]], index=[result.prices.index[0]], columns=wealth.columns)
    wealth = pd.concat([first, wealth])
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=wealth.index, y=wealth.iloc[:, 0], name="Your portfolio", mode="lines",
                            line=dict(color=chart_colors()[0], width=2.7), hovertemplate="%{y:,.2f}<extra>Your portfolio</extra>"))
    fig.add_trace(go.Scatter(x=wealth.index, y=wealth.iloc[:, 1], name=label, mode="lines",
                            line=dict(color=chart_colors()[1], width=1.8, dash="dot"), hovertemplate="%{y:,.2f}<extra>Comparison</extra>"))
    return fig, wealth


def pct(value, decimals=1):
    return "—" if value is None or pd.isna(value) else f"{value:.{decimals}%}"


def ratio(value):
    return "—" if value is None or pd.isna(value) else f"{value:.2f}"
