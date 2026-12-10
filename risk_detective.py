"""Retrospective drawdown case files and explicit chronological allocation trials."""
from hashlib import sha256
import json
import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st
from risk import normalize_weights, summary, asset_statistics
from time_machine import replay_frame
from consistency_lens import render_consistency
from presentation import plot
from reporting import native, safe_csv


def episodes(frame):
    """Disjoint peak-to-recovery episodes, including a final unrecovered dip."""
    values = frame.Value.to_numpy()
    peak, peak_pos, active = float(values[0]), 0, None
    found = []
    for i in range(1, len(values)):
        value = float(values[i])
        if value >= peak * (1-1e-12):
            if active is not None:
                active.update(recovery=i, end=i)
                found.append(active)
                active = None
            peak, peak_pos = max(peak, value), i
        else:
            depth = value / peak - 1
            if active is None:
                active = dict(peak=peak_pos, trough=i, depth=depth, recovery=None, end=i)
            elif depth < active["depth"]:
                active.update(trough=i, depth=depth)
            active["end"] = i
    if active is not None:
        found.append(active)
    return sorted(found, key=lambda e: e["depth"])


def episode_impacts(frame, impacts, episode):
    first, last = episode["peak"], episode["trough"]
    result = impacts.iloc[first+1:last+1].sum()
    expected = frame.Value.iloc[last] - frame.Value.iloc[first]
    if not np.isclose(result.sum(), expected, atol=max(abs(expected)*1e-9, 1e-7), rtol=1e-8):
        raise ValueError("Episode attribution did not reconcile.")
    return result


def chronological_trial(returns, weights_a, weights_b, cut, value, policy, fee, ppy, dates, risk_free=.04, confidence=.95):
    if not isinstance(cut, int) or not 10 <= cut <= len(returns)-10:
        raise ValueError("Keep at least 10 observations in both parts.")
    train, holdout = returns.iloc[:cut], returns.iloc[cut:]
    train_a, _ = replay_frame(train, weights_a, policy, fee, value, dates[0])
    train_b, _ = replay_frame(train, weights_b, policy, fee, value, dates[0])
    test_a, _ = replay_frame(holdout, weights_a, policy, fee, value, dates[cut])
    test_b, _ = replay_frame(holdout, weights_b, policy, fee, value, dates[cut])
    # Both holdout paths are new hypothetical investments at the split date.
    # No wealth, drift, or fitted parameter from the training path is carried forward.
    return {"train_a": train_a, "train_b": train_b, "test_a": test_a, "test_b": test_b,
            "metrics_a": summary(test_a["Daily return"].iloc[1:], risk_free=risk_free, confidence=confidence, periods_per_year=ppy),
            "metrics_b": summary(test_b["Daily return"].iloc[1:], risk_free=risk_free, confidence=confidence, periods_per_year=ppy)}


def _save(record):
    records = list(st.session_state.get("_detective_cases", []))
    records.append(native(record))
    st.session_state["_detective_cases"] = records[-12:]


def _go_replay(result, weights, weights_b, settings, context_id, cursor):
    identity = sha256((context_id + repr(list(result.prices.columns))).encode()).hexdigest()[:12]
    st.session_state["timeline_b_"+identity] = list(map(float, weights_b))
    for i, weight in enumerate(weights_b):
        st.session_state[f"fork_input_{identity}_{i}"] = float(weight*100)
    spec = {**settings, "weights_a": list(map(float, weights)), "weights_b": list(map(float, weights_b))}
    signature = sha256(json.dumps(spec, sort_keys=True).encode()).hexdigest()[:16]
    st.session_state["replay_cursor_"+signature] = int(cursor)
    st.session_state["replay_play_"+signature] = False
    st.session_state["view"] = "Time Machine"


