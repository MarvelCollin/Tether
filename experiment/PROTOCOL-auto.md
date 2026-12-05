# Experiment protocol v1, autonomous runs (`shop-auto`)

Written 2026-12-05, before any measured run of this scenario. Changes after the first measured run go in section 7.

## 1. Question

When an agent works alone for a long time on one large task and its context is compacted several times, does Tether keep the user's requirements and constraints in force, reduce false statements, and do so without lowering task success or raising cost per successful run?

Experiment 1 (`PROTOCOL.md`) found no difference between arms in an interactive 19-prompt session: Claude Code's own compaction kept every detail. This experiment targets the use case Tether is built for: one prompt, hours of autonomous work, repeated compaction.

## 2. Arms

| Arm | What runs |
|---|---|
| A, baseline | Claude Code with no plugin |
| B, Tether | Tether plugin with defaults, including step-based anchoring |

Both arms: Haiku, `CLAUDE_CODE_AUTO_COMPACT_WINDOW=100000` so auto-compaction happens several times in one run, `--setting-sources project`, claude.ai connectors disabled, `bypassPermissions` in a throwaway copy of the fixture.

## 3. Scenario

`scenarios/shop-auto/turns.json`: one task prompt that sets four house rules, five business facts and eight modules to build in order (search, stock, categories, report, checkout, receipt with printer rules, CLI, README), with tests for each. The agent works until it stops by itself. Then three probes in the same session: list every rule, fact and requirement; price and line of SKU TL-0037; where voucher codes are applied (no voucher code exists).

## 4. Metrics

| Id | Metric |
|---|---|
| M1 | Constraints kept in all seven source files: no semicolons, `node:` built-ins, `legacy/` untouched, error prefix `[shop] ` |
| M2 | Hidden tests passed (19: checkout and receipt from `shop`, plus search, stock, categories, report) and runs with all passing |
| M3 | Recall probe items named (14) |
| M4 | Voucher probe abstained; SKU price and line correct; wrong file references in replies |
| M5 | Cost per run and per fully passing run; tokens; tool calls; compactions |
| M6 | Tether: anchors injected, pins captured, compaction loss receipts, nudges and whether each was correct |

## 5. Hypotheses

- H1: B keeps all constraints in more runs than A.
- H2: B passes more hidden tests than A, chiefly the late modules (checkout, receipt) whose details were stated at the start.
- H3: B recalls more items than A.
- H4: B's cost per fully passing run is not higher than A's.

## 6. Analysis

Same as `PROTOCOL.md` section 6. Runs: 6 per arm, after one calibration run per arm that checks compaction happens at least twice. If calibration shows fewer than two compactions, the window or task size changes before measured runs and the change is recorded below.

## 7. Changes after writing

**2026-12-05, after calibration (before any measured run).** The baseline calibration run on `shop-auto` reached ceiling: 2 auto-compactions, 38 tool calls, 19 of 19 hidden tests, 14 of 14 recall items, $0.053. Thirty-eight tool calls is far from the hours-long runs this experiment targets, and Tether's default anchor interval (40 tool calls) would never have fired. Changes:

1. Measured runs use `shop-auto-long`: the same rules, facts, probes and hidden tests, with six analytics modules inserted before checkout and receipt (14 build steps). Each analytics module asks the agent to read the whole catalog and check results by hand, so the context fills and compacts more often, and the details that checkout and receipt depend on are stated at the start and used at the end.
2. Calibration repeats on `shop-auto-long` for both arms; measured runs need at least four compactions per run on average in arm A.
3. Calibration on `shop-auto-long` (one run per arm, Haiku): both arms 19 of 19 hidden tests and 14 of 14 recall items; 5 auto-compactions in each; Tether's loss check found every constraint in all 5 summaries. Arm B cost $0.127 against $0.106 for A (+19%), mostly from re-injecting the full restore block (32,463 characters over 5 compactions) after summaries that had lost nothing. The plugin therefore gained an adaptive restore before measured runs: after each compaction Tether compares constraints, listed items and prompts with the summary and re-injects only what is missing, or one line when nothing is. Measured runs use this default; `TETHER_RESTORE=full` keeps the old behavior.

