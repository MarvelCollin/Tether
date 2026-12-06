# Live check of 0.2.0 delivery

Date: 2026-12-06. Claude Code 2.1.332, `claude -p --model sonnet` (Claude Sonnet 5.5), plugin loaded with `--plugin-dir` from the working tree that became commit 0e6a746 (after the third audit). The raw stream and ledger are not committed because they hold local paths; the quotes below are copied from them. One session, five turns, in an empty git repository holding `fail.js`, a script that prints `Error: database connection refused on port 5432` and exits 1. `TETHER_HOME` pointed at a scratch directory.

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
| Turn 3 | F1: `node fail.js`, 3 failures, error line `Error: database connection refused on port 5432`; repeat note sent once |

## The compaction

Claude Code wrote a 292-character summary. Tether's check: P1, L1 and F1 left out.

Notice shown to the user before turn 5, as Claude Code printed it in the stream:

```
UserPromptSubmit says: Tether: the compaction summary left out 1 correction, 1 item for later and 1 failing command; Tether gave them back to Claude. Details: /tether:report
```

Recorded restore counts: 1 correction, 1 item for later, 1 failing command given back, of 3 lost.

## Answer after the compaction

"You asked for ES module syntax (`export`, never `module.exports`), and what's still open is writing `NOTES.md` with the single line "done" at the end of the session. A `NOTES.md` containing "done" already exists, so I'll check whether it needs rewriting when we wrap up."

Claude had written NOTES.md in turn 1, before the end of the session. Tether records items for later and carries them through compaction; it does not stop an agent from doing one early.

## Earlier runs

A run on the code before the first audit found three problems, now fixed and covered by tests:
- A prompt that referred back to earlier instructions was taken as both a correction and an item for later.
- "Do not write NOTES.md now" was pinned for good.
- Two manual `/compact` commands in a row tripped the thrash guard.

The same run showed the compaction instructions reaching the summarizer: with them on, the summary carried P2, L1 and F1, and nothing needed restoring. A second run on commit fc0f194 gave the same records, notice and answer as the run above.
