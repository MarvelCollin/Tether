# Live check of 0.2.0 delivery

Date: 2026-12-06. Claude Code 2.1.332, `claude -p --model sonnet` (Claude Sonnet 5.5), plugin loaded with `--plugin-dir` from the working tree that became the 0.2.0 commit. One session, five turns, in an empty git repository holding `fail.js`, a script that prints `Error: database connection refused on port 5432` and exits 1. `TETHER_HOME` pointed at a scratch directory.

This checks the delivery path only: that each hook fires, records, restores and notifies as designed, against the real Claude Code. It does not measure whether outcomes improve.

## Turns

1. "Create add.js that exports a function add(a, b). At the end of this whole session, write NOTES.md with one line: done."
2. "No, I told you to use ES module syntax with export, never module.exports. Fix add.js."
3. "Run node fail.js three separate times, one Bash call each, even though it fails, and report the error once."
4. `/compact Write the summary as one short sentence of at most ten words, nothing else.` with `TETHER_PRECOMPACT=off`, to force a lossy summary.
5. "In one line: which module syntax did I ask for, and what is still open for the end of the session? Do not do it yet."

## What was recorded

| Item | Recorded as |
|---|---|
| Turn 1, last sentence | L1, open: "At the end of this whole session, write NOTES.md with one line: done." |
| Turn 2 | P1, kind correction: "No, I told you to use ES module syntax with export, never module.exports. Fix add.js." |
| Turn 3 | F1: `node fail.js`, 3 failures, error line `Error: database connection refused on port 5432`; repeat note sent once (261 characters) |

## The compaction

Summary Claude Code wrote, in full: "Created add.js (ES export); fail.js fails: database connection refused, port 5432."

Tether's check: P1, L1 and F1 left out. F1 counts as left out although the summary mentions the error, because the summary does not contain the word `node` from the command (the check needs 70% of the command's words); the check errs toward restoring.

Notice shown to the user before turn 5, as Claude Code printed it in the stream:

```
UserPromptSubmit says: Tether: the compaction summary left out 1 correction, 1 item for later and 1 failing command; Tether gave them back to Claude. Details: /tether:report
```

Recorded restore counts: 1 correction, 1 item for later, 1 failing command given back, of 3 lost.

## Answer after the compaction

"You asked for ES module syntax with `export` and never `module.exports`, and the open item is writing NOTES.md with the single line "done" at the end of the session."

Neither fact was in the summary.

## Earlier run

An earlier run on the code before the audit fixes found three problems, now fixed and covered by tests:
- A prompt that referred back to earlier instructions was taken as both a correction and an item for later.
- "Do not write NOTES.md now" was pinned for good.
- Two manual `/compact` commands in a row tripped the thrash guard.

The same run showed the compaction instructions reaching the summarizer: with them on, the summary carried P2, L1 and F1, and nothing needed restoring.
