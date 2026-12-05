"""Portable reports with escaped HTML, strict JSON, and spreadsheet-safe CSV text."""
from __future__ import annotations
from html import escape
from io import BytesIO
import json
from zipfile import ZipFile, ZIP_DEFLATED
import numpy as np
import pandas as pd
from risk import asset_statistics, drawdown


def safe_text(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def safe_csv(frame):
    frame = frame.copy()
    frame.columns = [safe_text(str(c)) for c in frame.columns]
    if frame.index.dtype == object:
        frame.index = frame.index.map(safe_text)
    frame.index.name = safe_text(frame.index.name) if frame.index.name else "Date"
    for col in frame.select_dtypes(include=["object", "string"]).columns:
        frame[col] = frame[col].map(safe_text)
    return frame.to_csv().encode("utf-8-sig")


def native(value):
    if isinstance(value, dict):
        return {str(k): native(v) for k, v in value.items()}
    if isinstance(value, (list, tuple, np.ndarray)):
        return [native(v) for v in value]
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (float, np.floating)):
        return float(value) if np.isfinite(value) else None
    if isinstance(value, (pd.Timestamp,)):
        return value.isoformat()
    return value


def report_bundle(result, settings, weights, comparison, comparison_label,
                  extra_tables=None, simulation_metadata=None):
    tables = {
        "adjusted_prices.csv": result.prices,
        "daily_results.csv": pd.concat([result.portfolio, comparison.rename(comparison_label),
                                          drawdown(result.portfolio).rename("Drawdown"),
                                          result.path.turnover, result.path.costs], axis=1),
        "allocation.csv": pd.DataFrame({"Starting weight": weights,
                                         "Latest weight": result.path.weights.iloc[-1]}, index=result.prices.columns),
        "risk_contributions.csv": result.current_contributions,
        "asset_statistics.csv": asset_statistics(result.asset_returns, result.periods_per_year),
    }
    tables.update(extra_tables or {})
    metadata = native({"version": "3.0", "source": settings["source"], "settings": settings,
                       "sample_start": result.prices.index[0], "sample_end": result.prices.index[-1],
                       "trimmed_dates": result.dropped_dates, "weights": dict(zip(result.prices.columns, weights)),
                       "latest_weights": result.path.weights.iloc[-1].to_dict(),
                       "metrics": result.metrics, "comparison": comparison_label,
                       "simulation": simulation_metadata,
                       "assumptions": ["No currency conversion; prices must be adjusted and in a common currency.",
                                       "Initial construction costs excluded; subsequent rebalancing charges buys and sells.",
                                       "Historical statistics and resampled scenarios do not predict future performance."]})
    encoded = json.dumps(metadata, indent=2, allow_nan=False)
    metrics = pd.Series(result.metrics, name="Value").to_frame()
    summary_table = metrics.to_html(escape=True, na_rep="Not defined", float_format=lambda x: f"{x:.6f}")
    allocation = tables["allocation.csv"].to_html(escape=True, float_format=lambda x: f"{x:.2%}")
    css = "body{font:16px/1.6 system-ui;max-width:1000px;margin:50px auto;padding:0 24px;color:#1b2438}h1{letter-spacing:-1px}table{border-collapse:collapse;width:100%;margin:20px 0}td,th{border-bottom:1px solid #ddd;padding:9px;text-align:left}small{color:#526078}pre{white-space:pre-wrap;background:#f3f4f8;padding:18px}"
    html = (f'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
            f'<title>Portfolio Lab research report</title><style>{css}</style><body><small>PORTFOLIO LAB · RESEARCH REPORT</small>'
            f'<h1>Portfolio risk, with the assumptions attached.</h1><p>Source: {escape(str(settings["source"]))}</p>'
            f'<p>Sample: {escape(str(result.prices.index[0].date()))} through {escape(str(result.prices.index[-1].date()))}. '
            f'{len(result.portfolio)} daily returns. Currency label: {escape(str(settings["currency"]))}.</p>'
            f'<h2>Allocation</h2>{allocation}<h2>Metric values</h2><p>Return, volatility, drawdown, and loss values are decimal fractions. Ratios are unitless.</p>{summary_table}'
            f'<h2>Reproducible settings and limitations</h2><pre>{escape(encoded)}</pre>'
            '<p>CSV files in this bundle provide the observations behind this report. Opening this HTML does not require a network connection. The archive contains your uploaded data if you used a CSV; share it deliberately.</p></body></html>')
    output = BytesIO()
    with ZipFile(output, "w", ZIP_DEFLATED) as archive:
        archive.writestr("report.html", html)
        archive.writestr("analysis.json", encoded)
        for name, frame in tables.items():
            archive.writestr(name, safe_csv(frame))
    return output.getvalue(), encoded, html
