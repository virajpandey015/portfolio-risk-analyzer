> **Vercel edition:** The fast homepage and everyday workspace now use native HTML/CSS/JavaScript, with on-demand research and AI/game modules. The full Python notebook is retained at /classic/ as an optional compatibility view. See [NATIVE_WEB.md](NATIVE_WEB.md) for build, feature scope, performance checks and Vercel AI setup.

# Portfolio Lab

A small, auditable portfolio research app. Load adjusted daily prices, enter holdings, compare historical outcomes, investigate current risk, stress the allocation, and download the evidence behind the analysis.

**Public app:** https://portfolio-notebook-lab.vercel.app/

## Run

Use Python 3.11 or 3.12. The hosted app uses Python 3.12.

```bash
git clone https://github.com/virajpandey015/portfolio-risk-analyzer.git
cd portfolio-risk-analyzer
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
python -m pip install -r requirements.txt
streamlit run main.py
```

The default example contains **invented assets and synthetic prices**, not actual securities. Market mode fetches Yahoo adjusted closes via yfinance. It needs internet access, can be rate limited, and requires no API key. CSV and demo modes work offline after installation.

## Workflow

The restored learning-led homepage offers three main sections. Their sidebars expose related tools, and their data and progress remain separate in the browser session.

- **Understanding:** learn the concepts with sample prices, a getting-started guide, the original overview and analyst notes, Time Machine, Risk Detective, Tradeoff Lab, Risk & allocation, Stress lab, Data & report, AI studio and Portfolio game. Experiment with the sample allocation in Portfolio settings.
- **Upload portfolio:** upload and review your own holdings, then inspect the risk overview, stress scenarios, detailed research and downloadable reports. Your portfolio and the learning study keep their own settings, notes and data as you switch sections.
- **Story Mode:** explore six fictional financial goals through three decision chapters, unexpected expenses, revised targets or timelines, and comparative invented outcomes. Review a journal entry locally or explicitly consent to optional AI feedback on the choices and reflection.

### Everyday conveniences

- Direct portfolio import from the homepage; data-source shortcuts and a searchable glossary inside the notebook.
- Paste CSV text or upload a file, with a suggested header row that remains editable.
- One-click last-year, three-year, and all-history date ranges.
- Clear a pinned comparison without refreshing the session.
- Inspect the five roughest and strongest days with consistent starting-value dollar equivalents.
- Keep research notes across view changes and include them in the offline HTML/JSON research pack. Without accounts, notes are session-only, so download before refreshing.

### Features

- An original illustrated evening desk, warm paper-and-ink charts, gentle scene animation, and a notebook guide whose notes reflect the displayed analysis.
- Scene motion can be paused; system reduced-motion preferences are respected. Focus mode hides the artwork and guide. Page marks record only the views opened in this session.
- Compounded portfolio history, annualized geometric growth and volatility, drawdowns, Sharpe and Sortino ratios.
- Latest-weight volatility contributions, correlation, capital-versus-risk concentration, rolling risk, and standalone asset statistics.
- A pinned session-only baseline for comparing another allocation on the same dataset and selected dates.
- Historical daily VaR and expected shortfall, explicit per-asset shocks, and reproducible joint-asset circular block simulations.
- An offline research ZIP with escaped HTML, strict JSON settings, spreadsheet-safe CSVs, and matching saved scenario results.
- Clear provider failures: a failed refresh retains the last successful download with its correct source label, rather than replacing it with fake data.

## Import holdings from another site

Choose **Upload portfolio → Upload holdings** and drop a current positions CSV, TSV, TXT, Excel `.xlsx` workbook or JSON holdings export, or paste a copied table. JSON supports a positions array or an object containing a holdings/positions array. The importer recognizes common broker headers, share quantities, current values and allocation percentages, and handles unlabeled two-column lists. Check the column mapping and amount type, review each holding, and explicitly exclude summary or unsupported rows. Duplicate tickers are combined.

