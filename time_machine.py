"""Historical two-timeline replay, with reconciled daily dollar attribution."""
from hashlib import sha256
from html import escape
import json
import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st
from risk import portfolio_path, normalize_weights
from presentation import plot, chart_colors
from reporting import safe_csv


def replay_frame(asset_returns, weights, policy, fee, value, start_date):
    if not np.isfinite(value) or value <= 0:
        raise ValueError("Starting value must be positive and finite.")
    path = portfolio_path(asset_returns, weights, policy, fee)
    end_holdings = path.weights.mul(path.wealth, axis=0)
    before_move = end_holdings.div(1 + asset_returns)
    impacts = before_move * asset_returns * value
    previous = path.wealth.shift(1, fill_value=1)
    cost_label = "Trading costs"
    while cost_label in impacts.columns:
        cost_label += " · model"
    impacts[cost_label] = -path.costs * previous * value
    wealth = pd.concat([pd.Series([value], index=[pd.Timestamp(start_date)]), path.wealth * value])
    frame = pd.DataFrame({"Value": wealth})
    frame["Drawdown"] = frame.Value / frame.Value.cummax().clip(lower=value) - 1
    frame["Daily return"] = pd.concat([pd.Series([0.], index=[pd.Timestamp(start_date)]), path.returns])
    impacts = impacts.reindex(frame.index, fill_value=0)
    # This identity includes both sides of rebalance fees, rather than attributing fees to assets.
    expected = frame.Value.diff().fillna(0)
    if not np.allclose(impacts.sum(axis=1), expected, atol=max(value * 1e-9, 1e-8), rtol=1e-8):
        raise ValueError("Daily attribution could not be reconciled.")
    return frame, impacts


def landmarks(frame):
    positions = {"Start": 0, "Roughest day": 1+int(np.argmin(frame["Daily return"].iloc[1:].to_numpy())),
                 "Deepest dip": int(np.argmin(frame.Drawdown.to_numpy())), "End": len(frame)-1}
    trough = positions["Deepest dip"]
    if frame.Drawdown.iloc[trough] < 0:
        peak = frame.Value.iloc[:trough+1].max()
        recovered = np.flatnonzero(frame.Value.iloc[trough+1:].to_numpy() >= peak*(1-1e-12))
        if len(recovered):
            positions["Recovery"] = trough+1+int(recovered[0])
    return positions


def discovery_record(a, b, impacts, cursor, weights_a, weights_b, settings, annotation, impacts_b=None):
    date = a.index[cursor]
    return {"date": str(date.date()), "annotation": annotation, "settings": settings,
            "timeline_a": {"value": float(a.Value.iloc[cursor]), "drawdown": float(a.Drawdown.iloc[cursor]),
                           "weights": dict(weights_a)},
            "timeline_b": {"value": float(b.Value.iloc[cursor]), "drawdown": float(b.Drawdown.iloc[cursor]),
                           "weights": dict(weights_b)},
            "a_daily_impacts": impacts.iloc[cursor].to_dict(),
            "b_daily_impacts": impacts_b.iloc[cursor].to_dict() if impacts_b is not None else {},
            "difference_b_minus_a": float(b.Value.iloc[cursor]-a.Value.iloc[cursor]),
            "interpretation": "Historical reconstruction, not actual account returns or a forecast."}


