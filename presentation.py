"""Visual language and chart primitives for the research workspace."""
from html import escape
import pandas as pd
import plotly.graph_objects as go
import streamlit as st

COLORS = ["#7C6CF2", "#45D6B0", "#F4B66A", "#66A9F5", "#ED84B6", "#A9BC92"]


def theme():
    st.markdown('''<style>
    .block-container {max-width:1500px; padding-top:4rem; padding-bottom:3rem;}
    h1 {font-size:2.2rem!important; letter-spacing:-1.2px; line-height:1.12!important;}
    hr {margin:.45rem 0!important;}
    [data-testid="stVerticalBlock"] {gap:.65rem;}
    [data-testid="stRadio"] [role="radiogroup"] {gap:.45rem;}
    [data-testid="stRadio"] [role="radiogroup"] label {padding:6px 10px;border:1px solid #30374C;border-radius:9px;}
    [data-testid="stRadio"] [role="radiogroup"] label:has(input:checked) {border-color:#8272EB;background:#292342;}
    h2 {font-size:1.45rem!important;letter-spacing:-.35px;}
    h3 {font-size:1.1rem!important;}
    [data-testid="stSidebar"] {border-right:1px solid #283044;}
    [data-testid="stSidebar"] hr {margin:.45rem 0!important;}
    [data-testid="stVerticalBlock"] {gap:.65rem;}
    [data-testid="stRadio"] [role="radiogroup"] {gap:.45rem;}
    [data-testid="stRadio"] [role="radiogroup"] label {padding:6px 10px;border:1px solid #30374C;border-radius:9px;}
    [data-testid="stRadio"] [role="radiogroup"] label:has(input:checked) {border-color:#8272EB;background:#292342;}
    h2 {font-size:1.05rem!important;}
    [data-testid="stMetric"] {border:1px solid #2B3348; background:#171D2D;
       border-radius:14px; padding:18px 18px 14px; min-height:118px;}
    [data-testid="stMetricLabel"] {color:#B7C0D2; font-size:.82rem;}
    [data-testid="stMetricValue"] {font-size:1.9rem;letter-spacing:-.6px;}
    div[data-testid="stHorizontalBlock"] {gap:1.1rem;}
    [data-testid="stCaptionContainer"] {color:#A5B0C6;}
    .eyebrow {font-size:.72rem;letter-spacing:2.2px;color:#ACA1FC;font-weight:700;margin-bottom:10px;}
    .brand {display:flex;align-items:center;gap:10px;font-size:1.35rem;font-weight:700;letter-spacing:-.6px;}
    .brand-mark {background:#7C6CF2;color:white;border-radius:10px;padding:3px 11px;font-size:1.3rem;}
    .subtle {color:#AEB9CD;font-size:.91rem;line-height:1.6;}
    .source-line {display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:5px 0 8px;color:#AEB9CD;font-size:.8rem;}
    .source-chip {padding:5px 10px;border-radius:20px;background:#25223F;color:#C9C0FF;border:1px solid #49416E;}
    .note-card {height:100%;border-left:3px solid #7C6CF2;padding:0 0 0 15px;}
    .note-label {color:#AFBAD0;font-size:.74rem;text-transform:uppercase;letter-spacing:1px;margin-bottom:7px;}
    .note-title {font-weight:650;color:#F1F3FC;font-size:1.02rem;margin-bottom:6px;}
    .note-body {font-size:.88rem;color:#B5BED0;line-height:1.6;}
    .footer-note {border-top:1px solid #293145;padding-top:15px;margin-top:25px;color:#99A7BE;font-size:.77rem;}
    @media(max-width:700px){h1 {font-size:1.9rem!important;} .block-container {padding:4rem .9rem 1.3rem;}
      [data-testid="stMetricValue"] {font-size:1.55rem;} .source-line{line-height:1.8;}}
    </style>''', unsafe_allow_html=True)


def note(title, body, label="RESEARCH NOTE"):
    st.markdown(f'<div class="note-card"><div class="note-label">{escape(label)}</div><div class="note-title">{escape(str(title))}</div><div class="note-body">{escape(str(body))}</div></div>', unsafe_allow_html=True)


def plot(fig, percent=False, height=350, key=None):
    fig.update_layout(template="plotly_dark", paper_bgcolor="rgba(0,0,0,0)",
                      plot_bgcolor="rgba(0,0,0,0)", font=dict(family="Arial", color="#BCC6DA", size=12),
                      height=height, margin=dict(l=10, r=15, t=35, b=15),
                      colorway=COLORS, legend=dict(orientation="h", y=1.14, x=0),
                      hovermode=fig.layout.hovermode or "x unified")
    fig.update_xaxes(showgrid=False, zeroline=False)
    fig.update_yaxes(gridcolor="#293044", zeroline=False)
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
