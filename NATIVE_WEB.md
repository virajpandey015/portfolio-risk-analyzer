# Fast Vercel edition

The normal entry page and workspace are native HTML/CSS/JavaScript. They do not import Stlite, download a Python interpreter, install Python packages, or request market data during homepage startup. Source modules are intentionally dependency-free; charts are SVG. No hosted fonts, analytics scripts or third-party UI bundles are needed.

The homepage content is present in the initial HTML and remains readable with JavaScript disabled. The sample candlestick motion control uses a small deferred module. Research and learning code load on demand, with same-origin prewarming on intentional hover/focus. The initial study uses a small fixed invented-price example packaged at build time. API calls happen only when a user requests market prices or AI functionality.

## Build and hosting

Install requirements-build.txt, then run python web/build.py. The build converts the original room PNG to WebP, hashes module/CSS/image filenames, rewrites related imports, and writes dist/performance-manifest.json with transfer-size evidence. Vercel serves dist as static content and runs only the Node price and AI endpoints. HTML revalidates; content-versioned assets have long-lived immutable caching. No Python function is on the homepage request path.

The source branch remains codex-deployments. A Git push alone does not prove which deployment or production alias is serving it. Verify exact commit and hostname after a deployment. The Vercel project originally served vercel-notebook-hosting; the collaborator's branch is not modified by this work.

## Research behavior

Overview, replay, case files, monthly/rolling diagnostics, chronological allocation trials, transfer experiments, current risk contributions/correlations, one-period shocks, joint block resampling, daily-price/holdings imports, strict research-workspace restore, evidence and report exports run in native code. Expensive resampling runs in a worker so it does not block page input.

The engine follows the Python reference for daily simple returns, self-financing trading fees on buys and sells, rebalance timing, sample volatility, geometric growth, daily risk-free conversion, signed empirical loss quantiles, fractional-tail expected shortfall and drawdown including starting capital. A cross-language regression checks 12 combinations of fees, policies and calendars. Native inputs reject missing price cells explicitly; the Python notebook can trim incomplete edges before validation. Price-provider loading trims edge dates to common complete history and rejects interior missing values.

Workspace JSON uses the original version-1 format and recomputes results. It rejects duplicate JSON keys and invalid/nonfinite inputs. ZIP exports are verified with Python's ZIP reader. Raw user text is escaped in HTML exports and displayed as text in chat. Company cards contain broad teaching labels, not current security research. Game timing is browser-reported and is not competitive anti-cheating.

The public workspace uses two top-level sections with independent session state and side navigation: Understanding retains the sample learning experience, while Upload portfolio opens the reviewed-holdings analysis. The importer reads CSV/TSV/TXT, local Excel workbooks and JSON position exports, infers common holdings columns, and lets the user correct the reviewed allocation. Up to 30 positions are analyzed using batched market requests or a matching user-supplied daily price file. Cash can be included as a constant-value holding. The first result view presents volatility and risk contributions at the applied weights, historical drawdown, per-asset measures and a simple hypothetical shock; the remaining research views are available in the portfolio sidebar. Native input limits are 30 assets and 240,000 price cells within the existing date and file bounds. Mixed quote currencies require a common-currency price table; the browser does not convert currencies automatically.

The separate /classic/ route retains the original full Python notebook and additional original workflow details, including its familiar presentation and controls. It is explicitly opt-in and still has a heavy runtime startup. No normal homepage or workspace navigation loads that route. Native and Python session states are separate; use a research-workspace download to move inputs between them. Native AI uses the server endpoint; never put an API key into browser Python.

## AI configuration

Set OPENAI_API_KEY and optionally OPENAI_MODEL in the Vercel project's server environment variables and redeploy. The default model is gpt-4.1-mini. These are not NEXT_PUBLIC variables and are never built into native assets. Streamlit secrets files do not configure the native Vercel endpoint.

The endpoint exposes only an enabled flag on GET. POST requires explicit consent and validates the character, input size and game allocation. It uses server-owned instructions, no tools, store=false, bounded output, timeout, no redirects, sanitized errors, per-session/process request counters and concurrency limits. Those counters are process-local and reset on restart; they are not durable authentication or a spending guarantee. Provider policies and project spending controls still apply. There are no fake live replies when disconnected.

## Performance verification

The browser workflow builds with Pillow, runs native unit tests and Playwright Chromium, checks desktop/mobile layouts, verifies a JavaScript-disabled homepage, exercises research/chat/game workflows, and rejects runtime/Wasm/package/CDN requests in normal navigation. Budgets cap initial CSS+shell gzip bytes and desktop/mobile image sizes. The full Python regression suite still runs separately, including cross-language arithmetic.

These tests demonstrate architecture and local browser behavior; localhost timing is not a promise about an arbitrary user's device or network. Network travel, uncached images, requested market data and AI generation take real time. Device-level visual review and real public-network measurements must be distinguished from the automated checks.

Resampling starts from the selected starting/latest allocation, restores the original target under rebalancing, and approximates future months with fixed 21-observation (252 calendar) or 30-observation (365 calendar) intervals. Native dark mode preserves a separate appearance preference; research data are not persisted in browser storage.

