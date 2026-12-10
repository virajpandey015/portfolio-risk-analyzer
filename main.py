"""Portfolio Lab — run with `streamlit run main.py`."""
from datetime import date, datetime, timedelta, timezone
from html import escape
import json
import numpy as np
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st
from data import demo_prices, load_csv, fetch_prices, parse_tickers, dataset_id
from risk import (analyze, asset_statistics, drawdown, drawdown_episode, normalize_weights,
                  portfolio_returns, rolling_volatility, simulate_assets, stress_test, summary, validate_prices)
from presentation import COLORS, theme, desk_header, guide_note, folio, plot, note, growth_chart, pct, ratio
from reporting import native, report_bundle, safe_csv
from landing import homepage
from holdings_import import render_import
from time_machine import render_time_machine
from risk_detective import render_detective
from research_workspace import restore_panel, save_panel
from ai_studio import render_studio, portfolio_context
from portfolio_game import render_game
from notebook_tools import source_shortcuts, date_shortcuts, day_extremes, research_notes

st.set_page_config(page_title="Portfolio Lab · Risk research", page_icon="◈", layout="wide",
                   initial_sidebar_state="expanded")
notebook_open = st.session_state.get("notebook_open", False)
theme(motion=(st.session_state.get("scene_motion", True) and not st.session_state.get("focus_mode", False))
      if notebook_open else not st.session_state.get("landing_paused", False))


if not notebook_open:
    homepage()


