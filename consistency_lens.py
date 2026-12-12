"""Retrospective calendar and rolling-window diagnostics of one existing path."""
import calendar
import json
import math
import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st
from risk import validate_returns
from reporting import native, safe_csv
from presentation import plot


def window_diagnostics(wealth, window, budget=.2, periods_per_year=252):
    if not isinstance(wealth,pd.Series) or not isinstance(wealth.index,pd.DatetimeIndex):
        raise ValueError("Use a dated portfolio value series.")
    if wealth.index.has_duplicates or not wealth.index.is_monotonic_increasing or wealth.index.isna().any():
        raise ValueError("Portfolio dates must be unique, valid, and increasing.")
    if isinstance(window,bool) or not isinstance(window,(int,np.integer)) or not 2 <= window < len(wealth):
        raise ValueError("Choose a window of at least two observations within the available history.")
    if periods_per_year not in (252,365) or isinstance(budget,bool) or not isinstance(budget,(int,float,np.floating)) or not math.isfinite(budget) or not 0 <= budget <= 1:
        raise ValueError("Choose a supported calendar and a drawdown budget between 0% and 100%.")
    if pd.api.types.is_bool_dtype(wealth):
        raise ValueError("Portfolio values must be positive finite numbers.")
    try:
        values = wealth.to_numpy(dtype=float)
    except (TypeError,ValueError) as exc:
        raise ValueError("Portfolio values must be numeric.") from exc
    if not np.isfinite(values).all() or (values <= 0).any():
        raise ValueError("Portfolio values must be positive finite numbers.")
    windows = np.lib.stride_tricks.sliding_window_view(values,int(window)+1)
    gains, dips, volatility = [], [], []
    # Work in small chunks: a long upload must not allocate a full n-by-window
    # drawdown matrix and several equally large temporary arrays.
    with np.errstate(over="ignore",invalid="ignore",divide="ignore"):
        for offset in range(0,len(windows),256):
            chunk = windows[offset:offset+256]
            gains.append(chunk[:,-1]/chunk[:,0]-1)
            dips.append((chunk/np.maximum.accumulate(chunk,axis=1)-1).min(axis=1))
            changes = chunk[:,1:]/chunk[:,:-1]-1
            volatility.append(changes.std(axis=1,ddof=1)*np.sqrt(periods_per_year))
    gains,dips,volatility = map(np.concatenate,(gains,dips,volatility))
    if not all(np.isfinite(v).all() for v in (gains,dips,volatility)):
        raise ValueError("These window calculations exceed the supported numeric range.")
    return pd.DataFrame({"Start":wealth.index[:-window],"End":wealth.index[window:],
                         "Return":gains,"Drawdown":dips,"Volatility":volatility,
                         "Over budget":dips < -float(budget)-1e-12},
                        index=pd.DatetimeIndex(wealth.index[window:],name="Window end"))


def monthly_returns(returns):
    if not isinstance(returns,pd.Series) or not isinstance(returns.index,pd.DatetimeIndex):
        raise ValueError("Use dated daily portfolio returns.")
    if returns.index.has_duplicates or not returns.index.is_monotonic_increasing or returns.index.isna().any():
        raise ValueError("Return dates must be unique, valid, and increasing.")
    if pd.api.types.is_bool_dtype(returns):
        raise ValueError("Returns must be numeric, not Boolean values.")
    returns = pd.Series(validate_returns(returns), index=returns.index)
    periods = returns.index.to_period("M")
    logs = np.log1p(returns).groupby(periods).sum()
    with np.errstate(over="ignore",invalid="ignore"):
        compounded = np.expm1(logs)
    if not np.isfinite(compounded).all():
        raise ValueError("Monthly returns exceed the supported numeric range.")
    frame = pd.DataFrame({"Year":logs.index.year,"Month":logs.index.month,
                          "Return":compounded.to_numpy(),"Observations":returns.groupby(periods).size().to_numpy()},
                         index=logs.index)
    frame.index.name = "Month"
    frame["Sample edge"] = frame.index.isin([periods[0],periods[-1]])
    return frame


def calendar_figure(months):
    grid = months.pivot(index="Year",columns="Month",values="Return").reindex(columns=range(1,13))
    counts = months.pivot(index="Year",columns="Month",values="Observations").reindex_like(grid)
    edges = months.pivot(index="Year",columns="Month",values="Sample edge").reindex_like(grid)
    custom = np.empty((len(grid),12,2),dtype=object)
    for i,year in enumerate(grid.index):
        for j,month in enumerate(grid.columns):
            count = counts.loc[year,month]
            custom[i,j,0] = str(int(count)) if pd.notna(count) else "0"
            edge = edges.loc[year,month]
            custom[i,j,1] = "Sample-edge month" if pd.notna(edge) and bool(edge) else "Interior month"
    z = grid.to_numpy()*100
    bound = max(1.,float(np.nanmax(np.abs(z))))
    fig = go.Figure(go.Heatmap(z=z,x=[calendar.month_abbr[m] for m in grid.columns],
                              y=[str(y) for y in grid.index],customdata=custom,hoverongaps=False,
                              zmin=-bound,zmax=bound,zmid=0,colorscale=["#B47967","#F5F1E7","#527E6B"],
                              colorbar=dict(title="Return %"),
                              hovertemplate="%{y} · %{x}<br>Return %{z:.2f}%<br>%{customdata[0]} observations<br>%{customdata[1]}<extra></extra>"))
    fig.update_yaxes(type="category",autorange="reversed")
    fig.update_layout(hovermode="closest")
    return fig