Before the optional idle-warmup refinement, the measured build payload was: initial homepage HTML + CSS + shell total 7,240 gzip bytes; desktop room art 88,922 bytes and mobile room art 27,622 bytes. Local Chromium checks confirmed a readable JavaScript-disabled homepage, no runtime/package/CDN requests in normal navigation, responsive mobile layout and functional research/chat/game flows. The user chose codex-deployments as the intended public source after a concurrent main deployment replaced the initial native release, but production branch tracking was not verified. The tested initial native build was manually promoted; later idle-warmup source changes remain a separate branch update until their deployment is verified. Public-browser verification is triggered by explicit updates to web/live-check.json, rather than polling production on every unrelated change.

After the homepage load, an idle task warms same-origin research modules and the local invented demo so the first notebook opening avoids extra download trips. It skips hidden tabs, Save-Data mode and reported 2G connections. It does not fetch markets, contact AI or block the initial homepage. A late demo response cannot replace an uploaded/restored study.

Current handoff: the user asked to stop hosting/performance setup changes and push the completed branch work. No automatic domain-assignment setting was changed. The initial native release passed an anonymous public-browser check (352 ms first contentful paint in one GitHub-runner session); later branch builds pass offline/native browser checks but should not be assumed published. The public check intentionally fails a build-revision mismatch if its requested branch build is not the live release.

Workspace quality-of-life update: research annotation drafts stay with their study/date/experiment in the current tab, including when changing views. Replay adds date jumping (first observation on/after a requested date), previous/next controls, pace selection, a deepest-drawdown shortcut, and aligned timeline export; note focus pauses playback. Evidence adds persistent filters, filtered JSON/index downloads, readable note previews and one-step undo of removal without exceeding the 12-record limit. No new runtime dependency or page is added. Refresh still clears session data.


The live layout now follows Varun’s rendered notebook: the green research sidebar holds price source, allocations, costs, dates and comparison; horizontal page links sit above a plain title and description. Mobile starts with controls closed behind the Research controls button. The homepage uses Varun’s “Portfolio Lab.” title and copy. His palette, signed rule-based analyst note, paper cards, dotted comparison series and three margin summaries are present in the native UI. The original animated cover and current research, AI and game routes remain available. The previous UI integration carried over styling details but retained the old page structure; it did not reproduce his layout.


## Applied study, sidebar drafts and pinned comparisons

Sidebar edits stay in this tab while navigating research and learning pages. A pending label distinguishes them from the applied study used by every chart, report, export and assistant context. Apply validates the complete candidate before replacing the active study; errors retain the previous results and draft. Reset discards only the unapplied edits. Loading a different study clears its sidebar draft. Drafts are session-only and are not saved as workspace inputs.

Overview can pin the applied allocation, then compare it with subsequent applied changes on the same dataset and observation range. Pinned weights and assumptions are copied; each mix retains its recorded rebalancing policy and fees, while ending values use a common current starting value and currency label. A changed observation range hides the comparison until the original range is restored or a new pin is made. Pins survive navigation, clear when another study is loaded, and are not restored from workspaces. Download the pinned comparison JSON before refreshing to retain its inputs and metrics. Results describe reconstructed history, not actual account performance, forecasts or an optimized mix.


Holdings import now detects comma, semicolon and tab separators and common header rows, decodes UTF-8/UTF-16 files, and reports all included-row issues before requesting prices. The user can correct symbols/amounts, explicitly exclude rows, combine duplicates, inspect normalized allocations (or defer share weights until aligned prices arrive), choose a common currency label, and download only validated symbol/amount columns. Table edits and pasted drafts remain session-only across navigation. Changing the review, request inputs, calendar, or selected file cancels or invalidates stale work; successful application remains atomic and never silently drops unavailable assets. CSV parsing rejects malformed quote placement instead of repairing a numeric field silently.


Native charts now support pointer/touch inspection and keyboard navigation through an observation slider or Arrow/Home/End on the plot. Readouts show the actual selected observation without changing research inputs, and a CSV download includes plotted values. Replay inspection/export stops at the current replay cursor, while its axes remain fixed to the full sample as disclosed. Axis labels adapt to small spans and large values. Chart bindings are scoped to their rendered element and use no external chart bundle. The native browser workflow now checks Chromium, Firefox and WebKit independently, retaining separate screenshot artifacts.


Offline HTML reports now format results, draw the value and drawdown comparisons inline, list starting/latest allocations and risk shares, retain escaped notes, and show applied assumptions. They open without JavaScript, package downloads, external fonts or network calls. Reports use the same selected-comparison reconstruction as Overview. Full numeric results and matching-dataset evidence remain in expandable details. A failed report download leaves workspace saving available, and the complete research pack captures its inputs before asynchronous preparation.


Data & report now shows descriptive input checks, including sample size, date spacing, historical tail weight and unusually large asset returns. Moves larger than 50% in magnitude are flagged without being corrected or removed; the first 100 are shown, all can be downloaded, and the first flagged date can open in Time Machine. These checks do not certify provider accuracy, price adjustments, completeness or future safety. Reports retain the same diagnostics with their numeric record.

Route navigation now resets the reading position and focuses the new heading when the user has not already focused another control. It does not steal focus from a message typed while assistant availability is loading. The skip link stays in the active view, table headers identify their columns, and the entire replay page is no longer a live region; explicit status messages and selected chart readouts remain available.


If a lazy view fails to load, the shell checks the current public build revision once. A valid newer revision offers a research-input download and an explicit reload action; it never reloads an active session automatically. The backup contains the applied study and research notes, not chats, saved findings, pinned comparisons or unapplied sidebar edits. Ordinary connectivity failures on the current revision keep the normal retry state instead of falsely asking for a version change.
