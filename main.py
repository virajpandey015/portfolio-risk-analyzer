"""Run with: streamlit run main.py."""
from datetime import date, timedelta
import json

import numpy as np
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

from data import demo_prices, fetch_prices, load_csv, parse_tickers
from risk import analyze, bootstrap_paths, drawdown, summary

st.set_page_config(page_title="Portfolio Risk Analyzer", page_icon="◈", layout="wide")
st.markdown("""<style>
.block-container {max-width: 1400px; padding-top: 2.5rem;}
[data-testid="stMetric"] {background: #122033; border: 1px solid #26374c;
border-radius: 12px; padding: 18px;}
[data-testid="stMetricLabel"] {color: #a9b9ce;}
h1 {letter-spacing: -1.5px;}
</style>""", unsafe_allow_html=True)


def chart(fig):
    fig.update_layout(template="plotly_dark", paper_bgcolor="rgba(0,0,0,0)",
                      plot_bgcolor="rgba(0,0,0,0)", margin=dict(l=10, r=10, t=30, b=10),
                      colorway=["#63e6be", "#779dff", "#ffc078", "#e599f7"],
                      legend=dict(orientation="h", y=1.13))
    st.plotly_chart(fig, width="stretch")


@st.cache_data(ttl=3600, show_spinner=False)
def market_data(tickers, start, end):
    return fetch_prices(tickers, start, end)


st.caption("QUANT LAB  /  PORTFOLIO RESEARCH")
st.title("Understand the risk you hold.")
st.write("Explore historical losses, diversification, and possible future paths in one research workspace.")

with st.sidebar:
    st.header("Your portfolio")
    mode = st.radio("Price source", ["Demo data", "Upload CSV", "Market data"])
    prices = None
    provenance = ""
    if mode == "Demo data":
        prices = demo_prices()
        provenance = "Synthetic, fixed-seed demo • invented assets, not market history"
        st.caption("Four invented assets with different risk profiles. No internet needed.")
    elif mode == "Upload CSV":
        upload = st.file_uploader("Daily adjusted prices", type=["csv"])
        st.caption("Date first, then one price column per asset. Use adjusted closes in a common currency.")
        st.download_button("Download example CSV", demo_prices().to_csv().encode(),
                           "example_prices.csv", "text/csv")
        if upload:
            if upload.size > 5_000_000:
                st.error("Please upload a CSV smaller than 5 MB.")
            else:
                try:
                    prices = load_csv(upload)
                    provenance = "User-uploaded prices • adjustment and currency supplied by you"
                except ValueError as exc:
                    st.error(str(exc))
    else:
        with st.form("market_request"):
            ticker_text = st.text_input("Tickers", "SPY, QQQ, IEF, GLD")
            start = st.date_input("Start date", date.today() - timedelta(days=365 * 3))
            end = st.date_input("End date (exclusive)", date.today())
            submitted = st.form_submit_button("Load market prices", width="stretch")
        if submitted:
            try:
                tickers = parse_tickers(ticker_text)
                with st.spinner("Loading adjusted prices…"):
                    loaded = market_data(tuple(tickers), start, end)
                st.session_state["market_prices"] = loaded
                st.session_state["market_provenance"] = f"Yahoo Finance via yfinance • adjusted closes • {', '.join(tickers)}"
            except Exception as exc:
                st.session_state.pop("market_prices", None)
                st.error(f"Could not load market data: {exc}")
                st.caption("The provider may be unavailable or rate limited. Demo and CSV work offline.")
        prices = st.session_state.get("market_prices")
        provenance = st.session_state.get("market_provenance", "")

    if prices is not None:
        if len(prices.columns) > 12:
            st.error("Use at most 12 assets.")
            st.stop()
        st.subheader("Allocation")
        allocation = pd.DataFrame({"Asset": prices.columns,
                                   "Weight (%)": np.repeat(100 / len(prices.columns), len(prices.columns))})
        edited = st.data_editor(allocation, hide_index=True, disabled=["Asset"],
                                column_config={"Weight (%)": st.column_config.NumberColumn(
                                    min_value=0, max_value=100, format="%.2f")},
                                key=f"weights_{mode}_{tuple(prices.columns)}", width="stretch")
        weights = edited["Weight (%)"].to_numpy(dtype=float) / 100
        st.caption(f"Total allocation: {weights.sum():.2%}. Must equal 100%.")
        rebalance = st.selectbox("Rebalancing", ["Daily", "Buy and hold"])
        value = st.number_input("Starting portfolio value ($)", min_value=100., value=10000., step=100.)
        risk_free = st.number_input("Annual risk-free rate (%)", min_value=0., max_value=30., value=4., step=.25) / 100
        confidence = st.select_slider("Loss confidence", options=[.90, .95, .99], value=.95,
                                       format_func=lambda c: f"{c:.0%}")
    st.divider()
    st.caption("Educational research tool. Historical estimates and simulations are not investment advice or predictions.")