def render_consistency(result, frame, weights, settings, key, replay_callback, save_callback):
    st.subheader("Consistency Lens")
    st.write("One full-history result can hide very different experiences. Inspect the months and rolling intervals inside this reconstructed path.")
    st.caption("Source: "+settings["source"])
    st.markdown("**The monthly calendar**")
    try:
        months = monthly_returns(result.portfolio)
        plot(calendar_figure(months),height=min(660,max(260,80+len(months.Year.unique())*35)),key="calendar_"+key)
    except ValueError as exc:
        st.info(str(exc))
        return
    st.caption("Each cell compounds the available daily portfolio returns for that month, including modeled rebalancing costs. Missing months are blank, not zero. Sample-edge months may be partial. Colors are scaled symmetrically to this history; source-calendar completeness is not certified.")
    with st.expander("Monthly evidence"):
        st.dataframe(months.style.format({"Return":"{:.2%}"}),width="stretch")
        st.download_button("Download monthly returns",safe_csv(months),"monthly_returns.csv","text/csv",on_click="ignore",key="monthly_csv_"+key)
    st.markdown("**What if you had experienced different stretches?**")
    choices = [n for n in ([21,63,126,252] if result.periods_per_year==252 else [30,90,180,365]) if n < len(frame)]
    if not choices:
        st.info("Load more history to inspect rolling intervals.")
        return
    left,right = st.columns(2)
    window = left.selectbox("Window length (observations)",choices,index=len(choices)-1,key="lens_window_"+key)
    budget = right.slider("Window drawdown budget (%)",1,70,20,key="lens_budget_"+key)/100
    try:
        windows = window_diagnostics(frame.Value,int(window),budget,result.periods_per_year)
    except ValueError as exc:
        st.info(str(exc))
        return
    n = len(windows)
    over = int(windows["Over budget"].sum())
    cols = st.columns(4)
    cols[0].metric("Worst interval return",f"{windows.Return.min():.1%}")
    cols[1].metric("Best interval return",f"{windows.Return.max():.1%}")
    cols[2].metric("Deepest interval drawdown",f"{windows.Drawdown.min():.1%}")
    cols[3].metric("Intervals over budget",f"{over:,} / {n:,}")
    st.caption(f"{n:,} overlapping {window}-observation intervals. Counts describe this sample, not independent trials or a future loss probability. The budget is checked against drawdown inside each interval, not against its total return.")
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=windows.End,y=windows.Return,name="Interval return",line=dict(color="#3F7569",width=2)))
    fig.add_trace(go.Scatter(x=windows.End,y=windows.Drawdown,name="Within-interval drawdown",line=dict(color="#AD7258",width=1.8)))
    fig.add_hline(y=-budget,line_dash="dot",line_color="#A98C52",annotation_text="Drawdown budget")
    fig.update_layout(xaxis_title="Interval end",yaxis_title="Return / drawdown")
    plot(fig,percent=True,height=320,key="window_chart_"+key)
    st.caption("Windows slice the existing portfolio path; holdings drift and trading costs already in that path are retained. Portfolios are not restarted at each interval. Each interval's drawdown is measured from its own running peak, including its starting value.")
    candidates = list(dict.fromkeys(list(windows.Drawdown.nsmallest(5).index)+list(windows.Return.nsmallest(5).index)+list(windows.Return.nlargest(5).index)))
    selected = st.selectbox("Inspect a notable interval",candidates,
                            format_func=lambda end:f"{windows.loc[end,'Start']:%d %b %Y} → {end:%d %b %Y} · return {windows.loc[end,'Return']:+.1%} · dip {windows.loc[end,'Drawdown']:.1%}",
                            key="lens_selected_"+key+"_"+str(window))
    row = windows.loc[selected]
    first,last = pd.Timestamp(row.Start),pd.Timestamp(row.End)
    segment = frame.loc[first:last]
    detail = go.Figure(go.Scatter(x=segment.index,y=segment.Value/segment.Value.iloc[0]*100,
                                 mode="lines",name="Selected interval",line=dict(color="#3F7569",width=2.5)))
    detail.update_layout(yaxis_title="Rebased at interval start · 100")
    plot(detail,height=260,key="selected_interval_"+key)
    st.write(f"This interval returned {row['Return']:+.1%}; its deepest internal drawdown was {row['Drawdown']:.1%}. It {'exceeded' if bool(row['Over budget']) else 'stayed within'} the chosen {budget:.0%} historical drawdown budget.")
    st.caption("Notable intervals are selected retrospectively from this full sample. Meeting a budget here is not a safety rating or a limit on future losses.")
    st.button("Replay this interval end",key="replay_window_"+key,on_click=replay_callback,args=(int(frame.index.get_loc(last)),),
              help="Open the full-history Time Machine at this interval's end, with an equal-starting-weight comparison.")
    note = st.text_area("Window finding",max_chars=1000,key="window_note_"+key+"_"+str(window))
    record = native({"type":"rolling_window","settings":settings,"weights":dict(zip(result.prices.columns,weights)),
                     "start":str(first.date()),"end":str(last.date()),"window_observations":int(window),
                     "return":float(row.Return),"drawdown":float(row.Drawdown),"annualized_volatility":float(row.Volatility),
                     "budget":float(budget),"over_budget":bool(row["Over budget"]),"annotation":note,
                     "interpretation":"Retrospective overlapping window; not a future risk estimate or independent trial."})
    if st.button("Save window finding",key="save_window_"+key):
        save_callback(record)
        st.success("Interval finding saved to the evidence notebook.")
    st.download_button("Download this window finding",json.dumps(record,indent=2,allow_nan=False),"window_finding.json","application/json",on_click="ignore",key="window_record_"+key)
    st.download_button("Download all interval diagnostics",safe_csv(windows),"rolling_intervals.csv","text/csv",on_click="ignore",key="window_table_"+key)