def render_time_machine(result, weights, value, settings, context_id):
    st.subheader("Portfolio Time Machine")
    st.write("Fork the story. Two starting mixes, the same market history. Pause anywhere to inspect what moved your money.")
    st.caption("This is a historical reconstruction. Synthetic demo prices remain invented. Landmarks are identified retrospectively; no future outcomes were knowable at the selected date.")
    identity = sha256((context_id + repr(list(result.prices.columns))).encode()).hexdigest()[:12]
    b_key = "timeline_b_" + identity
    with st.expander("Build timeline B", expanded=b_key not in st.session_state):
        st.caption("Timeline A follows your sidebar mix. Timeline B uses your chosen allocation with the same starting value, dates, rebalancing, and costs.")
        with st.form("fork_" + identity):
            choices = []
            cols = st.columns(min(3, len(weights)))
            previous = st.session_state.get(b_key, np.repeat(1/len(weights), len(weights)))
            for i, asset in enumerate(result.prices.columns):
                choices.append(cols[i % len(cols)].number_input(str(asset)+" · B (%)", 0., 100., float(previous[i]*100), step=1., key=f"fork_input_{identity}_{i}"))
            apply = st.form_submit_button("Apply timeline B", type="primary")
        if apply:
            try:
                st.session_state[b_key] = normalize_weights(choices).tolist()
            except ValueError as exc:
                st.error(str(exc))
        st.caption("Entries are normalized to 100%. A rejected edit leaves the last valid timeline in place. No allocation is recommended or optimized.")
    b_weights = st.session_state.get(b_key, np.repeat(1/len(weights), len(weights)))
    spec = {**settings, "weights_a": list(map(float, weights)), "weights_b": list(map(float, b_weights))}
    signature = sha256(json.dumps(spec, sort_keys=True).encode()).hexdigest()[:16]
    a, impacts_a = replay_frame(result.asset_returns, weights, settings["rebalance"], settings["cost_bps_per_dollar_traded"], value, result.prices.index[0])
    b, impacts_b = replay_frame(result.asset_returns, b_weights, settings["rebalance"], settings["cost_bps_per_dollar_traded"], value, result.prices.index[0])
    cursor_key, playing_key = "replay_cursor_"+signature, "replay_play_"+signature
    # Switching data/settings invalidates old playback; saved discoveries retain their own specifications.
    if st.session_state.get("_active_replay") != signature:
        old = st.session_state.get("_active_replay")
        if old:
            st.session_state["replay_play_"+old] = False
        st.session_state["_active_replay"] = signature
    st.session_state.setdefault(cursor_key, 0)
    st.session_state.setdefault(playing_key, False)
    marks = landmarks(a)
    interval = bool(st.session_state[playing_key])

    @st.fragment(run_every="1s" if interval else None)
    def player():
        if st.session_state[playing_key]:
            stride = st.session_state.get("replay_stride_"+signature, 5)
            st.session_state[cursor_key] = min(len(a)-1, st.session_state[cursor_key]+stride)
            if st.session_state[cursor_key] == len(a)-1:
                st.session_state[playing_key] = False
                st.rerun()
        left, middle, right = st.columns([1, 1, 2])
        if left.button("Pause replay" if st.session_state[playing_key] else "Play replay", key="play_"+signature):
            if st.session_state[cursor_key] >= len(a)-1:
                st.session_state[cursor_key] = 0
            st.session_state[playing_key] = not st.session_state[playing_key]
            st.rerun()
        if middle.button("Restart", key="restart_"+signature):
            st.session_state[cursor_key] = 0
            st.session_state[playing_key] = False
            st.rerun()
        right.selectbox("Observations per step", [1, 5, 21], index=1, key="replay_stride_"+signature)
        def pause():
            st.session_state[playing_key] = False
        cursor = st.slider("Replay date", 0, len(a)-1, key=cursor_key, format="%d", on_change=pause,
                           help="Observation number, including zero for starting capital. The exact date appears below.")
        if interval != bool(st.session_state[playing_key]):
            st.rerun()
        def jump(position):
            st.session_state[cursor_key] = position
            st.session_state[playing_key] = False
        cols = st.columns(len(marks))
        for col, (label, position) in zip(cols, marks.items()):
            col.button(label, key="mark_"+signature+label, on_click=jump, args=(position,))
        date = a.index[cursor]
        st.markdown(f"### {date:%d %B %Y} · observation {cursor:,} of {len(a)-1:,}")
        st.caption("Scene tint illustrates the selected timeline's drawdown only. It is not a forecast, safety rating, or a statement about real weather.")
        cards = []
        for label, frame in [("A · Your mix", a), ("B · Your alternative", b)]:
            dd = float(frame.Drawdown.iloc[cursor])
            shade = min(.65, .12+abs(dd)*1.5)
            cards.append(f'<article class="timeline-window" style="--shade:{shade:.3f}"><div class="timeline-glass"></div><div class="timeline-copy"><small>{label}</small><strong>{frame.Value.iloc[cursor]:,.2f}</strong><span>{escape(settings["currency"])} · {dd:.1%} below running peak</span><span>{frame["Daily return"].iloc[cursor]:+.2%} on this observation</span></div></article>')
        st.markdown('<style>.timeline-windows{display:grid;grid-template-columns:1fr 1fr;gap:14px}.timeline-window{position:relative;overflow:hidden;min-height:235px;border:2px solid #A88B55;border-radius:5px;background:#122A35 url("app/static/art/after-hours-study.png") 65% 50%/cover}.timeline-glass{position:absolute;inset:0;background:linear-gradient(0deg,#091B2DF0,transparent),rgba(15,28,48,var(--shade));transition:background 1s}.timeline-copy{position:relative;display:flex;flex-direction:column;padding:26px;color:#FFF2D3;gap:9px}.timeline-copy strong{font:clamp(1.8rem,4vw,3rem) Georgia,serif}.timeline-copy small{letter-spacing:2px}.timeline-copy span{font-size:.85rem}@media(max-width:650px){.timeline-windows{grid-template-columns:1fr}.timeline-window{min-height:175px}}@media(prefers-reduced-motion:reduce){.timeline-glass{transition:none}}</style><div class="timeline-windows">'+"".join(cards)+'</div>', unsafe_allow_html=True)
        st.caption(f"Starting value {value:,.2f} {settings['currency']} each · {settings['rebalance']} · {settings['cost_bps_per_dollar_traded']:g} bps per dollar traded.")
        fig = go.Figure()
        for label, frame, color in [("Timeline A", a, chart_colors()[0]), ("Timeline B", b, chart_colors()[1])]:
            prefix = frame.iloc[:cursor+1]
            fig.add_trace(go.Scatter(x=prefix.index, y=prefix.Value, name=label, mode="lines", line=dict(color=color, width=3)))
            fig.add_trace(go.Scatter(x=[date], y=[frame.Value.iloc[cursor]], mode="markers", marker=dict(color=color, size=10), showlegend=False))
        fig.update_xaxes(range=[a.index[0], a.index[-1]])
        fig.update_layout(yaxis_title="Portfolio value · "+settings["currency"], uirevision=signature)
        plot(fig, height=330, key="replay_chart_"+signature)
        gap = float(b.Value.iloc[cursor]-a.Value.iloc[cursor])
        st.write(f"At this point B is {abs(gap):,.2f} {settings['currency']} {'ahead of' if gap >= 0 else 'behind'} A. The chart reveals only history up to the selected date.")
        st.subheader("What moved the money?")
        if cursor == 0:
            st.info("Starting capital: no market return or trading cost has occurred yet.")
        else:
            cols = st.columns(2)
            for col, label, impacts, frame in [(cols[0], "Timeline A", impacts_a, a), (cols[1], "Timeline B", impacts_b, b)]:
                daily = impacts.iloc[cursor]
                driver = daily.iloc[:-1].abs().idxmax()
                col.write(f"**{label}:** {driver} had the largest absolute market impact: {daily[driver]:+,.2f} {settings['currency']}.")
                col.dataframe(daily.rename("Value change").to_frame().style.format("{:+,.2f}"), width="stretch")
                col.caption(f"Impacts including trading costs sum to {frame.Value.iloc[cursor]-frame.Value.iloc[cursor-1]:+,.2f}. This explains arithmetic contributions, not news or economic causes.")
        with st.expander("Capture this discovery"):
            if st.session_state[playing_key]:
                st.info("Pause replay before writing or saving a discovery.")
            annotation = st.text_area("What did you notice?", max_chars=1000, key="discovery_note_"+signature, disabled=st.session_state[playing_key])
            record = discovery_record(a, b, impacts_a, cursor, zip(result.prices.columns, weights), zip(result.prices.columns, b_weights), spec, annotation, impacts_b)
            if st.button("Save to research notebook", key="save_discovery_"+signature, disabled=st.session_state[playing_key]):
                saved = list(st.session_state.get("_replay_discoveries", []))
                saved.append(record)
                st.session_state["_replay_discoveries"] = saved[-12:]
                st.success("Saved this date, both allocations, and your annotation. Download before refreshing.")
            st.download_button("Download this discovery · JSON", json.dumps(record, indent=2, allow_nan=False), "portfolio_discovery.json", "application/json", on_click="ignore", key="download_discovery_"+signature, disabled=st.session_state[playing_key])
        st.caption("Keyboard-accessible slider and landmark buttons work without playback. Playback is opt-in and advances only while this page is open.")
    player()
    with st.expander("Where did the timelines diverge most?"):
        gap = b.Value-a.Value
        date = gap.abs().idxmax()
        st.write(f"The largest absolute value difference in this full sample occurred on {date:%d %b %Y}: {gap.loc[date]:+,.2f} {settings['currency']} for B minus A.")
        rows = {}
        for label, frame in [("Timeline A", a), ("Timeline B", b)]:
            points = landmarks(frame)
            recovery = frame.index[points["Recovery"]].strftime("%d %b %Y") if "Recovery" in points else ("No drawdown" if frame.Drawdown.min() == 0 else "Not recovered in this sample")
            rows[label] = {"Total return": f"{frame.Value.iloc[-1]/value-1:.1%}",
                           "Deepest drawdown": f"{frame.Drawdown.min():.1%}",
                           "Recovery from deepest dip": recovery}
        st.dataframe(pd.DataFrame(rows), width="stretch")
        st.caption("Retrospective comparison across the entire selected sample. Choosing a mix after seeing this result introduces hindsight; it is not evidence of future outperformance.")
        st.download_button("Download both complete timelines", safe_csv(pd.concat({"A": a, "B": b}, axis=1)), "two_timelines.csv", "text/csv", on_click="ignore")
    discoveries = st.session_state.get("_replay_discoveries", [])
    if discoveries:
        with st.expander("Research notebook · saved discoveries"):
            for i, item in enumerate(discoveries):
                st.write(f"**{i+1}. {item['date']}** · B minus A: {item['difference_b_minus_a']:+,.2f} {item['settings']['currency']}")
                st.text(item["annotation"] or "No annotation")
                st.caption(f"{item['settings']['source']} · {item['settings']['analysis_start']} to {item['settings']['analysis_end']}")
            st.download_button("Download all saved discoveries", json.dumps(discoveries, indent=2, allow_nan=False), "research_discoveries.json", "application/json", on_click="ignore")
