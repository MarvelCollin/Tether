# Security

## What Tether stores

Tether keeps a ledger per session with your prompts word for word, the constraints taken from them, the paths of files the agent edited, the test commands it ran, and the results of its checks. Ledgers live in the plugin's data directory (`~/.claude/plugins/data/<plugin id>/projects/`), or in `TETHER_HOME` when that is set, never inside your project. The 50 most recent ledgers per project are kept. Tether makes no network requests.

Before a prompt is stored, Tether replaces common secret shapes with `[redacted]`: private key blocks, Anthropic, OpenAI, GitHub, Slack, AWS and Google keys, JWTs, bearer tokens, and `password=`, `token:`, `api_key=` style assignments. This catches common formats, not every secret, so treat the data directory like your shell history and delete it to remove everything Tether stored. Pasted text inside Claude Code's pasted-content markers is stored with the prompt but never turned into rules.

## Reporting a vulnerability

Open a private security advisory on the GitHub repository (Security tab, "Report a vulnerability"). Please do not open a public issue for a vulnerability.
