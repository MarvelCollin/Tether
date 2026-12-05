# Changelog

## 0.1.0 (unreleased)

- Claude Code plugin: constraint pins from your prompts (English and Indonesian), card shown when pins change and every 4th prompt, compaction summary instructions, measurement of pins the summary dropped, restore of pins and prompts after compaction.
- MCP tools `tether_recall` and `tether_pin`.
- Listed items (numbered or bulleted lines in a prompt) kept alongside pins; step anchors every 40 tool calls for long autonomous runs.
- Adaptive restore after compaction: only what the summary lost, one line when nothing is missing.
- Permanent pins per project (`tether_pin` promote and demote), recurring pins marked across sessions.
- File reference check and completion claim record on the final reply, both silent by default.
- Restore waits until the new summary has been measured; automatic supersession removed; stricter pin and listed-item extraction; sentence-level loss checks; wider secret redaction; locks for parallel hooks and MCP tools; `TETHER_PRECOMPACT`, `TETHER_RESTORE=off` and `TETHER_TOOLS` switches for ablations.
- Results of four experiment batches in `experiment/RESULTS.md`, including two that found no effect.
- Experiment harness, scenario `shop`, grader and protocol.