def _line_chart(a, b, title, rebased=False):
    fig = go.Figure()
    for label, frame, color in [("Your mix", a, "#32685B"), ("Comparison", b, "#B56748")]:
        values = frame.Value / frame.Value.iloc[0] * 100 if rebased else frame.Value
        fig.add_trace(go.Scatter(x=frame.index, y=values, name=label, line=dict(color=color, width=2.5)))
    fig.update_layout(yaxis_title=title)
    plot(fig, height=320)


def render_detective(result, weights, value, settings, context_id):
    st.subheader("Risk Detective")
    st.write("Open a case. Follow the money. Then test an idea on a later slice of history.")
    st.caption("Historical arithmetic explains which holdings contributed, not why markets moved. Demo cases use invented prices. No allocation is recommended, optimized, or guaranteed.")
    key = sha256(json.dumps({**settings, "weights": list(map(float, weights))}, sort_keys=True).encode()).hexdigest()[:16]
    a, impacts = replay_frame(result.asset_returns, weights, settings["rebalance"], settings["cost_bps_per_dollar_traded"], value, result.prices.index[0])
    equal = np.repeat(1/len(weights), len(weights))
    b, _ = replay_frame(result.asset_returns, equal, settings["rebalance"], settings["cost_bps_per_dollar_traded"], value, result.prices.index[0])
    case_tab, challenge_tab, consistency_tab, notebook_tab = st.tabs(["Case files", "Holdout challenge", "Consistency lens", "Evidence notebook"])
    with case_tab:
        found = episodes(a)
        if not found:
            st.info("There is no drawdown episode in this sample. A flat or rising past does not establish future safety.")
        else:
            selected = st.selectbox("Choose a drawdown case", list(range(min(8, len(found)))),
                                    format_func=lambda i: f"Case {i+1} · {found[i]['depth']:.1%} · {a.index[found[i]['trough']]:%d %b %Y}",
                                    key="case_"+key)
            episode = found[selected]
            peak, trough, end = episode["peak"], episode["trough"], episode["end"]
            recovery = episode["recovery"]
            peak_date, trough_date = a.index[peak], a.index[trough]
            recovery_text = a.index[recovery].strftime("%d %b %Y") if recovery is not None else "Not recovered in this sample"
            st.markdown(f"### The {abs(episode['depth']):.1%} drawdown case")
            cols = st.columns(3)
            cols[0].metric("Peak → trough", f"{(trough_date-peak_date).days} calendar days")
            cols[1].metric("Value lost from peak", f"{a.Value.iloc[peak]-a.Value.iloc[trough]:,.2f}")
            cols[2].metric("Recovery date", recovery_text)
            st.caption(f"{peak_date:%d %b %Y} → {trough_date:%d %b %Y} · {settings['currency']} · {settings['rebalance']} · {settings['cost_bps_per_dollar_traded']:g} bps. Cases are ranked using the full selected history, with hindsight.")
            _line_chart(a.iloc[peak:end+1], b.iloc[peak:end+1], "Rebased at this case's peak · 100", True)
            st.caption("Comparison: equal starting weights over the original history, same policy and costs. Both paths are rebased to 100 at this case's peak; they are not restarted there.")
            contribution = episode_impacts(a, impacts, episode)
            st.subheader("Where did that loss come from?")
            waterfall = go.Figure(go.Waterfall(
                x=["Peak value"] + list(map(str, contribution.index)) + ["Trough value"],
                measure=["absolute"] + ["relative"]*len(contribution) + ["total"],
                y=[float(a.Value.iloc[peak])] + contribution.tolist() + [0],
                increasing=dict(marker=dict(color="#32685B")), decreasing=dict(marker=dict(color="#B56748")),
                totals=dict(marker=dict(color="#537C94"))))
            waterfall.update_layout(yaxis_title="Value · "+settings["currency"])
            plot(waterfall, height=360)
            st.dataframe(contribution.rename("Peak-to-trough value change").to_frame().style.format("{:+,.2f}"), width="stretch")
            negative = contribution[contribution < 0]
            positive = contribution[contribution > 0]
            st.write(f"Loss contributions totaled {abs(float(negative.sum())):,.2f}; positive offsets totaled {float(positive.sum()):,.2f}. Together they reconcile to the portfolio's peak-to-trough change.")
            st.caption("These are additive dollar contributions, including a separate trading-cost row. They are not percentages of blame or economic causes.")
            st.button("Replay this case in two timelines", key="replay_case_"+key, on_click=_go_replay,
                      args=(result, weights, equal, settings, context_id, trough))
            note = st.text_area("Case annotation", max_chars=1000, key=f"case_note_{key}_{selected}")
            record = native({"type":"drawdown_case", "settings":settings, "weights":dict(zip(result.prices.columns, weights)),
                             "peak":str(peak_date.date()), "trough":str(trough_date.date()), "recovery":recovery_text,
                             "drawdown":episode["depth"], "dollar_impacts":contribution.to_dict(), "annotation":note})
            if st.button("Save this case", key="save_case_"+key):
                _save(record)
                st.success("Case saved with its settings and annotation.")
            st.download_button("Download case evidence · JSON", json.dumps(record, indent=2, allow_nan=False),
                               "drawdown_case.json", "application/json", on_click="ignore")
    with challenge_tab:
        st.subheader("Lock an idea. Reveal the later history.")
        st.write("Study the earlier period, write a hypothesis, and lock a comparison allocation before this panel reveals its later-period results.")
        st.caption("This is an exploratory chronological split, not proof of an unseen or independent test: other views already expose full history, and repeated trials introduce hindsight. Nothing here predicts future outcomes.")
        n = len(result.asset_returns)
        choices = [p for p in [60,70,80] if 10 <= int(n*p/100) <= n-10]
        if not choices:
            st.info("Use at least 20 daily returns for the challenge.")
        else:
            percent = st.selectbox("Earlier-period share (%)", choices, index=choices.index(70) if 70 in choices else 0, key="split_"+key)
            cut = int(n*percent/100)
            split_date = result.prices.index[cut]
            trial_key = key+"_"+str(cut)
            st.caption(f"Earlier period ends {split_date:%d %b %Y}. The remaining {n-cut:,} observations are withheld in this panel until Reveal.")
            training = result.asset_returns.iloc[:cut]
            st.markdown("**Earlier-period evidence**")
            st.dataframe(asset_statistics(training, result.periods_per_year).style.format("{:.1%}"), width="stretch")
            st.caption("Asset statistics use only the earlier period. Annualized figures from short histories can be unstable.")
            with st.form("lock_form_"+trial_key):
                cols = st.columns(min(3, len(weights)))
                proposed = []
                for i, asset in enumerate(result.prices.columns):
                    proposed.append(cols[i % len(cols)].number_input(str(asset)+" · challenge (%)", 0., 100., float(equal[i]*100), step=1., key=f"trial_input_{trial_key}_{i}"))
                budget = st.slider("My historical drawdown budget (%)", 1, 70, 20, key="budget_"+trial_key)
                hypothesis = st.text_area("My hypothesis", max_chars=1000, key="hypothesis_"+trial_key)
                lock = st.form_submit_button("Lock this trial", type="primary")
            if lock:
                try:
                    proposed = normalize_weights(proposed)
                    locked = native({"settings":settings, "cut":cut, "weights_a":list(weights), "weights_b":proposed.tolist(), "assets":list(result.prices.columns),
                                     "budget_percent":budget, "hypothesis":hypothesis, "revealed":False})
                    st.session_state["locked_"+trial_key] = locked
                except ValueError as exc:
                    st.error(str(exc))
            locked = st.session_state.get("locked_"+trial_key)
            if locked:
                st.success("Trial locked. Form edits apply only when you lock a new trial.")
                st.text(locked["hypothesis"] or "No hypothesis recorded.")
                st.dataframe(pd.DataFrame({"Your mix":locked["weights_a"], "Locked comparison":locked["weights_b"]}, index=result.prices.columns).style.format("{:.1%}"), width="stretch")
                if st.button("Reveal later-period results", key="reveal_"+trial_key):
                    locked = {**locked, "revealed":True}
                    st.session_state["locked_"+trial_key] = locked
                if locked["revealed"]:
                    trial = chronological_trial(result.asset_returns, locked["weights_a"], locked["weights_b"], cut,
                                                value, settings["rebalance"], settings["cost_bps_per_dollar_traded"],
                                                result.periods_per_year, result.prices.index, settings["annual_risk_free"], settings["loss_confidence"])
                    _line_chart(trial["test_a"], trial["test_b"], "Later-period value · "+settings["currency"])
                    st.caption("Both later-period portfolios start fresh with the same capital and their locked target weights at the split date. Training wealth and drifting weights are not carried over. Initial purchases are excluded; subsequent rebalance fees apply.")
                    table = {}
                    for name, metrics in [("Your mix",trial["metrics_a"]), ("Locked comparison",trial["metrics_b"])]:
                        table[name] = {"Later-period return":f"{metrics['total_return']:.1%}",
                                       "Deepest drawdown":f"{metrics['max_drawdown']:.1%}",
                                       "Annualized volatility":f"{metrics['annualized_volatility']:.1%}",
                                       "Within chosen budget in this period":"Yes" if metrics["max_drawdown"] >= -locked["budget_percent"]/100 else "No"}
                    st.dataframe(pd.DataFrame(table), width="stretch")
                    st.caption(f"Budget: {locked['budget_percent']}% drawdown. Meeting it in this sample is not a future risk limit or a safety rating. The comparison may improve one measure while worsening another.")
                    trial_record = native({**locked, "type":"chronological_trial", "annotation":locked["hypothesis"],
                                           "split_date":str(split_date.date()), "metrics_a":trial["metrics_a"], "metrics_b":trial["metrics_b"],
                                           "interpretation":"Exploratory historical split; not an independently unseen test or forecast."})
                    if st.button("Save trial to evidence notebook", key="save_trial_"+trial_key):
                        _save(trial_record)
                        st.success("Locked trial and observed results saved.")
                    st.download_button("Download locked trial · JSON", json.dumps(trial_record, indent=2, allow_nan=False),
                                       "allocation_trial.json", "application/json", on_click="ignore")
                    st.download_button("Download later-period paths", safe_csv(pd.concat({"Your mix":trial["test_a"],"Comparison":trial["test_b"]}, axis=1)),
                                       "trial_paths.csv", "text/csv", on_click="ignore")
                    st.button("Explore this comparison in Time Machine", key="replay_trial_"+trial_key,
                              on_click=_go_replay, args=(result, weights, locked["weights_b"], settings, context_id, cut))
                    st.caption("Time Machine uses the original full-history start; its path differs from the fresh-start holdout experiment.")
    with consistency_tab:
        def replay_window(cursor):
            _go_replay(result, weights, equal, settings, context_id, cursor)
        render_consistency(result, a, weights, settings, key, replay_window, _save)
    with notebook_tab:
        records = st.session_state.get("_detective_cases", [])
        st.caption("Up to 12 saved cases, trials, and interval findings remain in this session. Download before refreshing. Records retain their own datasets, dates, assumptions, and allocations.")
        if not records:
            st.info("Save a case, trial, or interval finding to begin your evidence notebook.")
        for i, record in enumerate(records):
            title = {"drawdown_case":"Drawdown case · "+record.get("trough",""),
                     "chronological_trial":"Allocation trial · "+record.get("split_date",""),
                     "rolling_window":"Window finding · "+record.get("end","")}.get(record["type"],"Saved finding")
            with st.expander(f"{i+1}. "+title):
                st.text(record.get("annotation") or "No annotation")
                st.caption(record["settings"]["source"])
                st.json(record, expanded=False)
        if records:
            st.download_button("Download evidence notebook", json.dumps(records, indent=2, allow_nan=False),
                               "risk_detective_notebook.json", "application/json", on_click="ignore")
