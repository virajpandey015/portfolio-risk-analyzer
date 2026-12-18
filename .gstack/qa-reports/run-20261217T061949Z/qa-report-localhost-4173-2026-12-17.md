# QA report: Vercel build (localhost:4173), 2026-12-17

Driver: Claude built-in browser. Target: static `dist/` from `web/build.py`, branch varun-work at 5691bd8.
Pages: home, overview, replay, detective, tradeoff, risk, stress, import, data, assistant, game. Desktop, 375px mobile, dark mode, keyboard focus.
Not covered: `/classic/`, AI coach and live prices (Vercel server functions; `/api/coach` 404 locally is expected), Playwright suite.

## Health score
Baseline ~88 (Visual 92, UX 92, Content 97, Console 100 excluding expected /api 404, Links 100). After fixes: all found issues fixed.

## Issues
| ID | Title | Severity | Category | Status | Commit |
|---|---|---|---|---|---|
| ISSUE-001 | Sidebar tagline overlaps nav links on scroll | Medium | Visual | verified | 68f40c2 |
| ISSUE-002 | Scroll position carries across sections | Medium | UX | verified | 0d4352c |
| ISSUE-003 | ↗ external-link arrows on in-app links | Low | Content | verified | 88a80bb |
| ISSUE-004 | Chart axis labels at non-round values | Low | Visual | verified + regression test | 9533423 |
| ISSUE-005 | Homepage room controls don't look clickable | Low | UX | verified | 584b66a |

## Verification
Rebuilt, reloaded, re-checked each in browser. `node --test tests/web-core.test.mjs` 11/11 (new test fails on old code). `pytest tests/test_native_web.py` 15/15.
