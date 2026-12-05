# Security

## What Tether stores

Tether keeps a ledger per session with your prompts word for word, the constraints taken from them, the paths of files the agent edited, the test commands it ran, and the results of its checks. Ledgers live in the plugin's data directory (`~/.claude/plugins/data/<plugin id>/projects/`), or in `TETHER_HOME` when that is set, never inside your project. The 50 most recent ledgers per project are kept. Tether makes no network requests.

Prompts can contain secrets you pasted. Treat the data directory like your shell history. Delete it to remove everything Tether stored.

## Reporting a vulnerability

Open a private security advisory on the GitHub repository (Security tab, "Report a vulnerability"). Please do not open a public issue for a vulnerability.