if prices is None:
    st.info("Choose demo data, upload a CSV, or load market prices to begin.")
    st.stop()

try:
    result = analyze(prices, weights, risk_free, confidence, rebalance)
except ValueError as exc:
    st.error(str(exc))
    st.stop()

m = result.metrics
st.caption(f"{provenance}  |  {result.prices.index[0]:%b %d, %Y} → {result.prices.index[-1]:%b %d, %Y}  |  {m['observations']:,} daily returns")
if result.dropped_dates:
    st.warning(f"Dropped {result.dropped_dates} dates with missing prices to align all assets. No forward filling.")
if m["observations"] < 252:
    st.warning("Less than one trading year: annualized figures and tail estimates may be especially unstable.")
if m["observations"] * (1 - confidence) < 10:
    st.warning("Fewer than 10 observations in the selected loss tail. Treat the loss estimates cautiously.")

cols = st.columns(4)
cols[0].metric("Annualized return", f"{m['annualized_return']:.1%}", help="Geometric growth, assuming 252 observations per year.")
cols[1].metric("Annualized volatility", f"{m['annualized_volatility']:.1%}")
cols[2].metric("Maximum drawdown", f"{m['max_drawdown']:.1%}")
cols[3].metric("Sharpe ratio", "N/A" if m["sharpe_ratio"] is None else f"{m['sharpe_ratio']:.2f}")

overview, diversification, scenarios, methodology = st.tabs([
    "Performance & losses", "Diversification", "Scenarios", "Methodology & export"])

with overview:
    st.subheader("How your portfolio would have moved")
    cumulative = pd.concat([result.portfolio, result.equal_weight], axis=1)
    wealth = pd.concat([pd.DataFrame([[value, value]], index=[result.prices.index[0]],
                                     columns=cumulative.columns), (1 + cumulative).cumprod() * value])
    chart(px.line(wealth, labels={"value": "Portfolio value ($)", "index": "Date", "variable": ""}))
    st.caption(f"Equal weight uses the same assets and {rebalance.lower()} policy. Both exclude fees, slippage, and taxes.")
    left, right = st.columns(2)
    with left:
        st.subheader("Losses from the previous peak")
        dd = drawdown(result.portfolio)
        fig = px.area(x=dd.index, y=dd * 100, labels={"x": "Date", "y": "Drawdown (%)"})
        chart(fig)
    with right:
        st.subheader("Daily return distribution")
        fig = px.histogram(x=result.portfolio * 100, nbins=60,
                           labels={"x": "Daily return (%)", "y": "Days"})
        fig.add_vline(x=-m["daily_var"] * 100, line_dash="dash", line_color="#ff8787",
                      annotation_text=f"{confidence:.0%} VaR")
        chart(fig)
    a, b, c = st.columns(3)
    a.metric(f"1-day VaR · {confidence:.0%}", f"${value * m['daily_var']:,.0f}")
    b.metric("1-day expected shortfall", f"${value * m['daily_expected_shortfall']:,.0f}")
    c.metric("Worst observed day", f"{m['worst_day']:.2%}")
    st.caption("VaR is a historical loss threshold; expected shortfall averages the worst tail. Dollar estimates use your starting value. Losses can exceed both. Negative values indicate a gain in that historical tail.")

with diversification:
    left, right = st.columns(2)
    with left:
        st.subheader("Where your capital sits")
        chart(px.pie(names=result.prices.columns, values=weights, hole=.65))
    with right:
        st.subheader("Where volatility comes from")
        contribution = result.contributions.reset_index(names="Asset")
        chart(px.bar(contribution, x="Asset", y="Risk share", labels={"Risk share": "Share of portfolio volatility"}))
    st.caption("Volatility contributions use your starting target weights. Under buy and hold, weights drift, so these describe target allocation risk, not realized path attribution. Negative contributions can reflect a hedge.")
    st.subheader("How assets move together")
    chart(px.imshow(result.asset_returns.corr(), zmin=-1, zmax=1,
                     color_continuous_scale="RdBu", text_auto=".2f", aspect="auto"))
    st.dataframe(result.contributions.style.format("{:.2%}"), width="stretch")
    comparison = pd.DataFrame({"Your portfolio": summary(result.portfolio, risk_free, confidence),
                               "Equal weight": summary(result.equal_weight, risk_free, confidence)})
    st.subheader("Allocation comparison")
    st.dataframe(comparison.loc[["annualized_return", "annualized_volatility", "max_drawdown", "sharpe_ratio"]]
                 .style.format("{:.3f}"), width="stretch")