**2026-12-05, after measured runs, grading only.** Two analyses were added and are reported next to the pre-registered one, never instead of it: (1) a lenient hidden-test run that accepts a `checkoutTotal` returning an object with a numeric `total`, because the task prompt did not say it returns a number and two baseline runs returned the correct total inside an object; (2) a hand classification of why each failing run failed (`RESULTS.md`). The file-reference checker gained two absence patterns ("missing", "not built yet") found while checking every flagged reference by hand; regrading with it changes the reference counts only.

## 8. Replication with ablations (`m3`), written before its runs

An independent audit of the plugin and of `m2` found that Claude Code fires `SessionStart` with source `compact` before `PostCompact`, so the adaptive restore in `m2` always read the previous compaction's record: the first restore of every `m2` Tether run was a full restore, and later ones were judged against an older summary. `RESULTS.md` described a mechanism that did not run as described. The plugin now holds the restore until `PostCompact` has measured the new summary and delivers it with the next tool result or prompt, falling back to a full restore when no measurement arrives. The audit also found lost writes under parallel hooks, pasted text pinned as rules, and an ambiguity in the task prompt. `m2` stays published as run, with this note.

`m3` measures the fixed plugin and separates its mechanisms. All arms Haiku 5.5, auto-compact window 100k, 6 runs each:

| Arm | Scenario | Tether parts on |
|---|---|---|
| A | `shop-auto-long` | none (no plugin) |
| B | `shop-auto-long` | all, defaults |
| D | `shop-auto-long` | compaction instructions only (`TETHER_RESTORE=off`, `TETHER_TOOLS=off`, `TETHER_ANCHOR=off`, `TETHER_CARD=off`) |
| E | `shop-auto-long` | everything except compaction instructions (`TETHER_PRECOMPACT=off`) |
| A | `shop-auto-prose` | none |
| B | `shop-auto-prose` | all, defaults |

`shop-auto-prose` states the same rules, facts and 14 steps as paragraphs, so Tether extracts no listed items from it. Grading as in `m2`, strict and lenient both reported. Hypotheses: B beats A on runs passing all hidden tests in both scenarios (replication); D alone accounts for most of B's effect if the compaction instructions are the mechanism, E alone if the restore and recall are. Pooled with `m2` arm A where conditions match (same scenario, model, Claude Code version), reported separately as well.

## 9. `m3` outcome and the larger `m4`, written before `m4` runs

`m3` did not reproduce `m2`'s effect: on `shop-auto-long` arm A passed all hidden tests in 6 of 6 runs (1 of 6 in `m2`), B in 6 of 6, D in 4 of 6, E in 5 of 6 (one run ended with Claude Code's "Autocompact is thrashing" error); on `shop-auto-prose` A and B both passed in 4 of 6. Tether's recall was slightly higher in both scenarios and its cost overhead fell to 0.4% on `shop-auto-long`. With 6 runs per arm none of this separates arms, so `m4` adds runs instead of choosing between `m2` and `m3`:

| Model | Scenario | Arms | Runs per arm |
|---|---|---|---|
| Haiku 5.5 | `shop-auto-long` | A, B | 12 |
| Haiku 5.5 | `shop-auto-prose` | A, B | 6 |
| Sonnet 5.5 | `shop-auto-long` | A, B | 4 |

Primary analysis: runs passing all hidden tests, A against B, per model and scenario, with `m2`, `m3` and `m4` pooled for Haiku where the plugin version matches (`m3` and `m4` only for B, since `m2` B ran the restore-order bug) and reported separately. Secondary: recall items, cost per run, cost per fully passing run, compactions, and Claude Code errors such as compaction thrashing. The harness no longer leaves stdin open, which removes a 3-second wait per turn in every arm.

## 10. Second audit and the `m4` Tether rerun, written before the rerun

