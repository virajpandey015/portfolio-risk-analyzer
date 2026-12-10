"""Searchable session evidence, preserving each finding's own assumptions."""
import json
import pandas as pd
import streamlit as st
from reporting import safe_csv

TYPES = {"drawdown_case":"Drawdown case","chronological_trial":"Allocation trial",
         "rolling_window":"Window finding","allocation_transfer":"Allocation experiment"}


def evidence_rows(records):
    rows = []
    for i,record in enumerate(records):
        kind = record.get("type","")
        settings = record.get("settings",{})
        date = record.get("trough") if kind == "drawdown_case" else (
            record.get("split_date") if kind == "chronological_trial" else record.get("end",settings.get("analysis_end","")))
        rows.append({"Finding":i+1,"Type":TYPES.get(kind,"Saved finding"),"Date":date or "",
                     "Source":settings.get("source","Unknown"),"Dataset":settings.get("dataset_id",""),
                     "Policy":settings.get("rebalance",""),"Annotation":record.get("annotation","")})
    return pd.DataFrame(rows,columns=["Finding","Type","Date","Source","Dataset","Policy","Annotation"])


def filter_evidence(records, query="", kind="All findings", dataset_id=None):
    selected = []
    query = query.strip().casefold()
    for i,record in enumerate(records):
        if kind != "All findings" and TYPES.get(record.get("type"),"Saved finding") != kind:
            continue
        if dataset_id is not None and record.get("settings",{}).get("dataset_id") != dataset_id:
            continue
        # Search the complete saved evidence, including assets, dates, and notes.
        if query and query not in json.dumps(record,ensure_ascii=False,sort_keys=True).casefold():
            continue
        selected.append((i,record))
    return selected


def _remove(index):
    records = list(st.session_state.get("_detective_cases",[]))
    if 0 <= index < len(records):
        records.pop(index)
        st.session_state["_detective_cases"] = records


def render_notebook(settings):
    st.subheader("Evidence notebook")
    records = st.session_state.get("_detective_cases",[])
    st.caption("Up to 12 findings remain in this session; the oldest is replaced when you save another. Download before refreshing. Each finding keeps its own source, dates, allocation, and assumptions.")
    if not records:
        st.info("Save a case, trial, interval, or allocation experiment to begin.")
        return
    l,r = st.columns([2,1])
    query = l.text_input("Search saved evidence",placeholder="Asset, date, note, or assumption",key="evidence_search")
    kinds = ["All findings"]+[label for kind,label in TYPES.items() if any(x.get("type")==kind for x in records)]
    kind = r.selectbox("Finding type",kinds,key="evidence_kind")
    current_only = st.checkbox("Only this dataset",value=False,key="evidence_current_dataset")
    selected = filter_evidence(records,query,kind,settings["dataset_id"] if current_only else None)
    st.caption(f"Showing {len(selected)} of {len(records)} saved findings. A shared dataset does not imply shared dates, allocations, or policies; inspect each record before comparing.")
    if not selected:
        st.info("No findings match these filters.")
    else:
        for index,record in selected:
            row = evidence_rows([record]).iloc[0]
            with st.expander(f"{index+1}. {row['Type']} · {row['Date']}"):
                st.text(record.get("annotation") or "No annotation")
                st.caption(record.get("settings",{}).get("source","Unknown source"))
                st.json(record,expanded=False)
                st.button("Remove this finding",key="remove_evidence_"+str(index),on_click=_remove,args=(index,))
        filtered = [record for _,record in selected]
        st.download_button("Download filtered evidence · JSON",json.dumps(filtered,indent=2,allow_nan=False),
                            "filtered_evidence.json","application/json",on_click="ignore",key="filtered_evidence_json")
        st.download_button("Download findings index · CSV",safe_csv(evidence_rows(filtered)),
                            "findings_index.csv","text/csv",on_click="ignore",key="evidence_index_csv")
    st.download_button("Download complete evidence notebook",json.dumps(records,indent=2,allow_nan=False),
                        "risk_detective_notebook.json","application/json",on_click="ignore",key="all_evidence_json")
