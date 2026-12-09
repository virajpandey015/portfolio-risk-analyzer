"""Portable, validated research inputs. Saved files contain no executable objects."""
from datetime import datetime, timezone
from html import escape
import json
import math
import re
import numpy as np
import pandas as pd
import streamlit as st
from data import dataset_id
from risk import validate_prices, validate_weights, validate_settings
from reporting import native

LIMIT = 5 * 1024 * 1024
CURRENCIES = ("USD", "EUR", "GBP", "INR", "Units")


def _number(value, name, low, high):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not low <= value <= high:
        raise ValueError(f"{name} is outside the supported range.")
    return float(value)


def _text(value, name, maximum):
    if not isinstance(value, str) or len(value) > maximum:
        raise ValueError(f"{name} must be text of at most {maximum} characters.")
    try:
        value.encode("utf-8")
    except UnicodeError as exc:
        raise ValueError(f"{name} contains invalid Unicode text.") from exc
    if "\\x00" in value:
        raise ValueError(f"{name} contains a null character.")
    return value


def _date(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError("Workspace dates must use YYYY-MM-DD.")
    try:
        return pd.Timestamp(datetime.strptime(value, "%Y-%m-%d").date())
    except (ValueError, OverflowError) as exc:
        raise ValueError("A workspace date is invalid.") from exc


def _json_float(text):
    value = float(text)
    if not math.isfinite(value):
        raise ValueError("Nonfinite JSON numbers are not allowed.")
    return value


def _pairs(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise ValueError("Workspace JSON has duplicate keys.")
        out[key] = value
    return out


def load_workspace(raw):
    if not isinstance(raw, bytes) or not raw or len(raw) > LIMIT:
        raise ValueError("Choose a nonempty research workspace of at most 5 MB.")
    try:
        obj = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=_pairs, parse_float=_json_float,
                         parse_constant=lambda _: (_ for _ in ()).throw(ValueError("Nonfinite JSON numbers are not allowed.")))
    except (UnicodeError, json.JSONDecodeError, RecursionError) as exc:
        raise ValueError("This is not a readable UTF-8 research workspace JSON file.") from exc
    try:
        if not isinstance(obj, dict) or obj.get("format") != "portfolio-lab-workspace" or type(obj.get("version")) is not int or obj["version"] != 1:
            raise ValueError("Use a Portfolio Lab workspace file, not an analysis-results JSON export.")
        name = _text(obj["name"], "Study name", 80).strip() or "Untitled study"
        source = _text(obj["source_label"], "Source label", 1000)
        notes = _text(obj["notes"], "Research notes", 4000)
        settings = obj["settings"]
        if not isinstance(settings, dict):
            raise ValueError("Workspace settings must be an object.")
        ppy = settings["periods_per_year"]
        if type(ppy) is not int or ppy not in (252,365):
            raise ValueError("Choose a 252 or 365 observation calendar.")
        price_data = obj["prices"]
        columns, dates, rows = price_data["columns"], price_data["dates"], price_data["values"]
        if not isinstance(columns, list) or not 1 <= len(columns) <= 12 or not all(isinstance(c,str) for c in columns):
            raise ValueError("Workspace needs 1–12 named asset columns.")
        for column in columns:
            _text(column, "Asset name", 60)
        if not isinstance(dates,list) or not 31 <= len(dates) <= 20000 or not isinstance(rows,list) or len(rows) != len(dates):
            raise ValueError("Workspace needs 31–20,000 matching daily price rows.")
        for row in rows:
            if not isinstance(row,list) or len(row) != len(columns):
                raise ValueError("Every price row must match the asset columns.")
            for cell in row:
                if isinstance(cell,bool) or not isinstance(cell,(int,float)) or not math.isfinite(cell) or cell <= 0:
                    raise ValueError("Workspace prices must be positive finite numbers.")
        frame = pd.DataFrame(rows,index=pd.DatetimeIndex([_date(d) for d in dates],name="Date"),columns=columns)
        frame = validate_prices(frame,periods_per_year=ppy)
        allocations = obj["weights"]
        if not isinstance(allocations,list) or any(isinstance(v,bool) or not isinstance(v,(int,float)) for v in allocations):
            raise ValueError("Workspace allocations must be numeric weights.")
        weights = validate_weights(allocations,frame.columns)
        capital = _number(obj["starting_value"], "Starting value", 1, 1e12)
        currency = obj["currency"]
        if currency not in CURRENCIES:
            raise ValueError("Unknown currency label.")
        fee = _number(settings["cost_bps_per_dollar_traded"], "Trading costs", 0, 100)
        rf = _number(settings["annual_risk_free"], "Risk-free assumption", -.05, .30)
        confidence = _number(settings["loss_confidence"], "Loss confidence", .9, .99)
        if confidence not in (.9,.95,.99):
            raise ValueError("Use 90%, 95%, or 99% historical loss confidence.")
        policy = settings["rebalance"]
        validate_settings(policy,fee,ppy)
        first,last = _date(settings["analysis_start"]), _date(settings["analysis_end"])
        if first < frame.index[0] or last > frame.index[-1] or first >= last:
            raise ValueError("The analysis dates must fall within the saved prices.")
        validate_prices(frame.loc[first:last],periods_per_year=ppy)
        compare = obj.get("comparison_asset")
        if compare is not None and (not isinstance(compare,str) or compare not in frame.columns):
            raise ValueError("The comparison asset is not in the saved dataset.")
        return {"name":name,"prices":frame,"weights":weights.tolist(),"source":source,"notes":notes,
                "value":capital,"currency":currency,"comparison_asset":compare,
                "settings":{"periods_per_year":ppy,"rebalance":policy,"cost_bps_per_dollar_traded":fee,
                            "annual_risk_free":rf,"loss_confidence":confidence,
                            "analysis_start":str(first.date()),"analysis_end":str(last.date())}}
    except (KeyError,TypeError,IndexError,OverflowError) as exc:
        raise ValueError("Workspace fields are missing or have the wrong type.") from exc


def dump_workspace(prices, weights, settings, comparison_asset, name, notes):
    obj = native({"format":"portfolio-lab-workspace","version":1,"name":name,
                  "created_at_utc":datetime.now(timezone.utc).isoformat(),
                  "source_label":settings["source"],"prices":{"columns":list(prices.columns),
                    "dates":[str(d.date()) for d in prices.index],"values":prices.to_numpy().tolist()},
                  "weights":list(weights),"starting_value":settings["initial_value"],"currency":settings["currency"],
                  "settings":{k:settings[k] for k in ["periods_per_year","rebalance","cost_bps_per_dollar_traded",
                       "annual_risk_free","loss_confidence","analysis_start","analysis_end"]},
                  "comparison_asset":comparison_asset,"notes":notes})
    raw = json.dumps(obj,ensure_ascii=False,allow_nan=False,separators=(",",":")).encode("utf-8")
    load_workspace(raw)
    return raw


def apply_workspace(workspace, state):
    """Build all updates first; the callback applies only validated inputs."""
    settings, identity = workspace["settings"], dataset_id(workspace["prices"])
    updates = {"_restored_workspace":workspace, "source":"Saved workspace","notebook_open":True,
               "calendar":"Weekday markets · 252" if settings["periods_per_year"]==252 else "Every-day markets · 365",
               "allocation_units":"Percentages","currency_label":workspace["currency"],"starting_capital":workspace["value"],
               "rebalance":settings["rebalance"],"fee_bps":settings["cost_bps_per_dollar_traded"],
               "risk_free_percent":settings["annual_risk_free"]*100,"loss_confidence":settings["loss_confidence"],
               "comparison_asset":workspace["comparison_asset"],"_research_notes":workspace["notes"],"notes_editor":workspace["notes"],
               "study_name":workspace["name"],f"preset_{identity}":"Restored mix",
               f"range_{identity}":(pd.Timestamp(settings["analysis_start"]).date(),pd.Timestamp(settings["analysis_end"]).date()),
               "view":"Overview"}
    for i, weight in enumerate(workspace["weights"]):
        updates[f"holding_{identity}_Restored mix_Percentages_{i}_manual"] = float(weight*100)
    active = state.get("_active_replay")
    if active:
        updates["replay_play_"+active] = False
    state.update(updates)


def restore_panel(expanded=False):
    def restore():
        try:
            upload = st.session_state.get("workspace_upload")
            text = st.session_state.get("workspace_paste","")
            method = st.session_state.get("workspace_method","Upload JSON file")
            raw = upload.getvalue() if method=="Upload JSON file" and upload else text.encode("utf-8") if method=="Paste JSON text" else b""
            workspace = load_workspace(raw)
            apply_workspace(workspace,st.session_state)
            st.session_state["_workspace_status"] = ("success","Workspace restored. Check the source label, allocation, and assumptions below.")
        except ValueError as exc:
            st.session_state["_workspace_status"] = ("error",str(exc))
    with st.expander("Save & resume research",expanded=expanded):
        st.write("Open a downloaded workspace to resume its prices, mix, settings, and notes without contacting a price provider. Save your current workspace in Data & report.")
        st.caption("A workspace contains portfolio and price data. Share it deliberately. Source labels come from the file and do not certify price authenticity. Saved scenarios and bookmarks stay in their separate evidence downloads.")
        method = st.radio("Open a workspace by",["Upload JSON file","Paste JSON text"],horizontal=True,key="workspace_method")
        if method=="Upload JSON file":
            st.file_uploader("Research workspace JSON",type=["json"],key="workspace_upload")
        else:
            st.text_area("Paste workspace JSON",max_chars=LIMIT,height=120,key="workspace_paste")
        st.button("Restore workspace",on_click=restore,key="restore_workspace")
        status = st.session_state.pop("_workspace_status",None)
        if status:
            getattr(st,status[0])(status[1])


def study_card(result, weights, settings, name, notes):
    """Small offline summary with escaped user text; no external scripts or images."""
    metrics = result.metrics
    title = escape(name or "Untitled study")
    rows = "".join(f"<tr><td>{escape(str(asset))}</td><td>{float(weight):.1%}</td></tr>" for asset,weight in zip(result.prices.columns,weights))
    return (f'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>{title} · Portfolio Lab</title><style>body{{background:#F3EEE2;color:#273F38;font:17px/1.65 Georgia,serif;max-width:780px;margin:40px auto;padding:24px}}table{{width:100%;border-collapse:collapse}}td{{border-bottom:1px solid #CBBE9E;padding:8px}}pre{{white-space:pre-wrap;font:inherit}}small{{color:#596A60}}</style>'
            f'<body><small>PORTFOLIO LAB · STUDY CARD</small><h1>{title}</h1><p>{escape(settings["source"])}</p>'
            f'<p>{result.prices.index[0]:%d %b %Y} through {result.prices.index[-1]:%d %b %Y} · {escape(settings["currency"])}</p>'
            f'<p>The reconstructed mix returned <strong>{metrics["total_return"]:+.1%}</strong> over this sample. '
            f'Its deepest decline from a running peak was <strong>{metrics["max_drawdown"]:.1%}</strong>, and annualized volatility was <strong>{metrics["annualized_volatility"]:.1%}</strong>.</p>'
            f'<p>Starting value: {settings["initial_value"]:,.2f}. Rebalancing: {escape(settings["rebalance"])}. Costs: {settings["cost_bps_per_dollar_traded"]:g} bps per dollar traded.</p>'
            f'<table><thead><tr><th>Asset</th><th>Starting weight</th></tr></thead><tbody>{rows}</tbody></table>'
            f'<h2>My research notes</h2><pre>{escape(notes or "No notes recorded.")}</pre>'
            '<p>Historical reconstruction, not actual account performance or a forecast. Synthetic examples use invented data. This card is a summary; the research pack contains detailed assumptions and observations.</p></body></html>')


def save_panel(prices, result, weights, settings, compare):
    st.subheader("Keep this research")
    name = st.text_input("Study name",max_chars=80,value=st.session_state.get("study_name","My portfolio study"),key="study_name")
    notes = st.session_state.get("_research_notes","")
    st.caption("The workspace preserves prices, starting weights/value, calendar, analysis dates, comparison, rebalancing, costs, risk assumptions, and notes. It does not save login details or automatic provider access.")
    try:
        raw = dump_workspace(prices,weights,settings,compare,name,notes)
        stem = re.sub(r"[^A-Za-z0-9_-]+","_",name).strip("_")[:60] or "portfolio_study"
        left,right = st.columns(2)
        left.download_button("Save research workspace",raw,stem+".workspace.json","application/json",on_click="ignore",width="stretch")
        right.download_button("Download study card",study_card(result,weights,settings,name,notes),stem+".html","text/html",on_click="ignore",width="stretch")
        st.caption(f"Workspace size: {len(raw)/1024:,.0f} KB. Download before refreshing. Opening it restores inputs and recalculates results; the file's claimed results are never executed or trusted.")
    except ValueError as exc:
        st.info("Workspace cannot be saved: "+str(exc))
