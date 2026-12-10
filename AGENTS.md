# Portfolio Lab collaboration

Use codex-deployments for changes made in this chat. The collaborator manages their own branch. Read the latest branch state before editing and preserve others' changes. Do not force-push or change the repository default branch.

The primary public address is https://portfolio-notebook-lab.vercel.app/. The user wants codex-deployments to control the public site while main stays separate. Production branch tracking was not confirmed: test pushes from codex-deployments were still classified as previews. A tested fast build was promoted manually. Automatic custom-domain assignment was not disabled, and the user asked to leave hosting configuration alone for now. The native performance edition is developed on codex-deployments. A branch push alone does not prove a production update. Verify the exact deployed commit and public alias after deployment, and do not describe an unverified build as live. The old Streamlit app is not the primary hosting target.

Use pull requests to propose branch merges. Do not merge into main or change production-branch settings without authorization in the conversation. A direct deployment must remain within the requested scope.

Run relevant regression checks: python -m pytest -q. The native web workflow also builds with requirements-build.txt, runs node --test tests/web-core.test.mjs, and tests the built site with Playwright. GitHub Actions provides Python 3.11/3.12 and native browser checks when local tools are unavailable. Distinguish local automated browser evidence from real public-network timings.

Normal homepage and workspace routes must remain free of browser Python, Wasm/package installation, third-party frontend bundles, and startup market-data requests. The original full notebook is separately loaded at /classic/. Server API keys belong only in Vercel environment variables; never ship credentials into browser assets or Python-in-browser configuration.

Keep historical reconstruction, synthetic demo data, hypothetical scenarios, learning-game results and actual account performance distinguished. Native research inputs and chats are session-only except for explicit downloads; only the appearance preference is stored in browser local storage.