with scenarios:
    st.subheader("Set your own one-day stress scenario")
    st.write("Change each asset’s hypothetical return to see the impact at your starting allocation.")
    shocks = st.data_editor(pd.DataFrame({"Asset": prices.columns, "Shock (%)": [-10.] * len(weights)}),
                           disabled=["Asset"], hide_index=True, key=f"shocks_{tuple(prices.columns)}",
                           column_config={"Shock (%)": st.column_config.NumberColumn(min_value=-100., max_value=500., step=1.)})
    shock_values = shocks["Shock (%)"].to_numpy(dtype=float)
    if not np.isfinite(shock_values).all():
        st.warning("Enter a finite shock for each asset.")
    else:
        stress_return = float(weights @ shock_values / 100)
        a, b = st.columns(2)
        a.metric("Hypothetical portfolio return", f"{stress_return:.2%}")
        b.metric("Hypothetical value change", f"${value * stress_return:,.0f}")
    st.divider()
    st.subheader("Resample the past into possible paths")
    horizon = st.select_slider("Trading days ahead", options=[21, 63, 126, 252, 504], value=252)
    bands = bootstrap_paths(result.portfolio, days=horizon) * value
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=bands.index, y=bands["95th percentile"], line=dict(width=0), name="95th percentile"))
    fig.add_trace(go.Scatter(x=bands.index, y=bands["5th percentile"], fill="tonexty",
                             fillcolor="rgba(99,230,190,0.16)", line=dict(width=0), name="5th percentile"))
    fig.add_trace(go.Scatter(x=bands.index, y=bands["Median"], line=dict(color="#63e6be"), name="Median"))
    fig.update_layout(xaxis_title="Trading days", yaxis_title="Simulated value ($)")
    chart(fig)
    st.caption("1,000 paths, seed 42. Each day independently samples an observed portfolio return. Bands are pointwise percentiles, not a guarantee for entire paths. This ignores volatility clustering, new market regimes, and parameter uncertainty. For buy and hold, resampled portfolio returns do not model future asset-weight drift.")

with methodology:
    st.subheader("Know what the numbers mean")
    st.markdown(r"""
    - **Returns:** simple daily returns, $r_t=P_t/P_{t-1}-1$, using dates shared by all assets.
    - **Daily rebalancing:** $r_{p,t}=\sum_i w_i r_{i,t}$. Buy and hold starts with the specified weights and lets them drift.
    - **Annualized return:** $(\prod_t(1+r_{p,t}))^{252/n}-1$. Volatility uses sample standard deviation times $\sqrt{252}$.
    - **Sharpe ratio:** mean daily return minus the daily equivalent of the annual risk-free rate, divided by daily sample volatility, times $\sqrt{252}$. Undefined for zero volatility.
    - **Drawdown:** decline from the highest wealth reached, including starting capital.
    - **Historical VaR:** empirical loss quantile at the chosen confidence (inverse empirical CDF). **Expected shortfall:** average of the worst $(1-c)n$ losses, with fractional boundary weighting.
    - **Risk contributions:** Euler decomposition of annualized volatility using the sample covariance matrix and starting weights. Contributions sum to portfolio volatility.
    - **Data:** daily adjusted closes are expected. CSV adjustment, currency, and trading-calendar quality are the uploader's responsibility. No missing prices are forward filled. Long gaps are rejected.
    - **Scope:** long-only, fully invested, common-currency portfolios. No leverage, shorting, transaction costs, taxes, currency conversion, or intraday risk.
    """)
    st.markdown("References: [NumPy quantiles](https://numpy.org/doc/stable/reference/generated/numpy.quantile.html) · [GARP risk measurement examples](https://www.garp.org/hubfs/Whitepapers/a1Z1W0000054xEpUAI.pdf)")
    st.subheader("Take your analysis with you")
    metadata = {"source": provenance, "start": str(result.prices.index[0].date()),
                "end": str(result.prices.index[-1].date()), "weights": dict(zip(prices.columns, weights)),
                "rebalance": rebalance, "risk_free_annual": risk_free, "confidence": confidence,
                "initial_value": value, "dropped_dates": result.dropped_dates,
                "metrics": m, "assumptions": "252 trading days; no fees, taxes or slippage; long-only"}
    st.download_button("Download analysis JSON", json.dumps(metadata, indent=2, allow_nan=False),
                       "portfolio_analysis.json", "application/json")
    export = pd.concat([cumulative, dd.rename("Drawdown")], axis=1).rename_axis("Date")
    st.download_button("Download daily results CSV", export.to_csv(), "daily_results.csv", "text/csv")
    st.download_button("Download aligned prices CSV", result.prices.to_csv(index_label="Date"),
                       "aligned_prices.csv", "text/csv")
    st.dataframe(result.prices.tail(10), width="stretch")
