# Portfolio Lab collaboration

The user requested a separate branch for Codex work. Use `codex-deployments` for changes made in this chat. The collaborator manages their own branch. Read the latest branch state before editing and preserve others' changes. Do not force-push or change the repository default branch.

The public Streamlit app at https://portfolio-notebook.streamlit.app/ currently deploys from `main`. Creating this branch does not create a preview website or switch the hosted source. A separate Streamlit deployment targeting `codex-deployments` has not been configured. Do not describe this branch's future commits as live unless hosting has been configured and verified.

Run the relevant regression checks before publishing code: `python -m pytest -q` with the repository development requirements. Existing GitHub Actions runs checks for branch pushes on Python 3.11 and 3.12. If local tools are unavailable, use GitHub Actions and report any browser or live-verification limitations.

Use pull requests to propose changes from this branch to `main`. Merge or change hosting only within the user's requested scope. Keep historical reconstruction, synthetic demo data, hypothetical scenarios, and actual account performance clearly distinguished.