The native import supports up to 30 unique assets. It fetches adjusted daily prices in bounded batches for the selected historical range and aligns the observed dates across all priced assets. Values and weights determine the applied allocation; shares are valued at the latest common adjusted close. Uninvested cash labeled `Cash balance` can be included with value/weight data as a constant-value holding without modeled interest. For a provider error or unsupported symbol, **Use my own daily price history** accepts a matching daily price table while retaining the reviewed allocation. The file's securities must match the reviewed positions; cash is inserted automatically.

Only the selected ticker symbols and date range leave the browser when requesting prices. Raw exports, amounts, and position calculations stay in the session. Remove account numbers and personal details before uploading. The model uses a long-only applied allocation; PDF statements, images, broker credentials, transaction ledgers, shorts and automatic currency conversion are outside the importer. Mixed price currencies need a properly converted common-currency history. Historical reconstruction does not represent actual flows or performance of an account.

## CSV contract

First column: `Date` in `YYYY-MM-DD` format. Then 1–30 uniquely named assets in the native workspace (the classic Python notebook supports 1–12). Values must be positive, finite **adjusted closing prices already in a common currency**, not returns. Supply at least 31 complete price dates and at most 20,000 rows, 240,000 price cells and 5 MB.

```csv
Date,SPY,IEF
2024-01-02,460.10,92.30
2024-01-03,458.20,92.50
```

This snippet only illustrates the format; download a complete example from the sidebar or see `examples/synthetic_prices.csv`.

Incomplete rows at the beginning/end are trimmed to shared history and reported. Missing prices **inside** shared history are rejected: silently dropping these rows would turn multi-day changes into daily observations. Duplicate dates, intraday times, malformed field counts, nonnumeric prices, and obvious weekly/monthly inputs are rejected. Weekend observations require the every-day calendar. The 365 calendar requires weekend observations.

These guards do not certify exchange-calendar completeness. An absent CSV row cannot always be distinguished from a market holiday. The synthetic fixture uses business days and can include exchange holidays. Mixed-calendar securities require deliberate data preparation; there is no automatic forward filling.

## Calculation conventions

- Simple asset return: `P[t] / P[t-1] - 1`. Starting wealth precedes the first return.
- Buy and hold compounds separate holdings. Daily rebalancing occurs before every return after the first. Calendar-month rebalancing occurs before the first observed return of a new month, using only prior holdings.
- Costs are charged on both purchases and sales. A self-financing fixed-point calculation solves `cost = rate * sum(abs((wealth - cost) * target - holdings))`, then allocates net wealth to the target. Initial construction, taxes, FX, spread, and market impact beyond the chosen rate are excluded.
- Geometric annualization: `expm1(sum(log1p(returns)) * A/n)`, where `A` is 252 or 365. Volatility: sample standard deviation (`ddof=1`) times `sqrt(A)`. Short samples are flagged.
- Sharpe: arithmetic mean daily excess return over `(1 + annual_risk_free)**(1/A) - 1`, divided by daily sample volatility, times `sqrt(A)`. Sortino uses root-mean-square negative daily excess returns over **all** observations. Undefined ratios display as a dash.
- Drawdown includes starting capital. The worst episode shows its trough and whether it recovered within the sample.
- Historical VaR is the inverse empirical CDF of **signed losses**. Expected shortfall averages exactly the worst `(1-confidence)*n` losses with fractional boundary weighting. Negative loss estimates are gains. Historical dollar loss estimates use starting value and the historical portfolio series; scenario dollar impacts use the explicitly selected allocation/value basis.
- Euler volatility contributions use the full-sample covariance at **latest** asset weights. These describe modeled current exposure, not realized return attribution. Negative risk shares can represent hedges. Constant assets have undefined correlations.

## Simulation conventions

All assets share sampled row indices, preserving observed co-movement. Circular blocks have 1, 5, or 21 observations and can wrap from the end of history to its beginning. They retain dependence within the selected span, not long-range dependence or new regimes.

Paths start from the selected starting or latest holdings and corresponding value. Daily/monthly rebalancing restores the original target mix; buy and hold allows drift. Monthly simulations approximate future months with fixed 21-observation intervals for the 252 calendar or 30 for the 365 calendar. Costs use the same self-financing calculation as historical paths.

