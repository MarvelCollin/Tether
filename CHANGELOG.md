# Changelog

## 0.2.0 (unreleased)

- Scope: Tether now focuses on what the workspace cannot carry through compaction (`docs/design.md` D6e).
- Corrections: a prompt that corrects the agent is kept whole as a correction pin, measured and restored like other pins. Answers such as "No, not yet" or "No, looks good" are not corrections.
- Items for later: sentences such as "at the end, update the README" or "nanti kalau udah selesai" become open items (L ids), at most three per prompt. They are carried through compaction, listed in anchors, closed with `tether_pin` supersede and expire after 60 prompts. Standing rules stay pins, and things the user postpones themselves are not items. At Stop they are recorded, or reminded once per item with `TETHER_LATER=nudge`.
- Failing commands: failing shell commands are recorded with their first error line until they pass or go stale after 50 tool calls. Exits that are not errors (grep finding nothing, diff, empty output) are ignored, and leading `cd` steps, ANSI codes and test runner noise are removed. They are carried through compaction as tool output, never as the user's words. Three identical failures with no edit in between get one factual note (`TETHER_REPEATS=off` disables it).
- A one-line notice is shown to the user when an adaptive restore gives back items a compaction summary left out. It counts only what the restore carried (`TETHER_NOTICE=off` hides it).
- `/tether:report` lists corrections, items for later, failing commands, and what each compaction left out and what was given back.
- The thrash guard applies only to automatic compactions. Sentences limited to "now" or "not yet" are no longer pinned, and reported speech is not taken as a correction or an item for later.
- Redaction covers `docker login -p`, `sshpass -p`, `az login -p`, `redis-cli -a`, `htpasswd -b` and `*_KEY=` assignments.
- Lock: a `mkdir` that fails with EPERM, EACCES or EBUSY while another process releases the lock is retried instead of running unlocked. Release is retried, and a lock with no pid file older than one second is treated as abandoned.
- Restores drop whole lines that do not fit instead of cutting the last one, and count only lines they sent. The restore after a crowded compaction is capped at 2,500 characters and ten items for later, and one with no summary re-injects the open items in short form. `TETHER_RESTORE=full` is shown in `/tether:report` as a full restore.
- Failing commands: PowerShell location prefixes, `if ($?) { }`, `sudo`, quoted program paths, `git grep` and `git diff --exit-code` are handled, and the last command of a pipe decides whether exit 1 is quiet; `echo` after `&&` does not hide a quiet `diff`. Very long prompts are cut before redaction, and a private key cut off by that limit is still redacted.
- Redaction also covers `sqlcmd -P`, `aws configure set` secrets, `ConvertTo-SecureString` plain text and `net use /user:`. A lock counts as stale after 30 seconds, above the longest hook timeout.
- Pins Claude adds with `tether_pin` are listed under their own heading, not under the user's constraints. Questions, conditionals and approvals that mention a change ("If you broke something, tell me.") are not corrections. Redaction covers PGP key blocks, Azure account keys and Discord webhooks.
- Live delivery check in `experiment/results/live-0.2.0.md`.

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
