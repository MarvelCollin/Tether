# What the experiments show

Date: 2026-12-05. Model: Claude Haiku 5.5 in Claude Code 2.1.332, headless (`claude -p`), Windows. Full tables: `results/m1.md` and `results/m2.md`. Protocols, including every change made after calibration: `PROTOCOL.md` and `PROTOCOL-auto.md`. Raw transcripts are kept locally and not committed, because they contain machine paths.

## Short version

- **Interactive sessions (19 prompts, 2 compactions, 8 runs per arm): no effect.** Every run in every arm kept every constraint, passed every hidden test and recalled every detail. Claude Code's own compaction carried all 64 of 64 constraints that Tether checked. Tether cost 4.4% more.
- **Long autonomous runs (one task prompt, 14 build steps, 4 to 7 auto-compactions, 6 runs per arm): Tether runs finished the whole task every time.** 6 of 6 Tether runs passed all 19 hidden tests against 1 of 6 baseline runs (Fisher p = 0.015). Two of the five failing baseline runs failed only because `checkoutTotal` returned an object holding the correct total, which our task prompt did not rule out; counting those as passes gives 6 of 6 against 3 of 6 (p = 0.18, not significant at this sample size). Cost per fully passing run was $0.12 with Tether against $0.56 without (strict) or $0.19 (lenient), while cost per run was 32% higher with Tether because Tether runs did the whole task.
- **Hallucinated file references: none observed.** Across all 41 sessions run (pilots included) no reply cited a file or line that did not exist as a factual claim. Tether's reference check fired 3 times and was wrong all 3 times, so it now records silently by default. The "bad file references" row in `results/m2.md` (10 in arm A, 0 in arm B) is the same checker applied by the grader: all 10 come from run A6 listing the modules it had been asked to build and had not built, which is a gap in the checker, not a false claim. That row does not measure hallucination.

## Experiment 2 in more detail

Why the baseline runs failed, from the hidden test messages and the files they left:

| Run | What went wrong | Kind |
|---|---|---|
| A1, A2 | `checkoutTotal` returned `{ subtotal, discount, tax, total }`; the totals inside were correct | Our task prompt was ambiguous |
| A3 | `categoryTotals` used `items` and `units` instead of the required `count` and `stock`; receipts gained a header and an `@ Rp` price column instead of the required line format | Explicit requirements not followed |
| A5 | `categoryTotals` returned an array; `restock` changed the catalog, which the prompt forbade; receipt format changed | Explicit requirements not followed |
| A6 | Stopped after 4 of 14 steps, writing: "I also don't have the rest of the module list in view, so I haven't started the next module" | Lost the task after compaction |
| A4 | Passed | |

What Tether did in its 6 runs:

- Its compaction instructions asked each summary to carry the 5 constraints and the 14 listed items word for word, at every one of 34 compactions. Its loss check found every constraint in every summary.
- After compaction its adaptive restore injected one line when nothing was missing, and the probe prompt when a late summary did not cover it. Restores totaled about 6,800 characters per run, against 32,463 for the full restore in calibration.
- The agent called `tether_recall` 1 to 3 times per run on its own to re-read the task prompt.
- No step anchor fired: compactions came every 11 to 20 tool calls and each restore resets the 40-call counter.

Which of these made the difference is not separated by this experiment. The most likely candidates are the compaction instructions (the summaries kept the exact field names and receipt format) and the agent re-reading the prompt through `tether_recall`.

## Limits

- One model (Haiku 5.5), one task family, 6 to 8 runs per arm. The interactive result is a clear null; the autonomous result is large under strict grading and not significant under lenient grading.
- Arm A has no loss measurement, so whether Claude Code's summaries without Tether's instructions also keep every detail is unknown.
- The task prompt for the autonomous runs did not say that `checkoutTotal` returns a number. The hidden tests assumed it. Both gradings are reported.
- The recall probe asks after the run, so a run that lost its task list mid-run can still recall it later from the summary (A6 did).
- Raw transcripts are not published.

## What changed in Tether because of these results

1. Restore after compaction became adaptive (only what the summary lost), after the full restore cost 19% more in calibration with nothing lost.
2. Restore no longer runs on resume, after it fired on every `claude -p --resume` turn.
3. The file reference check records silently by default (`TETHER_REFS=nudge` turns the nudge back on), after 0 of 3 fires were correct. Two kinds of false alarm were fixed: sentences that say a file does not exist, and offers such as "I can add `test/x.js`".
