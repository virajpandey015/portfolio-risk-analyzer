"""Explicit allocation experiments on the same historical sample."""
import json
import math
import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st
from risk import normalize_weights, summary
from time_machine import replay_frame
from reporting import native, safe_csv
from presentation import plot


def transfer_weights(weights, donor, receiver, amount):
    """Move a fraction of total capital while preserving every other allocation."""
    w = normalize_weights(weights)
    if any(isinstance(i,(bool,np.bool_)) or not isinstance(i,(int,np.integer)) for i in (donor,receiver)):
        raise ValueError("Choose two asset positions.")
    if not 0 <= donor < len(w) or not 0 <= receiver < len(w) or donor == receiver:
        raise ValueError("Choose two different assets in this portfolio.")
    if isinstance(amount,(bool,np.bool_)) or not isinstance(amount,(int,float,np.integer,np.floating)) or not math.isfinite(amount) or not 0 <= amount <= w[donor]+1e-12:
        raise ValueError("Move a finite allocation no larger than the source holding.")
    amount = min(float(amount),float(w[donor]))
    changed = w.copy()
    changed[donor] -= amount
    changed[receiver] += amount
    return changed


def rough_day_evidence(frame_a, frame_b, fraction=.05):
    """Evaluate B on days selected solely by A's worst daily returns."""
    if not frame_a.index.equals(frame_b.index) or len(frame_a) < 3:
        raise ValueError("Comparison paths must share at least two return dates.")
    if isinstance(fraction,bool) or not isinstance(fraction,(int,float)) or not math.isfinite(fraction) or not 0 < fraction <= 1:
        raise ValueError("Choose a rough-day fraction above zero and at most one.")
    a,b = frame_a["Daily return"].iloc[1:],frame_b["Daily return"].iloc[1:]
    if not np.isfinite(a).all() or not np.isfinite(b).all():
        raise ValueError("Comparison returns must be finite.")
    count = max(1,int(math.ceil(len(a)*fraction)))
    dates = a.nsmallest(count,keep="first").index
    result = pd.DataFrame({"Original return":a.loc[dates],"Experiment return":b.loc[dates]})
    result["Difference"] = result["Experiment return"]-result["Original return"]
    return result


def experiment(returns, weights, donor, receiver, amount, value, settings, start_date):
    changed = transfer_weights(weights,donor,receiver,amount)
    frame,impacts = replay_frame(returns,changed,settings["rebalance"],
                                 settings["cost_bps_per_dollar_traded"],value,start_date)
    metrics = summary(frame["Daily return"].iloc[1:],risk_free=settings["annual_risk_free"],
                      confidence=settings["loss_confidence"],periods_per_year=settings["periods_per_year"])
    return changed,frame,impacts,metrics


