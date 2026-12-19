# Portfolio Lab collaboration

Use viraj-work (formerly codex-deployments) as the shared live website branch. Both collaborators may push directly to it without a manual review or Publish/Promote step; pull the latest changes before starting. Other branches, including varun-work and main, remain separate until intentionally integrated. Read the latest branch state before editing and preserve others' changes. Do not force-push or change the repository default branch.

The primary public address is https://portfolio-notebook-lab.vercel.app/. On December 11, 2026 the user requested automatic publishing without per-update reviews, confirmed setting Production Branch Tracking to codex-deployments (since renamed viraj-work), and authorized re-enabling automatic custom-domain assignment. Vercel autoAssignCustomDomains=true was applied successfully. Successful production builds should update the public site automatically. Verify deployment target, exact commit and public alias when checking releases; a preview build alone does not prove publication. The current fast website lives in web/ with server endpoints in api/. Python UI changes affect the separately loaded /classic/ notebook, not the native homepage or workspace. Do not replace the native build with the old Streamlit startup.

Use pull requests to propose branch merges. Do not merge into main or change production-branch settings without authorization in the conversation. A direct deployment must remain within the requested scope.

Run relevant regression checks: python -m pytest -q. The native web workflow also builds with requirements-build.txt, runs node --test tests/web-core.test.mjs, and tests the built site with Playwright. GitHub Actions provides Python 3.11/3.12 and native browser checks when local tools are unavailable. Distinguish local automated browser evidence from real public-network timings.

Normal homepage and workspace routes must remain free of browser Python, Wasm/package installation, third-party frontend bundles, and startup market-data requests. The original full notebook is separately loaded at /classic/. Server API keys belong only in Vercel environment variables; never ship credentials into browser assets or Python-in-browser configuration.

Keep historical reconstruction, synthetic demo data, hypothetical scenarios, learning-game results and actual account performance distinguished. Native research inputs and chats are session-only except for explicit downloads; only the appearance preference is stored in browser local storage.
