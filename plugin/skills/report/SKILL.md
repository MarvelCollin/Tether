---
name: report
description: Show what Tether recorded for this project, such as pinned constraints, what compaction dropped, file reference checks and how much text Tether injected. Use when the user asks for the Tether report or status.
disable-model-invocation: true
allowed-tools: Bash(node:*)
---

Tether's report for this project:

!`node "${CLAUDE_PLUGIN_ROOT}/scripts/report.mjs" --project="${CLAUDE_PROJECT_DIR}" --data="${CLAUDE_PLUGIN_DATA}"`

Show the report to the user as it is. Do not add numbers that are not in it.