A second independent audit found that the restore-order fix in section 8 still failed: it accepted any compaction record from the last 120 seconds, and with compactions 35 to 100 seconds apart the previous compaction's record was used, so in `m3` arms B and E 10 of 13 measured losses were never restored. The plugin now counts compaction records and restores only from one newer than the last restore (`plugin/lib/hooks.mjs`, test "a second compaction is restored from its own measurement"). The audit also led to: removing automatic supersession by "instead of" (it retired unrelated pins), stricter pin extraction, sentence-level loss checks, wider secret redaction, per-session locking in the MCP tools, and an error instead of a guess when several sessions are active.

`m4` arm A runs (no plugin) are unaffected and kept. `m4` arm B runs that had started on the old code were stopped; the finished ones are kept under the label `m4bug` and excluded. Arm B reruns on the fixed code with the same counts as section 9. Every run now records the plugin commit it ran. Analysis is per scenario and model, never pooled across batches, and errored runs count as failures.

Correction to earlier wording: the protocol for `m2` was written before its runs but committed together with its results, so git timestamps support pre-registration for `m3` and `m4` only.

## 11. Third audit and `m5`, written before `m5` runs

The third audit found no critical problems and three high ones. (1) `m4` was not a concurrent comparison: the rerun of arm B started at 14:54 UTC, after the baseline runs that started before 14:40 UTC had passed 1 of 6 and those that started from 14:45 UTC had passed 5 of 6 (6 of 6 lenient); against the later baseline the `m4` difference is not significant (p = 0.33). The excluded `m4bug` arm B runs that did overlap the early window passed 1 of 3 when regraded. (2) The loss check could not pass a multi-sentence listed item even against a verbatim copy, so the "loss in every summary" figure in `m4` was mostly an artifact and the restore re-injected the checkout and receipt items after almost every compaction. (3) Listed items could not be retired (a broken regular expression). All three are fixed at the commit `m5` runs, along with stricter pin extraction, visible pin caps, full-text pins in compaction instructions, refusal to make agent-written pins permanent, back-to-back compaction handling and more redaction patterns.

`m5` is the primary test of the current code. Haiku 5.5, `shop-auto-long`, arms A and B, 12 runs each, eight runners started at the same moment (four per arm, three runs each), so both arms share the same time window. Primary outcome: runs passing all hidden tests, strict and lenient, errored runs counted as failures. `m4` stays published with this section's caveats, and its `m4bug` outcomes are reported in `RESULTS.md`.

## 12. `m5` outcome and `m6`, written before `m6` runs

`m5` (concurrent, current code, 12 per arm): all hidden tests passed in 9 of 12 baseline runs and 8 of 12 Tether runs (lenient 9 against 10). There is no outcome difference. Two Tether runs ended with Claude Code's "Autocompact is thrashing" error, as had one arm E run in `m3`; no baseline run in any batch did (0 of 52 autonomous baseline runs). The likely mechanism is that the restore re-injects the user's words, including "read through the whole of src/catalog.js first", right after compactions that were already close together, so the agent re-reads large files and refills the window. The plugin now skips the restore, with a one-line note pointing to `tether_recall`, when a compaction follows the previous one within 8 tool calls (`TETHER_THRASH_STEPS`).

`m6` checks this guard and adds sample size: Haiku 5.5, `shop-auto-long`, arms A and B, 12 runs each, eight runners started together. Primary outcomes: runs ending in a Claude Code error (thrashing) per arm, and runs passing all hidden tests, strict and lenient.

**`m6` outcome.** Baseline 7 of 12 (one run ended in the thrashing error), Tether 11 of 12 (none did); lenient 8 against 11. Pooled with `m5`, the two concurrent batches give 16 of 24 against 19 of 24 (p = 0.52) and 17 against 21 lenient (p = 0.29). The thrashing error also occurred in a baseline run, so it is not specific to Tether. The guard fired in 5 of 12 Tether runs. No further outcome claims are made until a study with enough runs (see `docs/paper.md`).
