# Portfolio Lab collaboration

The shared production branch is main. Viraj and Codex work on viraj-work, and Varun and Claude work on varun-work. Before editing, fetch the current branches and merge the latest main into your own branch without discarding existing changes. Push your changes to your own branch. The Publish collaborator updates workflow combines both branches, checks the built website, and pushes the result to main for automatic production publishing. If a merge conflict or test failure blocks publication, resolve it before retrying the workflow. Do not force-push or change the repository default branch.

The primary public address is https://portfolio-notebook-lab.vercel.app/. Vercel production builds track main with automatic assignment of production domains. Verify the public alias targets the intended commit and that the public browser check succeeds before claiming a release. The current fast website lives in web/ with server endpoints in api/. Python UI changes affect the separately loaded /classic/ notebook, not the native homepage or workspace. Do not replace the native build with the old Streamlit startup.

Use pull requests for manual branch merges. The automated publication workflow is authorized to merge the two collaborators’ branches into main. Changes to the production branch settings need user authorization.

Run relevant regression checks: python -m pytest -q. The native web workflow also builds with requirements-build.txt, runs node --test tests/web-core.test.mjs, and tests the built site with Playwright. GitHub Actions provides Python 3.11/3.12 and native browser checks when local tools are unavailable. Distinguish local automated browser evidence from real public-network timings.

Normal homepage and workspace routes must remain free of browser Python, Wasm/package installation, third-party frontend bundles, and startup market-data requests. The original full notebook is separately loaded at /classic/. Server API keys belong only in Vercel environment variables; never ship credentials into browser assets or Python-in-browser configuration.

Keep historical reconstruction, synthetic demo data, hypothetical scenarios, learning-game results and actual account performance distinguished. Native research inputs and chats are session-only except for explicit downloads; only the appearance preference is stored in browser local storage.

Keep the public entry flow portfolio-first: Upload portfolio, Risk overview, and Stress scenarios are the primary navigation. Preserve secondary research tools behind Research tools. Holdings files are processed locally; fetch only reviewed tickers and dates. Risk snapshot contributions use the applied allocation, while historical paths and advanced replay explicitly distinguish modeled holdings drift. Preserve all included positions and reject unsupported or mixed-currency data unless the user supplies matching common-currency prices.