Seeds reproduce runs. Displayed 5th/50th/95th bands are pointwise sample quantiles, not bounds on whole paths. The losing-path fraction is a result of this resampling experiment, not a prediction of real-world loss probability. Changing holdings or relevant settings hides incompatible saved results and excludes them from reports.

## Verification

```bash
python -m pip install -r requirements-dev.txt
python -m pytest -q
python -m pip check
```

The regression suite covers independent hand calculations, rebalancing/fee timing, calendar validation, missing data, tail losses, drawdown recovery, joint simulations and drifting holdings, source identity, provider failures, all workspace views, invalid-input recovery, stale results, report integrity, and export escaping. GitHub Actions runs Python 3.11 and 3.12. Live provider availability is checked separately from offline tests.

See [AUDIT.md](AUDIT.md) for the audit findings, verification record, and remaining limits.

See [DESIGN.md](DESIGN.md) for visual direction, artwork provenance, and accessibility choices. The illustrated guide uses fixed, analysis-based notes. The separate optional AI studio provides live AI chat only after the owner connects a server-side provider.

## Structure

| File | Responsibility |
| --- | --- |
| `main.py` | Workspace navigation, settings, session state, orchestration |
| `risk.py` | Validated calculations and scenarios |
| `data.py` | CSV contract, source identity, market-data adapter |
| `presentation.py` | Visual styles, charts, safe text presentation |
| `reporting.py` | Portable reports, strict JSON, safe CSV exports |
| `tests/` | Calculation, ingestion, report, and UI regressions |

## Sources and limitations