with st.container(key="workspace"):
    @st.cache_data(ttl=1800, max_entries=12, show_spinner=False)
    def market_data(tickers, start, end, ppy):
        return fetch_prices(tickers, start, end, ppy), datetime.now(timezone.utc).isoformat()



    def section(title, subtitle=None):
        st.subheader(title)
        if subtitle:
            st.caption(subtitle)


    def download(label, content, filename, mime):
        st.download_button(label, content, filename, mime, on_click="ignore", width="stretch")


    def date_label(value):
        return value.strftime("%b %d, %Y") if value is not None else "Not recovered"


    with st.sidebar:
        st.markdown('<div class="brand"><span class="brand-mark">⌁</span> Portfolio Lab</div>', unsafe_allow_html=True)
        st.markdown('<div class="brand-small">THE AFTER-HOURS NOTEBOOK</div>', unsafe_allow_html=True)
        st.button("← Window view", key="back_home", on_click=lambda: st.session_state.update(notebook_open=False), help="Return to the window without clearing your work.")
        st.toggle("Scene motion", value=True, key="scene_motion", help="Pause the illustrated scene and interface transitions. Your system’s reduced-motion setting is also respected.")
        st.toggle("Focus mode", value=False, key="focus_mode", help="Put away the artwork and guide notes. Keep all calculations and controls.")
        desk_mode = st.radio("Desk mode",["Research notebook","AI studio","Portfolio game"],key="desk_mode")
    for character_key in ("studio_character","game_character"):
        if character_key in st.session_state:
            st.session_state[character_key] = st.session_state[character_key]
    if desk_mode != "Research notebook":
        # Keep research controls when their widgets are temporarily off-screen.
        keep = {"source","calendar","allocation_units","currency_label","starting_capital","rebalance",
                "fee_bps","risk_free_percent","loss_confidence","comparison_asset","view","stress_basis",
                "studio_character","game_character"}
        prefixes = ("preset_","holding_","capital_","range_","fork_input_","timeline_b_","replay_cursor_",
                    "lens_window_","lens_budget_","lens_selected_","window_note_",
                    "transfer_from_","transfer_to_","transfer_amount_","transfer_note_","transfer_checkpoint_")
        for stored_key in list(st.session_state):
            if stored_key in keep or stored_key.startswith(prefixes):
                st.session_state[stored_key] = st.session_state[stored_key]
        if st.session_state.get("_active_replay"):
            st.session_state["replay_play_"+st.session_state["_active_replay"]] = False
        desk_header(desk_mode,focus=st.session_state.get("focus_mode",False))
        if desk_mode == "AI studio":
            render_studio(st.session_state.get("_assistant_context"))
        else:
            render_game()
        st.stop()
    with st.sidebar:
        st.divider()
        st.subheader("01  ·  Start with prices")
        mode = st.selectbox("Price source", ["Demo data", "Market data", "Upload CSV", "Import portfolio", "Saved workspace"], key="source")
        calendar = st.selectbox("Market calendar", ["Weekday markets · 252", "Every-day markets · 365"], key="calendar",
                                help="Use 252 for daily weekday securities. Use 365 for every-day markets. A label does not convert or fill prices.")
        ppy = 252 if calendar.endswith("252") else 365
        prices, source, fetched_at = None, "", None
        if mode == "Demo data":
            prices, source = demo_prices(), "Synthetic demo · invented assets"
            st.caption("Invented prices for learning. Select Market data for actual historical securities.")
        elif mode == "Upload CSV":
            upload = st.file_uploader("Adjusted daily prices CSV", type=["csv"], key="upload")
            st.caption("Date column in YYYY-MM-DD format, then 1–12 asset price columns in a common currency.")
            download("Get a valid example CSV", demo_prices().iloc[:253].to_csv(), "example_prices.csv", "text/csv")
            if upload:
                try:
                    prices = load_csv(upload.getvalue(), ppy)
                    source = "Uploaded CSV · " + upload.name
                    st.session_state["_retained_price_csv"] = {"data":upload.getvalue(),"name":upload.name}
                except ValueError as exc:
                    st.error(str(exc))
            elif st.session_state.get("_retained_price_csv"):
                retained = st.session_state["_retained_price_csv"]
                try:
                    prices = load_csv(retained["data"],ppy)
                    source = "Uploaded CSV · "+retained["name"]
                    st.caption("Using your last valid price CSV from this session. Upload a new file to replace it.")
                    st.button("Forget retained price CSV",key="forget_price_csv",on_click=lambda:st.session_state.pop("_retained_price_csv",None))
                except ValueError as exc:
                    st.error(str(exc))
        elif mode == "Saved workspace":
            restored_data = st.session_state.get("_restored_workspace")
            if restored_data and restored_data["settings"]["periods_per_year"] == ppy:
                prices, source = restored_data["prices"], restored_data["source"]
                st.caption("Using saved prices. Source labels are supplied by the file; prices are not refreshed from a provider.")
            elif restored_data:
                st.info("Restore the workspace again, or choose its original calendar.")
        elif mode == "Market data":
            with st.form("market_request"):
                tickers_text = st.text_input("Ticker symbols", "SPY, QQQ, IEF, GLD")
                start = st.date_input("History starts", date.today() - timedelta(days=365 * 3))
                end = st.date_input("History ends (exclusive)", date.today(), max_value=date.today())
                submitted = st.form_submit_button("Load historical prices", type="primary", width="stretch")
            if submitted:
                try:
                    tickers = parse_tickers(tickers_text)
                    with st.spinner("Fetching adjusted closing prices…"):
                        loaded, fetched = market_data(tuple(tickers), start, end, ppy)
                    st.session_state["market_dataset"] = {"prices": loaded, "source": "Yahoo adjusted closes · " + ", ".join(tickers),
                                                           "fetched": fetched, "calendar": ppy}
                    st.session_state.pop("market_error", None)
                except ValueError as exc:
                    st.session_state["market_error"] = str(exc)
                except Exception:
                    st.session_state["market_error"] = "The provider is unavailable. Try again later or upload a CSV."
            if st.session_state.get("market_error"):
                st.error(st.session_state["market_error"])
            loaded = st.session_state.get("market_dataset")
            if loaded and loaded["calendar"] == ppy:
                prices, source, fetched_at = loaded["prices"], loaded["source"], loaded["fetched"]
                st.caption("Showing the last successful download below. Edited request fields take effect only after Load.")
            elif loaded:
                st.info("Reload prices for the selected market calendar.")

    desk_header(st.session_state.get("view", "Overview"), focus=st.session_state.get("focus_mode", False))
    source_shortcuts()
    restore_panel(expanded=mode == "Saved workspace" and prices is None)
    restored = st.session_state.get("_restored_workspace") if mode == "Saved workspace" else None

    imported = render_import(market_data, ppy) if mode == "Import portfolio" else None
    if imported:
        prices, source, fetched_at = imported["prices"], imported["source"], imported["fetched"]

    if prices is None:
        st.info("Upload a holdings CSV above, review its mapping, and apply it to begin." if mode == "Import portfolio" else "Open a research workspace in Save & resume research above." if mode == "Saved workspace" else "Load historical prices or upload a daily-price CSV to begin. The demo is available at any time.")
        with st.container(border=True):
            section("Start with a question", "A research workflow, from data to evidence.")
            st.write("1. Load adjusted prices and enter your allocation.\n2. Compare performance, drawdowns, and risk concentration.\n3. Stress the latest holdings and download the observations behind the results.")
        st.stop()

    try:
        clean = validate_prices(prices, periods_per_year=ppy)
    except ValueError as exc:
        st.error(str(exc))
        st.stop()

    identity = dataset_id(prices)
    with st.sidebar:
        st.divider()
        st.subheader("02  ·  Your mix")
        mixes = {"Balanced example": [.4, .2, .3, .1], "Growth example": [.4, .4, .1, .1],
                 "Defensive example": [.2, .1, .5, .2]} if mode == "Demo data" else {}
        preset = st.selectbox("Starting mix", (["Imported mix"] if imported else ["Restored mix"] if restored else list(mixes)) + ["Equal weight"], key=f"preset_{identity}")
        initial = np.asarray(mixes.get(preset, np.repeat(1 / prices.shape[1], prices.shape[1])))
        if imported and preset == "Imported mix":
            initial = (imported["values"] / imported["values"].sum()).to_numpy()
            st.caption("Starting mix comes from your last applied import. You can adjust it below.")
        if restored and preset == "Restored mix":
            initial = np.asarray(restored["weights"])
            st.caption("Starting weights come from the opened workspace. You can edit them below.")
        units = st.radio("Enter allocation as", ["Percentages", "Position values"], horizontal=True, key="allocation_units")
        currency = st.selectbox("Display currency", ["USD", "EUR", "GBP", "INR", "Units"], key="currency_label")
        symbol = {"USD": "$", "EUR": "€", "GBP": "£", "INR": "₹", "Units": ""}[currency]
        st.caption("All prices must already use the same currency. This setting changes labels, not exchange rates.")
        entries = []
        with st.expander("Edit asset allocations", expanded=True):
            cols = st.columns(2)
            for i, asset in enumerate(prices.columns):
                imported_value = float(imported["values"].sum()) if imported and imported["basis"] != "Allocation weight" else 10000.
                scale = 100 if units == "Percentages" else imported_value
                with cols[i % 2]:
                    entries.append(st.number_input(str(asset), min_value=0., max_value=1e12,
                                                    value=float(initial[i] * scale), step=1. if scale == 100 else 100.,
                                                    key=f"holding_{identity}_{preset}_{units}_{i}_{imported['token'] if imported else 'manual'}", format="%.2f"))
        try:
            weights = normalize_weights(entries)
            st.caption(f"Entered total: {sum(entries):,.2f}{'%' if units == 'Percentages' else ' ' + currency}")
            if units == "Percentages" and not np.isclose(sum(entries), 100, atol=.005, rtol=0):
                st.info("Entries are scaled proportionally to 100%. Effective weights are shown in the analysis.")
            weights_error = None
        except ValueError as exc:
            weights_error = str(exc)
        if units == "Percentages":
            value = st.number_input("Starting portfolio value", min_value=1., max_value=1e12, value=float(imported["values"].sum()) if imported and imported["basis"] != "Allocation weight" else 10000., step=100., key=f"capital_{imported['token']}" if imported else "starting_capital")
        else:
            value = float(sum(entries))
            st.caption(f"Starting portfolio value: {symbol}{value:,.2f}")
        st.divider()
        st.subheader("03  ·  The small print")
        rebalance = st.selectbox("Rebalancing", ["Buy and hold", "Monthly", "Daily"], key="rebalance")
        fee_bps = st.number_input("Cost per dollar traded (basis points)", min_value=0., max_value=100., value=0., step=1., key="fee_bps",
                                  help="10 bps = 0.10% on each dollar bought or sold at rebalancing. Initial purchases are excluded.")
        with st.expander("Risk assumptions"):
            risk_free = st.number_input("Annual risk-free rate (%)", min_value=-5., max_value=30., value=4., step=.25, key="risk_free_percent") / 100
            confidence = st.select_slider("Historical loss confidence", options=[.90, .95, .99], value=.95,
                                           format_func=lambda x: f"{x:.0%}", key="loss_confidence")
        st.caption("No trades here. Just a place to check your thinking.")

    if weights_error:
        st.error(weights_error)
        st.stop()

    with st.expander("Analysis period & comparison", expanded=False):
        left, right = st.columns([2, 1])
        with left:
            date_shortcuts(clean.index, f"range_{identity}")
            chosen = st.date_input("Analysis date range", value=(clean.index[0].date(), clean.index[-1].date()),
                                   min_value=clean.index[0].date(), max_value=clean.index[-1].date(), key=f"range_{identity}")
        with right:
            compare_asset = st.selectbox("Compare against", [None] + list(clean.columns),
                                         format_func=lambda c: "Equal weight · same assets" if c is None else f"{c} · single asset", key="comparison_asset")
        st.caption("Equal weight uses the same assets, rebalancing, and cost assumptions. A single-asset comparison is buy and hold with no rebalancing costs.")
    if len(chosen) != 2:
        st.info("Choose both a start and an end date.")
        st.stop()
    try:
        sample = prices.loc[(pd.to_datetime(prices.index) >= pd.Timestamp(chosen[0])) &
                            (pd.to_datetime(prices.index) <= pd.Timestamp(chosen[1]))]
        result = analyze(sample, weights, risk_free, confidence, rebalance, fee_bps, ppy)
    except ValueError as exc:
        st.error(str(exc))
        st.stop()

    m = result.metrics
    current_weights = result.path.weights.iloc[-1].to_numpy()
    compare_label = "Equal weight" if compare_asset is None else f"{compare_asset} (buy and hold)"
    comparison = result.equal_weight if compare_asset is None else result.asset_returns[compare_asset].rename(compare_label)
    cm = summary(comparison, risk_free, confidence, ppy)
    assets = asset_statistics(result.asset_returns, ppy)
    context_id = f"{identity}_{chosen[0]}_{chosen[1]}_{ppy}"
    settings = {"source": source, "dataset_id": identity, "fetched_at_utc": fetched_at,
                "currency": currency, "initial_value": value, "rebalance": rebalance,
                "cost_bps_per_dollar_traded": fee_bps, "annual_risk_free": risk_free,
                "loss_confidence": confidence, "periods_per_year": ppy,
                "analysis_start": str(chosen[0]), "analysis_end": str(chosen[1]),
                "research_notes": st.session_state.get("_research_notes", "")}
    st.session_state["_assistant_context"] = portfolio_context(result,weights,settings)

    st.markdown(f'<div class="source-line"><span class="source-chip">{escape("SYNTHETIC DEMO" if mode == "Demo data" else "UPLOADED PRICES" if mode == "Upload CSV" else "IMPORTED HOLDINGS" if mode == "Import portfolio" else "SAVED WORKSPACE" if mode == "Saved workspace" else "MARKET HISTORY")}</span>'
                f'<span>{escape(source)} · {result.prices.index[0]:%d %b %Y} — {result.prices.index[-1]:%d %b %Y} · {len(result.portfolio):,} observations</span></div>', unsafe_allow_html=True)
    notices = []
    if mode == "Demo data":
        notices.append("Demo results use invented assets and prices, not actual investment performance.")
    if result.dropped_dates:
        notices.append(f"Trimmed {result.dropped_dates} incomplete dates at the edges to create shared history; interior missing prices are rejected.")
    if len(result.portfolio) < ppy:
        notices.append("Less than one year of observations: annualized figures may be unstable.")
    if len(result.portfolio) * (1 - confidence) < 10:
        notices.append("The loss tail contains fewer than 10 observations; tail estimates have limited support.")
    if (result.asset_returns.abs() > .5).any().any():
        notices.append("One or more asset moves exceed 50% in a day. Check splits, adjustments, or data errors before interpreting risk.")
    if fetched_at and (datetime.now(timezone.utc) - datetime.fromisoformat(fetched_at)).days > 0:
        notices.append("These prices were fetched more than a day ago. Reload market data for a fresh provider response.")
    for message in notices:
        st.caption("ⓘ " + message)

    page = st.radio("Workspace view", ["Overview", "Time Machine", "Risk Detective", "Risk & allocation", "Stress lab", "Data & report"],
                    horizontal=True, label_visibility="collapsed", key="view")
    if (page != "Time Machine" or not notebook_open) and st.session_state.get("_active_replay"):
        st.session_state["replay_play_"+st.session_state["_active_replay"]] = False
    visited = set(st.session_state.get("notebook_pages", []))
    if st.session_state.get("notebook_open", False):
        visited.add(page)
    st.session_state["notebook_pages"] = sorted(visited)
    folio(page, visited)
    if page not in ("Time Machine", "Risk Detective") and not st.session_state.get("focus_mode", False):
        guide_note(page, m, compare_label, result.current_contributions["Risk share"])

    if page == "Overview":
        replay_link, detective_link, save_link = st.columns(3)
        replay_link.button("Replay this mix", key="overview_replay", on_click=lambda: st.session_state.update(view="Time Machine"), width="stretch")
        detective_link.button("Open a Risk Detective case →", key="open_detective", on_click=lambda: st.session_state.update(view="Risk Detective"), help="Investigate drawdowns and test an allocation hypothesis on a later time period.", width="stretch")
        save_link.button("Save & export", key="overview_save", on_click=lambda: st.session_state.update(view="Data & report"), width="stretch")
        cols = st.columns(4)
        cols[0].metric("Ending value", f"{symbol}{value * (1 + m['total_return']):,.0f}",
                       f"{m['total_return']:+.1%} over sample", help="Starting value compounded through the selected daily portfolio returns, after selected rebalancing costs.")
        cols[1].metric("Annualized growth", pct(m["annualized_return"]), help=f"Geometric growth scaled using {ppy} daily observations per year. Not a prediction.")
        cols[2].metric("Annualized volatility", pct(m["annualized_volatility"]), help="Sample daily standard deviation scaled by the square root of observations per year.")
        cols[3].metric("Deepest drawdown", pct(m["max_drawdown"]), help="Largest decline from a previous peak, including initial capital.")
        with st.container(border=True):
            section("What happened to your starting pot?", f"{currency} · {rebalance.lower()} · {fee_bps:g} bps per dollar traded")
            fig, wealth = growth_chart(result, comparison, value, compare_label)
            plot(fig, height=370)
        left, middle, right = st.columns(3)
        with left:
            delta = m["total_return"] - cm["total_return"]
            note(f"{delta * 100:+.1f} percentage points", f"Total return versus {compare_label} on identical observation dates.", "RETURN COMPARISON")
        with middle:
            share = result.current_contributions["Risk share"]
            if share.notna().any():
                name = share.idxmax()
                note(name, f"{share[name]:.0%} of modeled volatility at latest weights, versus {result.current_contributions.loc[name, 'Weight']:.0%} of capital.", "CURRENT RISK DRIVER")
            else:
                note("No measurable volatility", "Risk shares and risk-adjusted ratios are undefined for an effectively flat portfolio.", "CURRENT RISK DRIVER")
        with right:
            ep = drawdown_episode(result.portfolio)
            if ep["trough"] is None:
                note("No drawdown in this sample", "A smooth historical path does not guarantee low future risk.", "DRAWDOWN RECOVERY")
            else:
                recovery = "Still below that peak at the end of the sample." if ep["recovery"] is None else f"Recovered on {date_label(ep['recovery'])}."
                note(f"Trough · {date_label(ep['trough'])}", recovery, "DRAWDOWN RECOVERY")
        st.write("")
        with st.expander("What should I look at next?"):
            st.write("Use **Risk & allocation** to distinguish capital concentration from risk concentration. Use **Stress lab** to shock the latest holdings, then inspect assumptions in **Data & report**. These are historical research tools, not buy/sell signals.")
        st.subheader("Compare another allocation")
        pin_id = f"pinned_{context_id}"
        if st.button("Pin this allocation for comparison", key="pin", help="Kept only for this browser session and this dataset/date range."):
            st.session_state[pin_id] = {"weights": weights.tolist(), "policy": rebalance, "fee": fee_bps}
        pinned = st.session_state.get(pin_id)
        if pinned:
            baseline = portfolio_returns(result.asset_returns, pinned["weights"], pinned["policy"], pinned["fee"])
            baseline_m = summary(baseline, risk_free, confidence, ppy)
            st.caption(f"Pinned mix · {pinned['policy']} · {pinned['fee']:g} bps. Change holdings in the sidebar to compare on these dates.")
            frame = pd.DataFrame({"Current": [m["total_return"], m["annualized_volatility"], m["max_drawdown"]],
                                  "Pinned": [baseline_m["total_return"], baseline_m["annualized_volatility"], baseline_m["max_drawdown"]]},
                                 index=["Total return", "Annualized volatility", "Maximum drawdown"])
            st.dataframe(frame.style.format("{:.1%}"), width="stretch")
            st.button("Clear pinned comparison", key="clear_pin", on_click=lambda: st.session_state.pop(pin_id, None))
        else:
            st.caption("Pin a baseline, adjust holdings, and compare the effects without losing the original mix. Refreshing the page clears the pin.")

        with st.expander("The five roughest and strongest days"):
            st.caption("Daily moves of the reconstructed mix. Dollar changes use the starting value for a consistent comparison, not actual day-by-day account balances.")
            worst, best = day_extremes(result.portfolio, value)
            a, b = st.columns(2)
            a.markdown("**Roughest days**")
            a.dataframe(worst.style.format({"Daily return": "{:.2%}", "Change on starting value": "{:,.2f}"}), width="stretch")
            b.markdown("**Strongest days**")
            b.dataframe(best.style.format({"Daily return": "{:.2%}", "Change on starting value": "{:,.2f}"}), width="stretch")

    elif page == "Time Machine":
        render_time_machine(result, weights, value, settings, context_id)

    elif page == "Risk Detective":
        render_detective(result, weights, value, settings, context_id)

    elif page == "Risk & allocation":
        left, right = st.columns([1, 1.25])
        with left, st.container(border=True):
            section("Your money and your risk", "Latest weights estimated at the end of your historical sample.")
            table = result.current_contributions.copy()
            compare_weights = table[["Weight", "Risk share"]].rename(columns={"Weight": "Capital share"})
            plot(px.bar(compare_weights, barmode="group", labels={"value": "Share", "index": "Asset", "variable": ""}), percent=True, height=330)
            st.caption("Risk shares use the sample covariance at latest weights. A hedge can contribute negative risk; zero-volatility risk shares are undefined.")
        with right, st.container(border=True):
            section("Who moves together?", "Correlation of aligned daily asset returns. Undefined cells are blank.")
            correlation = result.asset_returns.corr()
            if correlation.notna().any().any():
                fig = px.imshow(correlation, zmin=-1, zmax=1, color_continuous_scale=["#B76E50", "#F7F0DF", "#3E7057"], text_auto=".2f", aspect="auto")
                fig.update_layout(hovermode="closest")
                plot(fig, height=330)
            else:
                st.info("Correlation is undefined because every asset is constant in this sample.")
        section("Allocation, with the numbers attached")
        holdings = pd.DataFrame({"Starting weight": weights, "Latest weight": current_weights,
                                 "Risk share": table["Risk share"], "Latest value": value * (1 + m["total_return"]) * current_weights}, index=result.prices.columns)
        st.dataframe(holdings.style.format({"Starting weight": "{:.1%}", "Latest weight": "{:.1%}", "Risk share": "{:.1%}", "Latest value": f"{symbol}{{:,.2f}}"}, na_rep="Undefined"), width="stretch")
        section("How risk changed", "Trailing estimates use only data up to each plotted date.")
        window = st.selectbox("Rolling window (observations)", [x for x in [21, 63, 126, 252] if x <= len(result.portfolio)])
        rolling = pd.concat([rolling_volatility(result.portfolio, window, ppy).rename("Your portfolio"),
                             rolling_volatility(comparison, window, ppy).rename(compare_label)], axis=1).dropna()
        plot(px.line(rolling, labels={"value": "Annualized volatility", "index": "Date", "variable": ""}), percent=True)
        left, right = st.columns(2)
        with left:
            section("Drawdown history")
            dd = drawdown(result.portfolio)
            plot(px.area(x=dd.index, y=dd, labels={"x": "Date", "y": "Decline from peak"}), percent=True, height=280)
        with right:
            section("Risk-adjusted comparisons")
            display = pd.DataFrame({"Your portfolio": [pct(m["total_return"]), pct(m["annualized_volatility"]), pct(m["max_drawdown"]), ratio(m["sharpe_ratio"]), ratio(m["sortino_ratio"])],
                                    compare_label: [pct(cm["total_return"]), pct(cm["annualized_volatility"]), pct(cm["max_drawdown"]), ratio(cm["sharpe_ratio"]), ratio(cm["sortino_ratio"])]},
                                   index=["Total return", "Annualized volatility", "Drawdown", "Sharpe ratio", "Sortino ratio"])
            st.dataframe(display, width="stretch")
            st.caption(f"Risk-free assumption: {risk_free:.2%} annually. Undefined ratios are shown as —. Sortino uses downside deviation over all observations.")
        with st.expander("Standalone asset performance"):
            st.dataframe(assets.style.format("{:.1%}"), width="stretch")
            scatter = px.scatter(assets.reset_index(), x="Annualized volatility", y="Annualized return", text="Asset")
            scatter.update_traces(marker=dict(size=12), textposition="top center")
            scatter.update_xaxes(tickformat=".0%")
            plot(scatter, percent=True)

    elif page == "Stress lab":
        section("First, the days that actually happened.", "These loss estimates come from the selected history. The what-ifs come next.")
        cols = st.columns(3)
        cols[0].metric(f"Historical 1-day VaR · {confidence:.0%}", f"{symbol}{value * m['daily_var']:,.0f}")
        cols[1].metric("Historical expected shortfall", f"{symbol}{value * m['daily_expected_shortfall']:,.0f}")
        cols[2].metric("Worst observed portfolio day", pct(m["worst_day"], 2))
        st.caption("Dollar estimates above use STARTING value and the historical portfolio return series. VaR is a loss threshold, not a maximum loss. Negative loss estimates mean a gain in that sample tail.")
        with st.expander("Observed daily return distribution"):
            fig = px.histogram(x=result.portfolio, nbins=50, labels={"x": "Daily portfolio return", "y": "Observations"})
            fig.add_vline(x=-m["daily_var"], line_dash="dash", line_color=COLORS[2])
            fig.update_xaxes(tickformat=".0%")
            plot(fig, height=280)
        st.divider()
        section("Now, make up a bad day.", "Pick a shock below, then change the individual moves if you want.")
        basis = st.radio("Scenario allocation", ["Latest holdings", "Starting mix"], horizontal=True, key="stress_basis")
        sw = current_weights if basis == "Latest holdings" else weights
        base_value = value * (1 + m["total_return"]) if basis == "Latest holdings" else value
        shock_preset = st.selectbox("Shock preset", ["Broad sell-off · −10%", "Severe sell-off · −25%", "Flat market · 0%"])
        base_shock = -.25 if "25" in shock_preset else 0 if "0%" in shock_preset and "10%" not in shock_preset else -.10
        shock_frame = pd.DataFrame({"Asset": prices.columns, "Weight (%)": sw * 100, "Shock (%)": [base_shock * 100] * len(weights)})
        shocks = st.data_editor(shock_frame, hide_index=True, disabled=["Asset", "Weight (%)"], width="stretch",
                               key=f"shocks_{identity}_{basis}_{shock_preset}",
                               column_config={"Weight (%)": st.column_config.NumberColumn(format="%.1f"),
                                              "Shock (%)": st.column_config.NumberColumn(min_value=-100., max_value=500., step=1.)})
        try:
            shock_values = shocks["Shock (%)"].to_numpy(dtype=float) / 100
            stressed = stress_test(sw, shock_values)
            a, b, c = st.columns(3)
            a.metric("Hypothetical return", pct(stressed, 2))
            b.metric("Hypothetical value change", f"{symbol}{base_value * stressed:+,.0f}")
            c.metric("Value after shock", f"{symbol}{base_value * (1 + stressed):,.0f}")
            impact = pd.DataFrame({"Asset": prices.columns, "Contribution": sw * shock_values})
            plot(px.bar(impact, x="Asset", y="Contribution"), percent=True, height=250)
            st.session_state[f"stress_{context_id}"] = {"table": pd.DataFrame({"Weight": sw, "Shock": shock_values, "Return contribution": sw * shock_values}, index=prices.columns),
                                                        "basis": basis, "base_value": base_value, "return": stressed}
        except (ValueError, TypeError) as exc:
            st.error(str(exc))
            st.session_state.pop(f"stress_{context_id}", None)
        st.caption(f"Stress basis: {basis.lower()} · {symbol}{base_value:,.0f}. No rebalancing or trading fees are applied during the one-day shock.")
        st.divider()
        section("Shuffle the past. See what changes.", "A resampling experiment—not a forecast. Keep the assumptions in view.")
        with st.form("simulation_form"):
            a, b, c = st.columns(3)
            with a:
                horizon = st.selectbox("Simulation horizon (observations)", [21, 63, 126, 252, 504], index=3)
                sim_basis = st.selectbox("Simulation starts from", ["Latest holdings", "Starting mix"])
            with b:
                block = st.selectbox("Block length (observations)", [1, 5, 21], index=1)
                paths = st.selectbox("Number of paths", [500, 1000, 2000], index=1)
            with c:
                seed = st.number_input("Random seed", min_value=0, max_value=1000000, value=42, step=1)
                st.caption("Same seed and settings reproduce the same experiment. Edited form settings apply when you press Run.")
            run_sim = st.form_submit_button("Run simulation", type="primary")
        sim_key = f"simulation_{context_id}"
        sim_inputs = native({"weights": sw.tolist(), "horizon": horizon, "block": block, "paths": paths, "seed": seed,
                             "basis": sim_basis, "policy": rebalance, "fee": fee_bps, "ppy": ppy})
        # Include the actual simulation starting weights, independent of stress selection.
        sim_w = current_weights if sim_basis == "Latest holdings" else weights
        sim_value = value * (1 + m["total_return"]) if sim_basis == "Latest holdings" else value
        sim_inputs["weights"] = sim_w.tolist()
        sim_inputs["initial_value"] = sim_value
        sim_inputs["target_weights"] = weights.tolist()
        if run_sim:
            try:
                with st.spinner("Resampling joint asset paths…"):
                    sim = simulate_assets(result.asset_returns, sim_w, days=horizon, simulations=paths, block_size=block,
                                          rebalance=rebalance, seed=int(seed), fee_bps=fee_bps, periods_per_year=ppy, target_weights=weights)
                st.session_state[sim_key] = {"result": sim, "settings": sim_inputs}
            except ValueError as exc:
                st.error(str(exc))
        saved = st.session_state.get(sim_key)
        if saved and saved["settings"] == sim_inputs:
            sim = saved["result"]
            bands = sim.bands * sim_value
            fig = go.Figure()
            fig.add_trace(go.Scatter(x=bands.index, y=bands["95th percentile"], line=dict(width=0), name="95th percentile"))
            fig.add_trace(go.Scatter(x=bands.index, y=bands["5th percentile"], line=dict(width=0), fill="tonexty", fillcolor="rgba(61,105,79,.16)", name="5th percentile"))
            fig.add_trace(go.Scatter(x=bands.index, y=bands["Median"], line=dict(color=COLORS[0], width=2.5), name="Median"))
            fig.update_layout(xaxis_title="Observations ahead", yaxis_title=f"Portfolio value ({currency})")
            plot(fig, height=380)
            a, b, c = st.columns(3)
            a.metric("Paths ending below their start", pct(sim.loss_probability))
            b.metric("5th-percentile ending value", f"{symbol}{bands['5th percentile'].iloc[-1]:,.0f}")
            c.metric("Median maximum drawdown", pct(sim.drawdown_quantiles[1]))
            download("Download these simulation bands", safe_csv(bands), "simulation_bands.csv", "text/csv")
            st.caption(f"{paths:,} paths · seed {seed} · {block}-observation circular blocks · {sim_basis.lower()}. The shaded band is a pointwise 5th–95th percentile range, not a bound on entire paths. Daily or Monthly rebalancing restores the starting target mix. Blocks preserve observed joint moves and short sequences, may wrap from history’s end to its start, and do not create new market regimes. Monthly simulated rebalancing uses fixed {'21' if ppy == 252 else '30'}-observation intervals, approximating calendar months.")
        elif saved:
            st.info("Settings changed. Run the simulation again to see matching results; the older run is hidden.")
        else:
            st.info("Set the assumptions, then press Run simulation. It runs only when requested.")

    else:
        section("The workings belong with the result.", "Download the prices, settings, and outputs together. Come back to them later.")
        a, b, c = st.columns(3)
        a.metric("Aligned price rows", f"{len(result.prices):,}")
        b.metric("Assets", str(result.prices.shape[1]))
        c.metric("Observations per year", str(ppy))
        source_table = pd.DataFrame({"Value": [source, fetched_at or "Not fetched from a provider", currency, rebalance,
                                               f"{fee_bps:g} bps per dollar bought or sold", f"{risk_free:.2%}", f"{confidence:.0%}", str(result.dropped_dates)]},
                                    index=["Source", "Fetched at (UTC)", "Currency label", "Rebalancing", "Rebalancing costs", "Annual risk-free rate", "Historical confidence", "Incomplete edge rows trimmed"])
        st.dataframe(source_table, width="stretch")
        st.caption("Daily frequency checks are a guard against obvious weekly/monthly data, not a certified exchange calendar. Missing dates that are absent entirely from a CSV cannot always be distinguished from market holidays. You are responsible for adjustments and common-currency input prices.")
        research_notes()
        save_panel(clean, result, weights, settings, compare_asset)
        section("Download your research pack")
        extra, sim_metadata = {}, None
        saved = st.session_state.get(f"simulation_{context_id}")
        if saved:
            spec = saved["settings"]
            expected_w = current_weights if spec["basis"] == "Latest holdings" else weights
            expected_value = value * (1 + m["total_return"]) if spec["basis"] == "Latest holdings" else value
            if spec["weights"] == expected_w.tolist() and spec["policy"] == rebalance and spec["fee"] == fee_bps and spec["initial_value"] == expected_value and spec.get("target_weights") == weights.tolist():
                extra["simulation_bands.csv"] = saved["result"].bands * expected_value
                sim_metadata = spec
        saved_stress = st.session_state.get(f"stress_{context_id}")
        if saved_stress:
            expected = current_weights if saved_stress["basis"] == "Latest holdings" else weights
            expected_value = value * (1 + m["total_return"]) if saved_stress["basis"] == "Latest holdings" else value
            if np.array_equal(saved_stress["table"]["Weight"].to_numpy(), expected) and saved_stress["base_value"] == expected_value:
                extra["stress_scenario.csv"] = saved_stress["table"]
        settings["replay_discoveries"] = [item for item in st.session_state.get("_replay_discoveries", [])
                                            if item["settings"]["dataset_id"] == identity]
        settings["detective_cases"] = [item for item in st.session_state.get("_detective_cases", [])
                                      if item["settings"]["dataset_id"] == identity]
        archive, report_json, report_html = report_bundle(result, settings, weights, comparison, compare_label, extra, sim_metadata)
        download("Download complete research pack (.zip)", archive, "portfolio_research.zip", "application/zip")
        st.caption("Includes an offline HTML report, strict JSON settings, aligned prices, daily results, allocations, asset statistics, and valid saved scenario outputs. Uploaded price data is included: review before sharing.")
        a, b, c = st.columns(3)
        with a:
            download("Analysis JSON", report_json, "analysis.json", "application/json")
        with b:
            download("Aligned prices CSV", safe_csv(result.prices), "adjusted_prices.csv", "text/csv")
        with c:
            download("Offline HTML report", report_html, "report.html", "text/html")
        with st.expander("Inspect aligned prices"):
            st.dataframe(result.prices, width="stretch")
        with st.expander("Calculation guide & limitations"):
            st.markdown(r"""
            **Returns and timing.** Simple adjusted-price returns are $P_t/P_{t-1}-1$. Starting capital precedes the first return. No deposits, withdrawals, taxes, FX conversion, or initial construction costs are modeled.

            **Rebalancing.** Buy and hold lets weights drift. Daily rebalancing restores targets before each return after the first. Monthly rebalancing occurs before the first available observation in a new calendar month. A self-financing fee is charged on actual dollars bought and sold; the remaining wealth is allocated to targets. This uses prior-observation holdings, with no future information.

            **Annualization.** Geometric growth is $\exp(\sum\log(1+r)\times A/n)-1$. Volatility is sample daily standard deviation times $\sqrt{A}$, where $A$ is the selected 252 or 365 observations per year. Short histories are sensitive to this scaling.

            **Risk-adjusted ratios.** Sharpe uses arithmetic daily excess returns over $(1+r_f)^{1/A}-1$. Sortino replaces daily sample volatility with the root-mean-square of negative daily excess returns over ALL observations. Undefined ratios are shown as —.

            **Loss measures.** Drawdown includes initial capital. VaR is the inverse empirical CDF of signed daily losses. Expected shortfall averages the worst $(1-c)n$ losses using fractional boundary weighting. A negative loss is a gain. These estimates can be exceeded.

            **Risk contributions.** Euler volatility contributions use the historical sample covariance at the latest allocation. They describe modeled current exposure, not realized performance attribution. Negative risk contributions can reflect a hedge. Constant assets have undefined correlations.

            **Simulations.** Circular blocks of joint daily asset returns preserve observed co-movement and within-block sequences. Paths start from the specified allocation and value, rebalance back to the original target mix under Daily or Monthly policies, apply the selected costs, and do not model unseen regimes. The fraction of paths losing money is not a prediction of real-world probability. Monthly simulated rebalancing approximates months with 21 observations (252 calendar) or 30 (365 calendar).

            **Data limitations.** Shared history may be shorter than requested history. Interior missing values are rejected; incomplete edges are trimmed. Automated checks cannot certify exchange-calendar completeness, adjustment correctness, licensing rights, or absence of survivorship bias.
            """)
            st.markdown("References: [pandas return calculation](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.pct_change.html) · [circular block bootstrap](https://arch.readthedocs.io/en/latest/bootstrap/generated/arch.bootstrap.CircularBlockBootstrap.html) · [GARP risk examples](https://www.garp.org/hubfs/Whitepapers/a1Z1W0000054xEpUAI.pdf)")

    st.markdown('<div class="footer-note">Portfolio Lab · A notebook for checking a portfolio, not a crystal ball. Historical results and simulated paths are not investment recommendations. Page marks and comparisons last for this browser session.</div>', unsafe_allow_html=True)
