# Agent team

Claude Code sub-agents in `.claude/agents/`, named `role-firstname`. Launch the project manager as the main session (`claude --agent pm-margaux`) and give it a request; it writes the batch brief and calls the others.

| Agent | Role | Writes |
|---|---|---|
| `pm-margaux` | batch brief (in the PR description), acceptance criteria, hand-off, follow-up | the brief |
| `dev-front-lea` | UI, content script, service worker, build scripts | code and tests |
| `qa-sami` | replays the criteria, adds missing tests, runs lint, Vitest, pack and smoke | tests only |
| `revue-victor` | review of the diff against `main` | nothing |
| `secu-ines` | security review: permissions, content-script validation, data leaving the browser | nothing |
| `doc-jules` | README, CHANGELOG, guides | docs |

All use the session's model. Only the project manager launches other agents; reviewers have no write tools.

**With what already existed** (checked 2026-12-02): the repo had no Claude Code agent, skill or hook, so no name clashes.

**Left to the founder**: merging into `main`, store publication (Chrome Web Store, Edge Add-ons), store and privacy texts, posts, any console or account, and any check that needs a real Dynamics 365 org — a session only reaches the demo mode.
