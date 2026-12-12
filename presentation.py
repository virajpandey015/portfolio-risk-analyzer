"""An illustrated night desk around the portfolio notebook. No calculation logic."""
from html import escape
import pandas as pd
from pandas.io.formats.style import Styler
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st
from risk import drawdown_episode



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
        "chip-bg": "#E6E8D8", "chip-line": "#ABB89C",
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
        "chip-bg": "#1E2E27", "chip-line": "#4B6252",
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
[data-testid="stMain"] [data-testid="stCaptionContainer"] * {color:color-mix(in srgb, var(--muted) 70%, var(--ink));}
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
[data-testid="stForm"] {border-color:var(--line)!important;}
[data-testid="stToolbar"] :is(button,span,svg),[data-testid="stHeader"] :is(button,svg) {color:var(--ink)!important;}
[data-testid="stMain"] [data-testid="stDataFrame"] {background:#F3EEE2;border:1px solid var(--accent)!important;padding:6px;}
[data-testid="stCode"] pre,code {background:var(--surface-2)!important;color:var(--ink)!important;}
:is([data-testid="stSelectbox"],[data-testid="stMultiSelect"],[data-testid="stDateInput"]) svg {color:var(--field-ink)!important;}
:is([data-baseweb="input"],[data-baseweb="select"]>div,[data-testid="stNumberInputContainer"]) {border:1px solid var(--line-strong)!important;}
[data-testid="stTooltipHoverTarget"] button {background:transparent!important;border:0!important;color:var(--muted)!important;}
[data-testid="stTooltipHoverTarget"] svg {stroke:var(--muted)!important;}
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
    [data-testid="stMainMenu"] {display:none;}
    h1,h2,h3 {color:var(--ink);}
    h1,h2 {font-family:Georgia,'Times New Roman',serif!important;font-weight:500!important;letter-spacing:-.6px;}
    h2 {font-size:1.55rem!important;} h3 {font-size:1.1rem!important;font-weight:600!important;letter-spacing:0;}
    hr {margin:.75rem 0!important;border-color:var(--line)!important;}
    [data-testid="stVerticalBlock"] {gap:.7rem;}
    [data-testid="stCaptionContainer"] {color:var(--muted);line-height:1.6;font-size:.9rem;}
    [data-testid="stSidebar"] {background:var(--sidebar-bg);border-right:1px solid var(--sidebar-edge);}
    [data-testid="stSidebar"] [data-testid="stSidebarContent"] {padding-top:.7rem;}
    [data-testid="stSidebar"] :is(h1,h2,h3,p,label,[data-testid="stCaptionContainer"]) {color:var(--sidebar-ink)!important;}
    [data-testid="stSidebar"] h3 {font-family:Georgia,serif;font-weight:400!important;font-size:1.13rem!important;}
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
    [data-testid="stSidebar"] .st-key-back_home button {background:transparent!important;border:0!important;padding:0;min-height:0;gap:10px;color:#F4EBD6!important;}
    .st-key-back_home button::before {content:"⌁";font:1.65rem Georgia,serif;color:#DBBE78;border:1px solid #AD9869;border-radius:50%;width:37px;height:37px;display:grid;place-items:center;}
    .st-key-back_home button p {font:1.55rem Georgia,serif!important;color:#F4EBD6!important;}
    .st-key-back_home button:hover p {text-decoration:underline;text-underline-offset:4px;text-decoration-thickness:1px;}
    [data-testid="stLayoutWrapper"]:has(> .st-key-display_prefs) {order:99;}
    .brand-small {font-family:inherit;font-size:.7rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#D5C7A5;margin:6px 0 12px 47px;}
    [data-testid="stRadio"] [role="radiogroup"] {gap:.45rem;flex-wrap:wrap;}
    [data-testid="stRadio"] [role="radiogroup"] label {padding:8px 14px;border:1px solid var(--line-strong);border-radius:4px;transition:background .15s;}
    [data-testid="stRadio"] [role="radiogroup"] label:hover {background:var(--surface-2);}
    [data-testid="stRadio"] [role="radiogroup"] label:has(input:checked) {background:var(--primary-strong);border-color:var(--primary-strong);}
    [data-testid="stRadio"] [role="radiogroup"] label:has(input:checked) p {color:var(--on-primary)!important;}
    [data-testid="stSidebar"] [data-testid="stRadio"] [role="radiogroup"] label {border-color:var(--sidebar-line);}
    [data-testid="stSidebar"] [data-testid="stRadio"] [role="radiogroup"] label:hover {background:var(--sidebar-hover);}
    [data-testid="stSidebar"] [data-testid="stRadio"] [role="radiogroup"] label:has(input:checked) {background:var(--sidebar-checked);border-color:#D8BE7A;}
    [data-testid="stRadioOption"] > div > div:not([data-testid]) {display:none;}
    [data-testid="stRadioOption"]:has(input:focus-visible) {outline:2px solid var(--primary);outline-offset:2px;}
    .st-key-view, .st-key-view [data-testid="stRadio"] {width:100%!important;}
    .st-key-view [role="radiogroup"] {gap:1.6rem;width:100%;border-bottom:1px solid var(--line-strong);}
    .st-key-view [role="radiogroup"] label {padding:6px 0 9px;margin-bottom:-1px;border:0;border-bottom:2px solid transparent;border-radius:0;background:transparent!important;transform:none!important;}
    .st-key-view [role="radiogroup"] label p {color:var(--muted)!important;}
    .st-key-view [role="radiogroup"] label:hover p {color:var(--ink-strong)!important;}
    .st-key-view [role="radiogroup"] label:has(input:checked) {border-bottom-color:var(--primary);}
    .st-key-view [role="radiogroup"] label:has(input:checked) p {color:var(--ink-strong)!important;font-weight:600;}
    [data-testid="stMetric"] {background:var(--surface);border:1px solid var(--line);border-radius:4px;padding:16px 17px 12px;min-height:114px;}
    [data-testid="stMetricLabel"],[data-testid="stMetricLabel"] p {color:var(--muted)!important;font-size:.82rem;}
    [data-testid="stMetricValue"] {color:var(--ink-strong);font-size:1.95rem;font-weight:600;letter-spacing:-.5px;font-variant-numeric:tabular-nums;}
    /* Alerts: a paper note with a colored left rule. Info ink, success primary + check, error rust. */
    .stApp [data-testid="stAlertContainer"] {background:var(--surface)!important;border:1px solid var(--line);border-left:2px solid var(--ink-strong);border-radius:4px!important;}
    .stApp [data-testid="stAlertContainer"] * {color:var(--ink)!important;}
    .stApp [data-testid="stAlertContainer"]:has([data-testid="stAlertContentSuccess"]) {border-left-color:var(--primary);}
    [data-testid="stAlertContentSuccess"] p::before {content:"✓";margin-right:8px;font-weight:700;color:var(--primary);}
    .stApp [data-testid="stAlertContainer"]:has(:is([data-testid="stAlertContentError"],[data-testid="stAlertContentWarning"])) {background:color-mix(in srgb,var(--rust) 8%,var(--surface))!important;border-left-color:var(--rust);}
    [data-testid="stSidebar"] [data-testid="stAlertContainer"] {background:transparent!important;border:0;border-left:2px solid var(--sidebar-edge);}
    [data-testid="stSidebar"] [data-testid="stAlertContainer"] * {color:var(--sidebar-ink)!important;}
    [data-testid="stSidebar"] [data-testid="stAlertContainer"]:has(:is([data-testid="stAlertContentError"],[data-testid="stAlertContentWarning"])) {background:transparent!important;border-left-color:#E09A73;}
    /* One card: paper fill, hairline border, 4px corners, no shadow. */
    [data-testid="stMain"] [class*="st-key-card_"] {background:var(--surface);border:1px solid var(--line)!important;border-radius:4px;}
    .stApp :is([data-testid="stExpander"] details,[data-baseweb="input"],[data-baseweb="base-input"],[data-baseweb="select"]>div,[data-baseweb="textarea"],[data-testid="stFileUploaderDropzone"],button) {border-radius:4px!important;}
    [data-testid="stMain"] [data-testid="stDataFrame"] {background:var(--surface);border:1px solid var(--line);border-radius:4px;overflow:hidden;}
    [data-testid="stTable"] table {width:100%;background:var(--surface);border:1px solid var(--line)!important;border-collapse:collapse;font-size:.88rem;font-variant-numeric:tabular-nums;}
    [data-testid="stTable"] :is(th,td) {border:0!important;border-bottom:1px solid var(--line)!important;padding:8px 12px!important;color:var(--ink);text-align:right!important;}
    [data-testid="stTable"] :is(th,td):first-child {text-align:left!important;}
    [data-testid="stTable"] tr:last-child td {border-bottom:0!important;}
    [data-testid="stTable"] th, [data-testid="stTable"] th p {color:var(--muted)!important;font-size:.78rem;font-weight:600;}
    div[data-testid="stHorizontalBlock"] {gap:1.05rem;}
    /* Hover changes colour only; press gives the feedback. */
    button {transition:transform .1s ease-out,background-color .15s,border-color .15s,color .15s,box-shadow .15s!important;}
    button:active:not(:disabled) {transform:scale(.97);}
    /* Allocation fields are typed, not nudged: hide their −/+ steppers. */
    :is([class*="st-key-holding_"],[class*="st-key-fork_input_"]) :is([data-testid="stNumberInputStepDown"],[data-testid="stNumberInputStepUp"]) {display:none;}
    button:focus-visible,a:focus-visible {outline:3px solid var(--rust)!important;outline-offset:3px;}
    .firefly {position:absolute;background:#FFE0A2;width:3px;height:3px;border-radius:50%;box-shadow:0 0 9px #FFE0A2;opacity:0;animation:firefly-drift 8s infinite ease-in-out;pointer-events:none;}
    .firefly.one {left:61%;top:44%;animation-delay:-1s;}.firefly.two {left:79%;top:21%;animation-delay:-4s;}.firefly.three {left:53%;top:68%;animation-delay:-6s;}
    .steam {position:absolute;right:16%;bottom:8%;width:8px;height:50px;border-left:1px solid #EEE5C64D;border-radius:60%;animation:steam-rise 5s linear infinite;pointer-events:none;}
    .steam.second {right:17%;animation-delay:-2.7s;}
    .source-line {display:flex;gap:9px;align-items:center;flex-wrap:wrap;margin:6px 0 8px;color:var(--muted);font-size:.78rem;}
    .source-chip {padding:5px 9px;background:var(--chip-bg);color:var(--ink-strong);border:1px solid var(--chip-line);border-radius:4px;font-family:inherit;font-size:.7rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;}
    .page-head {border-bottom:1px solid var(--line-strong);padding:4px 0 16px;margin-bottom:-10px;}
    .page-head h1 {font-family:Georgia,serif!important;font-weight:500!important;font-size:2.8rem!important;line-height:1.05!important;letter-spacing:-1px;color:var(--ink-strong);margin:0 0 10px!important;padding:0!important;}
    .page-head p {color:var(--muted);font-size:1.05rem;margin:0;max-width:640px;}
    .st-key-analyst_note {border-left:1px solid var(--accent);padding:2px 0 2px 18px;margin:6px 0 10px;gap:0!important;}
    .analyst-note p {margin:0 0 6px;max-width:720px;}
    .analyst-read {font:1.05rem/1.5 Georgia,serif;color:var(--ink-strong);}
    .analyst-next {font-size:.9rem;color:var(--ink);}
    .analyst-next span {font-size:.72rem;text-transform:uppercase;letter-spacing:1px;color:var(--primary);margin-right:8px;font-weight:600;}
    .analyst-term {font-size:.85rem;color:var(--muted);}
    .analyst-term b {color:var(--ink);font-weight:600;}
    .analyst-signature {font:italic 1rem Georgia,serif;color:var(--ink-strong);margin-top:10px!important;}
    .analyst-signature span {font-style:normal;font-family:"Source Sans","Source Sans Pro",sans-serif;font-size:.75rem;color:var(--muted);margin-left:12px;}
    .analyst-disclosure {font-size:.82rem;color:var(--muted);}
    .st-key-hide_notes {margin-top:2px;}
    .st-key-hide_notes button {min-height:0;padding:0;font-size:.8rem;color:var(--muted)!important;}
    .note-card {border-top:1px solid var(--accent);padding:14px 2px 7px;}
    .note-label {font-family:inherit;font-size:.7rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin-bottom:8px;font-variant-numeric:tabular-nums;}
    .note-title {font-size:1.1rem;font-weight:600;font-variant-numeric:tabular-nums;color:var(--ink-strong);margin-bottom:7px;}
    .note-body {font-size:.86rem;color:var(--muted);line-height:1.65;}
    .footer-note {border-top:1px dashed var(--line-strong);padding-top:15px;margin-top:25px;color:var(--muted);font-size:.82rem;}
    @keyframes lamp-glow {0%,100% {opacity:.45;}50% {opacity:1;}}
    @keyframes firefly-drift {0%,100% {opacity:0;transform:translate(0,0);}35% {opacity:.75;}65% {opacity:.45;transform:translate(10px,-24px);}}
    @keyframes steam-rise {0% {opacity:0;transform:translate(0,5px) scale(.8);}25% {opacity:.6;}100% {opacity:0;transform:translate(-10px,-40px) scale(1.3);}}
    @media(max-width:700px){.block-container {padding:3.6rem .8rem 1.5rem;}.page-head h1 {font-size:2.1rem!important;}
      /* Metric rows: two compact cards per line instead of one tall card each. */
      [data-testid="stHorizontalBlock"]:has(> [data-testid="stColumn"] [data-testid="stMetric"]) {flex-flow:row wrap!important;gap:.6rem!important;}
      [data-testid="stHorizontalBlock"]:has(> [data-testid="stColumn"] [data-testid="stMetric"]) > [data-testid="stColumn"] {flex:1 1 calc(50% - .3rem)!important;min-width:calc(50% - .3rem)!important;}
      [data-testid="stMetric"] {min-height:0;padding:11px 12px 9px;}
      [data-testid="stMetricValue"] {font-size:1.35rem;}
      /* Page tabs: one line that scrolls sideways, fading at the right edge. */
      .st-key-view [role="radiogroup"] {flex-wrap:nowrap!important;overflow-x:auto;scrollbar-width:none;mask-image:linear-gradient(90deg,#000 82%,transparent);}
      .st-key-view [role="radiogroup"] label {flex:0 0 auto;white-space:nowrap;}}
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


def page_header(page="Overview"):
    titles = {"Risk Detective": "Inspect a drawdown, test a hypothesis, and keep the evidence.",
              "AI studio": "Explore research questions with your chosen teaching character.",
              "Portfolio game": "Three company cards, fifteen minutes, and a written investment plan.",
              "Overview": "How your portfolio has performed over the selected period.",
              "Time Machine": "Replay two allocations through the same history, one day at a time.",
              "Risk & allocation": "Where your money sits, and where your risk actually comes from.",
              "Stress lab": "Historical losses, custom shocks, and resampled paths.",
              "Data & report": "The prices, settings, and results behind this analysis."}
    page = page if page in titles else "Overview"
    st.html(f'<header class="page-head"><h1>{escape(page)}</h1><p>{titles[page]}</p></header>')  # st.html: no heading anchor


def _analyst_lines(page, result, cm, compare_label, confidence, symbol, value):
    """Read the result, suggest a next step, and define one term. Fixed rules, no model."""
    m, dates = result.metrics, result.prices.index
    span = f"{dates[0]:%d %b %Y} to {dates[-1]:%d %b %Y}"
    latest = value * (1 + m["total_return"])
    if page == "Overview":
        gap = m["total_return"] - cm["total_return"]
        trough = drawdown_episode(result.portfolio)["trough"]
        dip = (f" Its worst stretch fell {abs(m['max_drawdown']):.1%}, bottoming on {trough:%d %b %Y}." if trough is not None
               else " It never fell below a previous high.")
        return (f"Your {symbol}{value:,.0f} {'grew' if latest >= value else 'fell'} to {symbol}{latest:,.0f} ({m['total_return']:+.1%}), "
                f"{abs(gap) * 100:.1f} points {'ahead of' if gap >= 0 else 'behind'} {compare_label}." + dip,
                f"Open Risk & allocation to see {'why it trailed' if gap < 0 else 'what drove'} that result.",
                ("Drawdown", "the fall from a previous high to a later low: the dip you would have had to sit through."))
    if page == "Risk & allocation":
        table = result.current_contributions
        share = table["Risk share"]
        term = ("Risk share", "the part of the portfolio's day-to-day swings that comes from one holding. It depends on size, volatility, and how holdings move together.")
        if not share.notna().any():
            return ("These prices barely moved, so risk shares can't be measured here.", "Try another dataset or date range.", term)
        ranked = share.dropna().sort_values(ascending=False)
        asset, weight = ranked.index[0], table.loc[ranked.index[0], "Weight"]
        read = f"{asset} carries {ranked.iloc[0]:.0%} of the portfolio's risk on {weight:.0%} of its money ({symbol}{latest * weight:,.0f})."
        if len(ranked) > 1:
            read += f" Next is {ranked.index[1]} at {ranked.iloc[1]:.0%}."
        step = (f"Lower {asset} below {weight:.0%} in the sidebar and watch its risk share fall." if ranked.iloc[0] > weight + .05
                else "Try a different mix in the sidebar to see how the risk shares move.")
        return (read, step, term)
    if page == "Stress lab":
        tail, loss = 1 - confidence, value * m["daily_var"]
        read = (f"On the worst {tail:.0%} of days from {span}, the portfolio lost at least {symbol}{loss:,.0f} on a {symbol}{value:,.0f} start."
                if loss > 0 else f"Even the worst {tail:.0%} of days from {span} were not losses for this mix.")
        return (read + f" The single worst day was {m['worst_day']:.2%}.",
                f"Below, test a sell-off on your latest {symbol}{latest:,.0f} of holdings, or run resampled paths.",
                ("Value at risk (VaR)", f"a loss level exceeded on only {tail:.0%} of days in the sample. It is not the most you could lose."))
    names = ", ".join(map(str, result.prices.columns))
    return (f"{len(dates):,} days of prices for {names}, {span}, with your settings and every result on these pages.",
            "Add research notes below, then download the research pack. Notes are cleared when you refresh.",
            ("Adjusted prices", "closing prices corrected for splits and dividends, so returns reflect what a holder earned."))


def analyst_note(page, result, cm, compare_label, confidence, symbol, value):
    if st.session_state.get("focus_mode", False):
        return
    read, step, (term, definition) = _analyst_lines(page, result, cm, compare_label, confidence, symbol, value)
    dates = result.prices.index
    with st.container(key="analyst_note"):
        st.markdown(f'''<aside class="analyst-note" aria-label="Analyst's note">
<div class="note-label">Analyst's note</div><p class="analyst-read">{escape(read)}</p>
<p class="analyst-next"><span>Next</span>{escape(step)}</p>
<p class="analyst-term"><b>{escape(term)}</b>: {escape(definition)}</p>
<p class="analyst-signature">— The analyst<span>{dates[0]:%d %b %Y} – {dates[-1]:%d %b %Y}</span></p>
<p class="analyst-disclosure">Written from your numbers by fixed rules. Not investment advice.</p></aside>''', unsafe_allow_html=True)
        st.button("Hide notes", key="hide_notes", type="tertiary", help="Bring them back by turning off Focus mode in the sidebar.",
                  on_click=lambda: st.session_state.update(focus_mode=True))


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


def plot(fig, percent=False, height=360, key=None):
    """height: 360 for full-width charts, 280 for charts that sit beside something else."""
    mode = current_mode()
    p, series = palette(mode), chart_colors(mode)
    _recolor(fig, series)
    fig.update_layout(template="plotly_dark" if mode == "dark" else "plotly_white", paper_bgcolor="rgba(0,0,0,0)",
                      plot_bgcolor="rgba(0,0,0,0)", font=dict(family='"Source Sans", "Source Sans Pro", sans-serif', color=p["muted"], size=12),
                      height=height, margin=dict(l=10, r=15, t=35 if fig.layout.yaxis.title.text else 12, b=15),
                      colorway=series, legend=dict(orientation="h", yanchor="top", y=-0.22 if fig.layout.xaxis.title.text else -0.12, x=0, title_text=""),  # clear the x title
                      hoverlabel=dict(bgcolor=p["surface"], font_color=p["ink-strong"], bordercolor=p["accent"]),
                      hovermode=fig.layout.hovermode or "x unified")
    fig.update_xaxes(showgrid=False, zeroline=False, linecolor=p["line"])
    fig.update_yaxes(gridcolor=_rgba(p["line-strong"], .35), zeroline=False)
    if percent:
        fig.update_yaxes(tickformat=".0%")
    # The y-axis title reads horizontally above the axis instead of rotated beside it.
    ytitle = fig.layout.yaxis.title.text
    if ytitle:
        fig.update_yaxes(title=None)
        fig.add_annotation(text=ytitle, xref="paper", yref="paper", x=0, y=1, xanchor="left", yanchor="bottom", yshift=6,
                           showarrow=False, font=dict(size=12, color=p["muted"]))
    # theme=None: Streamlit's chart theme would otherwise override this palette and the legend text color.
    st.plotly_chart(fig, width="stretch", key=key, theme=None,
                    config={"displayModeBar": False, "scrollZoom": False})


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


SYMBOLS = {"USD": "$", "EUR": "€", "GBP": "£", "INR": "₹", "Units": ""}


def money(value, symbol, decimals=0, signed=False):
    """−$1,312 / +$1,312: sign before the symbol, a true minus, plus only when signed."""
    if value is None or pd.isna(value):
        return "—"
    shown = round(float(value), decimals)  # sign follows what is displayed, so −0.4 reads "$0", not "−$0"
    sign = "−" if shown < 0 else "+" if signed and shown > 0 else ""
    return f"{sign}\u2060{symbol}{abs(shown):,.{decimals}f}" if sign else f"{symbol}{abs(shown):,.{decimals}f}"  # word joiner: no line break between sign and symbol


def updown(value):
    """Table text color: palette green for gains, rust for losses."""
    p = palette()
    return "" if pd.isna(value) or value == 0 else f"color:{p['rust'] if value < 0 else p['primary']}"


def table(data, where=st):
    """Small tables render as HTML so CSS can theme them in both modes; st.dataframe's canvas cannot be restyled."""
    where.table((data if isinstance(data, Styler) else data.style).hide(axis="index"))


def pct(value, decimals=1):
    if value is None or pd.isna(value):
        return "—"
    text = f"{value:.{decimals}%}"
    return text.lstrip("-") if float(text[:-1]) == 0 else text.replace("-", "−")  # true minus; no "−0.0%"


def ratio(value):
    return "—" if value is None or pd.isna(value) else f"{value:.2f}"
