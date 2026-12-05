# Changelog

## 0.1.0 (unreleased)

- Claude Code plugin: constraint pins from your prompts (English and Indonesian), card shown when pins change and every 4th prompt, compaction summary instructions, measurement of pins the summary dropped, restore of pins and prompts after compaction or resume.
- MCP tools `tether_recall` and `tether_pin`.
- Listed items (numbered or bulleted lines in a prompt) kept alongside pins; step anchors every 40 tool calls for long autonomous runs.
- Adaptive restore after compaction: only what the summary lost, one line when nothing is missing.
- Permanent pins per project (`tether_pin` promote and demote), recurring pins marked across sessions.
- File reference check and completion claim record on the final reply, both silent by default.
- Results of two pre-registered experiments in `experiment/RESULTS.md`.
- Experiment harness, scenario `shop`, grader and protocol.
