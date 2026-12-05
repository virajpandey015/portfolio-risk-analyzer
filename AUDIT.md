# Research edition 3.0 audit

## Scope

Trace the user story from price source and holdings to validated returns, historical analysis, current allocation risk, scenarios, and downloadable evidence. Redesign the workspace without changing hosting platforms or requiring a paid service. The public app remains on Streamlit Community Cloud.

## Findings and resolutions

| Finding | Evidence / impact | Resolution |
| --- | --- | --- |
| Weekly prices accepted as daily | A 40-row weekly fixture passed old validation; multiplying daily volatility by sqrt(252) could be misleading. | Reject sparse frequency and mismatched weekday/every-day calendars; expose annualization assumptions. |
| Interior missing prices silently dropped | A missing price at row 10 was removed before percentage change, combining adjacent moves into one purported daily observation. | Reject interior gaps. Only incomplete edges are trimmed to shared history. |
| Starting exposure mixed with current risk | Buy-and-hold weights drift, while earlier scenario defaults and risk cards used original weights. | Show latest-weight risk, explicit starting/latest shock basis, and basis-specific dollar values. |
| Simulation rebalancing target ambiguous | Starting from latest holdings must not silently make those drifted weights the new target mix. | Separate initial simulated holdings from the original rebalancing targets and test both. |
| Cost assumptions missing | Daily rebalanced portfolios were shown without any way to explore trading costs. | Optional explicit per-dollar fees; calendar-month policy; self-financing fee accounting; no initial construction fee. |
| All tabs eagerly computed | Simulations ran during ordinary dashboard updates, whether visible or requested. | Lazy workspace views and an explicit Run simulation form. |
| Stale scenario risk | Saved results could survive holdings or assumption changes without being tied to their input context. | Dataset content identities, input fingerprints, stale-result hiding, and report inclusion checks. |
| Weak research workflow | Large metric blocks, dense long tabs, little emphasis on the data or comparison question. | Four focused views; main chart before supporting notes; holdings in percentages or values; date range and comparison selection; session-only pinned baseline. |
| Fragile CSV shape | Permissive parsing could hide malformed row widths or leave vague errors. | Validate exact field counts, ISO dates, normalized headers, row/asset/size limits, duplicates, finite positive prices. |
| Provider errors discarded useful state | Clearing data on a failed refresh removed the working analysis. | Keep and label the last successful download; display a clear failure and its source/fetch time. |
| Reports lacked portable evidence | Separate downloads were difficult to interpret/reproduce. | Offline HTML/JSON/CSV archive containing settings, prices, returns, allocations, risks, and valid scenario outputs. |
| Unsafe export text / undefined values | Asset names can contain HTML or spreadsheet formula prefixes; flat returns can create undefined statistics. | Escape HTML, neutralize formula text in CSVs, serialize strict JSON, display undefined ratios/correlations explicitly. |
| Sparse regression coverage | Earlier tests mostly covered nominal engine paths and rendering. | Expanded calculation, malformed input, state lifecycle, zero-volatility, failed-provider, export, and simulation regressions. |

## Verification record

- Automated suite: recorded in the final change and GitHub Actions results, running Python 3.11 and 3.12.
- Dependency consistency: `pip check` reports no broken requirements in the verified local Python 3.12 environment.
- Local browser: all four views; explicit simulation execution; real browser download of a research ZIP and archive integrity check; valid example CSV upload.
- Responsive check: a 390px-wide phone viewport rendered with document width equal to viewport width (no document-level horizontal overflow). Temporary viewport overrides were reset.
- Market adapter: fetched adjusted daily SPY, QQQ, IEF, and GLD prices for 2024; 252 aligned price rows / 251 return observations; monthly rebalancing and 10 bps cost analysis produced finite output. This confirms a working request at verification time, not guaranteed provider uptime.
- Numerical fixtures: two-asset returns, first-day loss/recovery, fractional expected-shortfall tail, portfolio risk decomposition, independent calendar-month trade timing, actual-trade fee accounting, sample-block dependence, and initial-versus-target simulation weights.

## Explicit remaining limits

- Free hosting can sleep after inactivity; waking is a hosting behavior, not a calculation failure.
- Yahoo data availability, adjustment correctness, licensing, and rate limits are external dependencies. A failed load is surfaced rather than replaced with synthetic market results.
- Daily-frequency guards are not a full exchange calendar. Dates absent entirely from a CSV may be legitimate market holidays or omissions; manual data quality review remains necessary.
- No FX conversion, intraday risk, leverage, short selling, derivatives, deposits/withdrawals, taxes, or durable accounts/storage.
- Monthly simulation uses fixed observation intervals, whereas historical monthly rebalancing uses calendar-month changes. The approximation is visible in the UI and report documentation.
- Sample covariance and resampling condition on observed history. They do not predict unseen events or establish future loss probabilities.
- Automated tests and browser checks reduce known risk; they cannot prove a financial research app is free of all defects.
