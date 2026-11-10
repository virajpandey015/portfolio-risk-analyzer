# Portfolio Risk Analyzer

A Python research dashboard for understanding how allocation affects portfolio risk. Built with Streamlit, NumPy, pandas, and Plotly. Runs immediately with clearly labeled synthetic data; supports your own CSV prices and optional Yahoo Finance downloads.

## Run locally

Use Python 3.11 or 3.12. The public deployment uses Python 3.12 and a pinned Streamlit release.

Public app: https://viraj-quant-lab.streamlit.app/

```bash
git clone https://github.com/virajpandey015/portfolio-risk-analyzer.git
cd portfolio-risk-analyzer
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
python -m pip install -r requirements.txt
streamlit run main.py
```

Open the local address printed by Streamlit. Demo data requires no network after installation. Market downloads need internet access and may be rate limited by the provider. No API key is required.

## What it does

- Guided example allocations, editable long-only weights, and optional proportional scaling to 100%.
- Plain-English summaries of capital growth, risk concentration, and comparison with equal weighting.
- Daily rebalancing or buy and hold.
- Growth of capital compared with equal weighting of the same assets.
- Annualized return and volatility, Sharpe ratio, drawdowns, daily historical VaR and expected shortfall.
- Correlation heatmap and Euler contributions to portfolio volatility.
- Rolling volatility, standalone asset comparisons, and starting-versus-ending allocation charts.
- Editable asset stress shocks and reproducible joint-asset block-bootstrap simulations, including simulated loss frequency.
- CSV price upload, optional adjusted market closes, JSON report, and exports for daily results, prices, asset statistics, and simulation bands.
- Input validation, sample-data warnings, methodology notes, and automated checks.

## CSV format

The first column must be `Date`, followed by 1–12 uniquely named assets. Supply positive **daily adjusted closing prices in a common currency**, not returns. At least 31 shared dates are required. The example below illustrates the format, not sufficient history:

```csv
Date,SPY,IEF
2024-01-02,460.10,92.30
2024-01-03,458.20,92.50
```

Download a complete example from the CSV upload sidebar or use `examples/synthetic_prices.csv`. Missing observations are dropped across all assets and the count is reported. Prices are never forward filled. Duplicate dates, invalid prices, and gaps longer than seven calendar days are rejected. This validates obvious problems, but cannot establish that uploaded data is correctly adjusted or has a complete exchange calendar.

## Math and assumptions

For daily simple asset returns `r`, daily rebalanced portfolio return is `r @ w`. Buy and hold compounds each asset separately from its starting allocation, allowing weights to drift. Both assume no fees, slippage, taxes, leverage, or external cash flows.

Annualized growth is `prod(1 + r) ** (252 / n) - 1`. Volatility is sample standard deviation (`ddof=1`) times `sqrt(252)`. Sharpe uses the arithmetic mean of daily excess returns over `(1 + annual_risk_free) ** (1/252) - 1`; it is undefined when volatility is effectively zero. Annualization assumes daily trading observations and 252 trading days per year.

Drawdown measures decline from the running peak, including initial capital. Historical VaR is the inverse empirical CDF of losses at the requested confidence. Expected shortfall averages exactly the worst `(1-confidence) * n` observations, using fractional weight at the boundary. Both are signed losses: a negative loss indicates a gain, rather than being silently clipped to zero. Dollar estimates use starting portfolio value.

With annualized sample covariance `C`, portfolio volatility is `sqrt(w.T @ C @ w)`. Asset volatility contribution is `w_i * (C @ w)_i / volatility`; contributions sum to portfolio volatility. These are target-weight contributions, including under buy and hold, not attribution of the drifting realized path. Correlation and risk share are undefined for constant-price assets or zero portfolio volatility, respectively.

The dashboard simulates 1,000 paths with fixed seed 42 using a circular block bootstrap of joint daily asset returns. Blocks have 1, 5 (default), or 21 trading days and may wrap from the end of history to the start. All assets share the same sampled indices, retaining observed cross-asset moves. Adjacent observations remain together within each block; long-range dependence and new regimes are not preserved. Daily rebalancing compounds target-weight daily returns, while buy and hold compounds separate asset holdings and allows weights to drift along each simulated path. Simulations start from the chosen allocation, not from the drifted endpoint of the historical portfolio.

The plotted 5th/50th/95th percentiles are pointwise bands, not pathwise confidence bounds. The displayed chance of a loss is the fraction of simulated paths ending below initial capital; it is not an estimated certainty about real future performance. All paths condition on the observed sample and ignore future regime changes, estimation uncertainty, trading costs, taxes, and currency effects. Stress scenarios are user assumptions, not historical event reconstructions.

Rolling volatility uses a trailing 21-, 63-, or 126-day sample standard deviation times `sqrt(252)`, with no look-ahead. The initial incomplete windows are omitted. Asset comparisons use exactly the same aligned observations as the portfolio. Allocation presets are illustrative mixes of invented demo assets, not investment recommendations. The optional scaling control divides entered weights by their sum; zero, negative, and nonfinite allocations are still rejected.

Data caveats: the synthetic fixture contains invented business-day observations, including dates that may be exchange holidays; it is never actual asset performance. Market mode requests `auto_adjust=True` via yfinance. Provider corrections, licensing restrictions, survivor bias, and unequal histories can affect research. No market benchmark, optimization, or predictive strategy is implied by the equal-weight comparison.

References: [NumPy quantile methods](https://numpy.org/doc/stable/reference/generated/numpy.quantile.html), [GARP worked risk measurement examples](https://www.garp.org/hubfs/Whitepapers/a1Z1W0000054xEpUAI.pdf), [Streamlit app testing](https://docs.streamlit.io/develop/api-reference/app-testing/st.testing.v1.apptest), [circular block bootstrap reference](https://arch.readthedocs.io/en/latest/bootstrap/generated/arch.bootstrap.CircularBlockBootstrap.html).

## Verify

```bash
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

Tests cover hand-calculated return paths and tail losses, first-day drawdowns, covariance decomposition, bad inputs, CSV round trips, deterministic bootstrap bands, joint-asset sampling, simulated buy-and-hold weight drift, rolling windows without look-ahead, mocked market downloads, allocation scaling, and Streamlit rendering and controls. GitHub Actions runs the suite on Python 3.11 and 3.12. Live market provider availability is not asserted in offline tests.

## Project map

| File | Purpose |
| --- | --- |
| `main.py` | Dashboard and exports |
| `risk.py` | Calculations independent of the UI |
| `data.py` | Data import and deterministic demo |
| `tests/` | Calculation, import, and application checks |
| `examples/` | Synthetic CSV for exploring the upload flow |

## Learn and extend

Start by comparing 100% Growth with an allocation that includes Bonds. Explain why capital weight differs from risk contribution. Then compare daily rebalancing with buy and hold. Investigate how estimates change with the sample period and confidence level before adding new models.

This implementation was developed with AI assistance. When presenting it, describe your own contributions accurately and make sure you can explain the calculations and limitations. A useful next contribution is a written experiment with your own question, results, and interpretation.

Educational research only; historical performance and simulated paths do not predict returns or bound losses.
