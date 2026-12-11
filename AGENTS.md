# Portfolio Lab collaboration

Use codex-deployments for changes made in this chat. The collaborator manages their own branch. Read the latest branch state before editing and preserve others' changes. Do not force-push or change the repository default branch.

The primary public address is https://portfolio-notebook-lab.vercel.app/. The user wants the tested codex-deployments release live while main and the collaborator's branch remain separate. On December 10, 2026 the user explicitly approved disabling automatic custom-domain assignment, and the Vercel setting autoAssignCustomDomains=false was applied successfully. Pushes still create builds; an explicit Publish/Promote operation chooses which tested release replaces the public site. Do not re-enable automatic replacement without a user request. Verify the exact deployed commit and public alias after publishing. Production branch tracking itself remains unconfirmed; do not assume a branch push is live. The old Streamlit app is not the primary hosting target.

Use pull requests to propose branch merges. Do not merge into main or change production-branch settings without authorization in the conversation. A direct deployment must remain within the requested scope.

Run relevant regression checks: python -m pytest -q. The native web workflow also builds with requirements-build.txt, runs node --test tests/web-core.test.mjs, and tests the built site with Playwright. GitHub Actions provides Python 3.11/3.12 and native browser checks when local tools are unavailable. Distinguish local automated browser evidence from real public-network timings.

Normal homepage and workspace routes must remain free of browser Python, Wasm/package installation, third-party frontend bundles, and startup market-data requests. The original full notebook is separately loaded at /classic/. Server API keys belong only in Vercel environment variables; never ship credentials into browser assets or Python-in-browser configuration.

Keep historical reconstruction, synthetic demo data, hypothetical scenarios, learning-game results and actual account performance distinguished. Native research inputs and chats are session-only except for explicit downloads; only the appearance preference is stored in browser local storage.