Method references: [pandas fractional returns](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.pct_change.html), [circular block bootstrap](https://arch.readthedocs.io/en/latest/bootstrap/generated/arch.bootstrap.CircularBlockBootstrap.html), [GARP worked risk examples](https://www.garp.org/hubfs/Whitepapers/a1Z1W0000054xEpUAI.pdf), [Streamlit session state](https://docs.streamlit.io/develop/api-reference/caching-and-state/st.session_state).

This is educational research software, not a trading system or investment recommendation. Neither tests nor historical data guarantee correctness in every possible case, future market outcomes, or continuous hosting/provider availability. Accounts are off unless `ACCOUNTS_ON=true` is set for both the build and the server. Email sign-in also needs the steps in [EMAIL_SETUP.md](EMAIL_SETUP.md); with accounts off, refresh clears settings and comparisons and uploaded data stays in the running session. [web/privacy.html](web/privacy.html) lists what accounts keep; downloaded archives contain those data and should be shared deliberately.

Developed with AI assistance. When presenting the project, describe your own work accurately and understand the assumptions and calculations. A useful extension is an original written experiment comparing allocations and explaining the results.

## Separate price histories and policy comparisons

In **Upload portfolio → Upload holdings → Other ways to import → Combine separate price files**, review one CSV per asset, map the price columns, and preview the common calendar. The app keeps only dates available in every file and reports excluded rows, including gaps inside the shared range. Fetched histories use the same matching rule. Check **Data & report → Price alignment** to see the source coverage after applying the study.

In **Tradeoff Lab**, compare buy and hold, monthly, and daily rebalancing with the same starting portfolio and prices. The comparison shows trading volume, modeled charges, and the difference in ending value between charged and zero-fee paths.

In **Risk Detective → Return breakdown**, choose any observation range and inspect which holdings and costs explain the portfolio’s relative return. The paths carry in their existing holdings and are rebased to the same starting level for that period. Contributions sum to the return gap before rounding. **Risk & allocation** can also group individual dates by the applied comparison’s daily move, with matched portfolio results and an export of the groups.

## Portfolio Time Machine

Open **Time Machine** to replay two reconstructed allocations on identical dates and costs. Playback is opt-in, with pause, restart, observation scrubbing, and retrospective landmarks. Each timeline's card shows its value and drawdown at the selected observation; the drawdown bar is scaled to the deeper of the two worst dips and is not a forecast or safety rating. Daily dollar impacts reconcile to each portfolio's change, including trading costs.

Build a normalized alternative allocation, inspect where histories diverged, annotate a selected date, and save discoveries in the session notebook. **Stress this date** applies a hypothetical move to the two modeled allocations at the replay cursor. Download one discovery, the complete notebook, or both timelines. Discoveries for the active dataset are included in the research report settings. Refresh clears the session. Imported holdings and synthetic demos retain their existing limitations; replay is not actual account performance.

## Risk Detective

Open **Risk Detective** or use its Overview shortcut. Case files rank disjoint drawdown episodes retrospectively, including unrecovered dips. The waterfall and downloadable evidence reconcile asset and trading-cost contributions from peak to trough. These describe arithmetic contributions, not market news or economic causes. Equal-weight comparison is explicitly rebased at the case peak.

The chronological challenge shows earlier-period asset statistics, locks a normalized user allocation, drawdown budget, and hypothesis, then reveals a later-period comparison. Both later portfolios start fresh at the split with equal capital and their locked target weights. Initial construction is excluded; subsequent rebalancing costs apply. At least 10 observations are required in each period.

This is exploratory, not an independently unseen or certified out-of-sample test: users may already have seen later dates elsewhere and can repeat trials. Historical budget compliance is not a safety rating or future risk limit. There is no optimization or recommended allocation.

Save up to 12 cases/trials in the session evidence notebook. Records retain their own dataset and assumptions, can be downloaded as JSON, and matching-dataset records appear in report settings. Cases and trials can open their comparison in Time Machine. Time Machine starts at the original history date, so its path differs from a fresh-start later-period trial.

## Save and resume a research workspace

Use **Data & report → Save research workspace** to download the applied prices, allocation, comparison, assumptions, study notes, and saved findings for that study. **Offline HTML report** creates a readable copy of the analysis with charts and the numeric evidence. **Complete research pack** includes both files plus the aligned data and daily model results.

Reopen a workspace through **Upload portfolio → Upload holdings → Other ways to import → Saved research workspace**. The native site validates the file before changing the session and recalculates its results locally. Existing input-only workspaces still open. The limit is 10 MB, with at most 20,000 price dates, 30 assets and 240,000 price cells.

Restored findings keep their recorded dates, assumptions, and notes. Findings from the active study can reopen their price dates, return breakdown, or shock inputs. The active results always recalculate from inputs. If the tab cannot fit all restored findings, open the file in a fresh tab or keep the open findings and load just the research inputs. Workspace files can contain private portfolio data.

## Review and correct a holdings import

After a holdings table is read, open **Edit individual rows** to correct ticker and amount fields or include/exclude a position. A detected summary-row exclusion button can remove obvious totals with a deliberate click. Column mapping and number format are editable. Zero, invalid, or unsupported included positions need attention before applying.

Review the normalized allocation and total (if supplied as values), inspect any mapped exchange-qualified ticker, and confirm the common currency. Shares remain unweighted until common-date prices are available. The preview reports excluded rows and repeated tickers. You can download a cleaned holdings CSV from the editor. **Analyze portfolio risk** applies the validated portfolio after the price request succeeds; **Analyze with supplied prices** provides the local fallback. Failed or superseded imports keep the last applied study.

## Calm room and notebook appearance

The branch uses softer ivory surfaces, muted green accents, quieter table and chart framing, rounded controls, and more consistent spacing. Metrics and charts do not animate into place on every calculation update. Navigation and focus outlines remain native, and reduced-motion preferences disable decorative animation.

The native homepage retains the animated, sample-derived candlestick backdrop and its motion control. The landing page restores the earlier research examples and learning-oriented tool explanations, with entry links to Understanding, Upload portfolio and Story Mode. System reduced-motion preferences are respected. The original illustrated window remains available in the classic Python notebook.

## Homepage research paths

The homepage carries a live lab card: a stocks/bonds slider replays the invented demo through the same engine as the notebook (`web/home-lab.mjs`, loaded after first paint; a static snapshot shows without JavaScript and is checked by `tests/web-core.test.mjs`). It also includes the three-step upload-to-risk workflow, a short explanation of the primary tools, and an FAQ.

### Consistency Lens
Inside Risk Detective, the Consistency lens shows a monthly return calendar and rolling-window evidence. Monthly cells compound available daily portfolio returns, including modeled rebalancing costs; missing months remain blank and sample-edge months may be partial. Calendar completeness is not certified.

Rolling windows slice the existing reconstructed path and retain its holdings drift and modeled fees. They do not restart investments. Each window measures return, annualized daily volatility, and drawdown from its own running peak (including its starting value). Choose a window length and a drawdown budget, inspect notable intervals, replay an interval end in Time Machine, and save annotated findings to the evidence notebook or download JSON/CSV evidence. Reports include saved findings for the current dataset.

Intervals overlap and are selected retrospectively. Counts are descriptive sample evidence, not independent trials, probabilities, forecasts, or future loss limits.


### Tradeoff Lab and searchable evidence
Risk Detective's Tradeoff lab moves an explicit fraction of starting capital from one existing asset to another, preserving the other allocations. It reconstructs the experiment over the same dates with the same capital, rebalance policy, fees, risk-free rate, confidence, and calendar. Compare return, drawdown, volatility, ending value, nominal modeled rebalance costs, the wealth path, and the experiment-minus-original value gap. This does not model a live-account trade today or initial purchase costs.

The rough-day diagnostic selects the original path's lowest 5% of daily returns (rounded up, deterministic ties) and inspects the experiment on those same dates. Such dates may be positive in a rising sample. Counts and average daily return differences are retrospective diagnostics, not protection claims or probabilities. No optimized allocation or combined winner score is produced.

Save the allocation experiment with its inputs and findings, replay the two allocations in Time Machine, and download comparison paths, rough-day evidence, or the complete experiment. The evidence notebook now searches complete saved records, filters by finding type or dataset, supports removing individual findings, and exports both filtered JSON and a CSV index. All 12 session findings keep their own assumptions; matching datasets alone does not make records directly comparable.


The comparison also shows both drawdown paths, the longest consecutive stretch behind the original (in observations, excluding the shared start), observations ahead, and the lowest relative wealth gap. Relative gap means experiment wealth / original wealth minus one and is distinct from drawdown. Replay checkpoints include the last observation and the lowest/highest nominal wealth-gap dates; these extrema are identified retrospectively.


## AI studio and portfolio card game

Use the sidebar's **Desk mode** to open **AI studio** or **Portfolio game**, even without loaded market data. The studio offers eight editable teaching characters with separate conversations, optional previewed research-summary context, and click-to-listen browser speech. Different explanation depths share the same model and accuracy standard.

In the game, reveal three of ten randomly dealt company cards, allocate an imaginary $10,000 including optional cash, and write a plan against a 15-minute countdown. Lock the plan, then ask the selected AI character for strengths, gaps, and a revision task. Overtime is labeled practice. There are no trades, quotes, predicted performance scores, or automatic winners.

Live answers require signing in, an owner-managed OpenAI API connection and explicit user consent before messages or submitted plans are sent. Disconnected features say so clearly. Chats and customizations are session-only. Drafts and rounds are too, unless accounts are on and you save them. See [AI_SETUP.md](AI_SETUP.md) for setup, privacy, quotas, timer rules, and verification limits.


## Shared live website and collaborator updates

The public website is https://portfolio-notebook-lab.vercel.app/. Viraj and Codex push to `viraj-work`; Varun and Claude push to `varun-work`. Pull and merge the latest `main` into your working branch before editing. On either push, GitHub automatically combines the current branches, builds and tests the website, and updates `main`. Vercel publishes the successful production build to the public URL. The Public Vercel browser check verifies the published revision.

If GitHub reports conflicting edits or failed tests, resolve the failure and push again. The workflow also checks for outstanding updates every 30 minutes. Work in `web/` for the fast public interface and `api/` for server endpoints. Python interface changes appear in the optional `/classic/` notebook.

Varun’s earlier paper-card design, sans-serif section labels and numbers, calmer button interactions, readable dark-mode controls/tables/charts, true minus and currency formatting, mobile navigation and metric layout, and fixed-frame replay are integrated into the native website. The original Python presentation and replay improvements are retained in the full notebook, alongside the newer research, import, AI and game tools. Analyst notes are calculated from study data; they are not AI responses or advice.