def render_tradeoff(result, frame_a, impacts_a, weights, value, settings, key, replay_callback, save_callback):
    st.subheader("Tradeoff Lab")
    st.write("Change one allocation and ask a precise question: what got better in this history, and what did you give up?")
    st.caption("A hypothetical same-history comparison, not an optimized allocation or a recommendation. Source: "+settings["source"])
    assets = list(result.prices.columns)
    if len(assets) < 2:
        st.info("Load at least two assets to explore allocation transfers.")
        return
    w = normalize_weights(weights)
    left,middle,right = st.columns(3)
    donor = left.selectbox("Move allocation from",list(range(len(assets))),index=int(np.argmax(w)),
                           format_func=lambda i:assets[i],key="transfer_from_"+key)
    options = [i for i in range(len(assets)) if i != donor]
    receiver = middle.selectbox("Move allocation to",options,format_func=lambda i:assets[i],
                                key="transfer_to_"+key+"_"+str(donor))
    maximum = float(w[donor]*100)
    amount = right.number_input("Move (% of portfolio)",min_value=0.,max_value=maximum,
                                 value=min(5.,maximum),step=.5,format="%.2f",
                                 key="transfer_amount_"+key+"_"+str(donor))/100
    try:
        changed,frame_b,impacts_b,metrics_b = experiment(result.asset_returns,w,int(donor),int(receiver),
                                                        amount,value,settings,result.prices.index[0])
        rough = rough_day_evidence(frame_a,frame_b)
    except ValueError as exc:
        st.info(str(exc))
        return
    st.caption(f"This moves {amount:.2%} of starting capital from {assets[donor]} to {assets[receiver]}. Both paths start on the same date with the same capital, fee assumptions, and rebalance policy. It does not model switching your live account today or the initial trade cost.")
    allocation = pd.DataFrame({"Original":w,"Experiment":changed,"Change":changed-w},index=assets)
    with st.expander("Exact starting allocations"):
        st.dataframe(allocation.style.format("{:.2%}"),width="stretch")
    metrics_a = result.metrics
    fees_a,fees_b = -float(impacts_a.iloc[:,-1].sum()),-float(impacts_b.iloc[:,-1].sum())
    table = pd.DataFrame({
        "Original":[f"{metrics_a['total_return']:.2%}",f"{metrics_a['max_drawdown']:.2%}",
                    f"{metrics_a['annualized_volatility']:.2%}",f"{frame_a.Value.iloc[-1]:,.2f}",f"{fees_a:,.2f}"],
        "Experiment":[f"{metrics_b['total_return']:.2%}",f"{metrics_b['max_drawdown']:.2%}",
                      f"{metrics_b['annualized_volatility']:.2%}",f"{frame_b.Value.iloc[-1]:,.2f}",f"{fees_b:,.2f}"]},
        index=["Total return","Deepest drawdown","Annualized volatility","Ending value · "+settings["currency"],
               "Modeled rebalance costs · "+settings["currency"]])
    st.dataframe(table,width="stretch")
    st.caption("Costs are nominal modeled dollars summed across the path, not the counterfactual ending-wealth drag from fees. Initial purchases are excluded.")
    delta_return = float(metrics_b["total_return"]-metrics_a["total_return"])
    delta_drawdown = float(metrics_b["max_drawdown"]-metrics_a["max_drawdown"])
    delta_vol = float(metrics_b["annualized_volatility"]-metrics_a["annualized_volatility"])
    st.write(f"Return changed by {delta_return*100:+.2f} percentage points; deepest drawdown changed by {delta_drawdown*100:+.2f} points (positive means shallower); annualized volatility changed by {delta_vol*100:+.2f} points.")
    st.caption("There is no combined winner score. Lower volatility, shallower drawdowns, and higher returns can conflict, and all can reverse in another sample.")
    chart = go.Figure()
    chart.add_trace(go.Scatter(x=frame_a.index,y=frame_a.Value,name="Original",line=dict(color="#3F7569",width=2)))
    chart.add_trace(go.Scatter(x=frame_b.index,y=frame_b.Value,name="Experiment",line=dict(color="#A98C52",width=2)))
    chart.update_layout(yaxis_title="Reconstructed value · "+settings["currency"])
    plot(chart,height=310,key="transfer_path_"+key)
    gap = frame_b.Value-frame_a.Value
    gap_chart = go.Figure(go.Scatter(x=gap.index,y=gap,fill="tozeroy",name="Experiment minus original",
                                    line=dict(color="#64847B",width=1.5)))
    gap_chart.add_hline(y=0,line_color="#A49C8F",line_dash="dot")
    gap_chart.update_layout(yaxis_title="Value difference · "+settings["currency"])
    plot(gap_chart,height=230,key="transfer_gap_"+key)
    st.markdown("**Did it help on the original portfolio's roughest days?**")
    better = int((rough.Difference > 1e-12).sum())
    worse = int((rough.Difference < -1e-12).sum())
    st.write(f"Across the original path's {len(rough)} worst daily returns (the lowest 5%, rounded up), the experiment improved {better} days and worsened {worse}. The average daily return difference on those dates was {rough.Difference.mean()*100:+.2f} percentage points.")
    st.caption("Dates are selected retrospectively using the original path only. These may include positive days in a rising sample. This is a diagnostic, not downside protection or a forecast.")
    with st.expander("Inspect the rough-day evidence"):
        st.dataframe(rough.style.format("{:.2%}"),width="stretch")
        st.download_button("Download rough-day comparison",safe_csv(rough),"rough_day_comparison.csv","text/csv",on_click="ignore",key="rough_csv_"+key)
    note = st.text_area("Tradeoff finding",max_chars=1000,key="transfer_note_"+key)
    record = native({"type":"allocation_transfer","settings":settings,"assets":assets,
                     "weights_a":list(map(float,w)),"weights_b":list(map(float,changed)),
                     "from_asset":assets[donor],"to_asset":assets[receiver],"amount":float(amount),
                     "metrics_a":metrics_a,"metrics_b":metrics_b,"modeled_costs_a":fees_a,"modeled_costs_b":fees_b,
                     "rough_dates":[str(d.date()) for d in rough.index],"rough_days_improved":better,"rough_days_worsened":worse,
                     "mean_rough_day_difference":float(rough.Difference.mean()),"annotation":note,
                     "interpretation":"Hypothetical same-history comparison; selected retrospectively; not a forecast or live account rebalance."})
    l,r = st.columns(2)
    if l.button("Save tradeoff finding",key="save_transfer_"+key):
        save_callback(record)
        st.success("Experiment saved to the evidence notebook.")
    r.button("Replay this allocation experiment",key="replay_transfer_"+key,on_click=replay_callback,
             args=(list(map(float,changed)),len(frame_a)-1))
    st.download_button("Download allocation experiment",json.dumps(record,indent=2,allow_nan=False),
                        "allocation_experiment.json","application/json",on_click="ignore",key="transfer_json_"+key)
    paths = pd.concat({"Original":frame_a,"Experiment":frame_b},axis=1)
    st.download_button("Download comparison paths",safe_csv(paths),"allocation_comparison.csv","text/csv",on_click="ignore",key="transfer_paths_"+key)
