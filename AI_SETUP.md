> **Native Vercel deployment:** Configure OPENAI_API_KEY and optional OPENAI_MODEL as server environment variables in Vercel, then redeploy. The native assistant and game call /api/coach; Streamlit secrets do not configure that endpoint. Never expose a provider key in frontend code or browser Python. See [NATIVE_WEB.md](NATIVE_WEB.md) for the fast edition's operation and verification.

# AI studio and card challenge

AI features stay hidden on the website until accounts are on and `OPENAI_API_KEY` is set, because only signed-in people can use the AI. Before setting it, add OpenAI to `web/privacy.html` and set a spending limit in the OpenAI project. The AI studio and Portfolio game are separate Desk mode choices in the sidebar. They do not replace the research engine. Work is on codex-deployments; the public deployment still uses main until a separately authorized merge or hosting change.

## Connect live answers

The owner must configure a paid OpenAI API project with an available model. ChatGPT or Claude subscriptions do not supply this application's API credentials.

In the intended Streamlit deployment's Settings → Secrets, add:

```toml
OPENAI_API_KEY = "replace-with-your-server-key"
OPENAI_MODEL = "gpt-4.1-mini"
```

For local development, put those values in .streamlit/secrets.toml (already ignored) or server environment variables. Never commit the real file, put a key in frontend code, or ask visitors to paste a key. The model is owner-configurable; no custom provider URL is accepted. See the [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create) and [model documentation](https://developers.openai.com/api/docs/models/gpt-4.1-mini).

An absent connection is visibly labeled. No canned answer is presented as live AI. Test with one ordinary question after owner configuration; this branch's tests mock the provider, and no billable live verification was performed.

## Characters and voice

Eight session-customizable teaching characters have distinct default explanation depths and focus areas. Name, depth, and teaching style can be edited separately for each. They use the same model and accuracy standards; the depth slider is not an intelligence measurement, factual-access tier, or promise of reliability.

Each character has its own bounded session chat. New conversations can be started explicitly. The user must consent to provider processing before sending. An optional previewed summary contains source, dates, starting weights, settings and computed metrics; full prices, balance, uploaded files and research notes are not automatically attached. Earlier conversation text can still contain information from a previously attached study; start fresh when appropriate.

A Listen button uses browser speech synthesis after a click, with a Stop control. Character voice pitch varies, but available voices and sound depend on the browser/device; there is no promise of eight distinct installed voices. Some browsers use system speech services. No microphone input is collected and audio never autoplays. The original illustrated guide's fixed research notes remain distinct from this live AI feature.

## Game rules

A server-side random deal chooses ten distinct companies from a static 24-company teaching catalog. The user reveals three positions, or lets the server choose the remaining positions randomly. The clock starts on the third reveal and lasts 900 seconds. Rerenders, character changes and page navigation do not restart it; refresh clears the session.

The learner allocates an imaginary USD 10,000 across the three companies plus cash and writes a 40–8,000-character plan. All percentages must be finite, nonnegative and total 100%; zero allocations are allowed. Business labels are broad prompts, not current financial facts or live security data.

The timer runs in a one-second fragment without rerendering the editor. The learner submits explicitly; the app does not silently capture unsynced text or send a draft to a provider when the timer expires. Overtime submission is allowed as labeled practice. This is not an anti-cheating mechanism or a ranked competition. Save/download drafts deliberately; only the browser session retains them.

Submission locks the companies, allocations, plan, elapsed time and on-time status. Editing a character does not change the submission. Provider review requires a separate consent checkbox and button; failure retains the locked plan and permits manual retry. Feedback describes strengths, gaps, research questions and a revision task. It does not invent returns, recommend a winner, or score predicted performance. Feedback retains the character that actually generated it. A completed review is not regenerated on rerender. Download the round before dealing again.

## Operational limits and privacy

Requests go only to https://api.openai.com/v1/responses, server-side, with store=false, no tools, and a 1,800-token output cap. Context and message sizes are bounded; only the last twelve chat messages are sent. Provider errors are sanitized and credentials are never returned to widgets or included in downloads.

On the website, in-memory limits are 20 requests per signed-in person/hour (the older Python app counts per browser session), 100 per server process/hour, two concurrent requests, and a three-second per-session cooldown. Failed requests count. These limits reset on restart, do not span multiple replicas, and can be bypassed by new sessions up to the shared process limit; they are not persistent identity or a billing guarantee. Configure and monitor the provider project's spending controls before a public launch.

Disabling provider response storage does not promise zero retention; [provider data controls](https://platform.openai.com/docs/guides/your-data) still apply. Avoid including personal identifiers in messages and plans. User and provider text are treated as untrusted; context is a user-level data message, raw HTML is not rendered, and inline Markdown images are removed from model output.

## Validation

Run python -m pytest -q. Tests use deterministic random sources/clocks, hand-checked allocation and deadline cases, transport mocks, quota/concurrency checks, and Streamlit AppTest flows. No real credentials are needed. Browser voice behavior, device layout, live provider access and a separately hosted branch preview require manual verification; they were unavailable in this session.


Core research controls and character selection survive changing Desk mode. The last valid uploaded price CSV is retained in session memory so leaving research does not discard its data; returning to a CSV without an active uploader clearly labels the retained file and offers a Forget control. No extra copy is persisted to disk or attached to AI requests.
