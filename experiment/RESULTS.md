# What the experiments show

Last updated: 2026-12-06. Claude Code 2.1.332, headless (`claude -p`), Windows. Autonomous tasks use an auto-compact window of 100k tokens. Every run is listed in `results/runs.csv` (batch, arm, plugin commit, start time, outcomes, cost). Per-batch tables: `results/m1.md` to `results/m6.md`. Protocols and every change made along the way, including bugs found by three independent audits: `PROTOCOL.md` and `PROTOCOL-auto.md`. Raw transcripts stay local because they contain machine paths.

## Short version

**Tether has not been shown to improve task outcomes; the evidence is inconclusive.** In the two batches where both arms ran at the same time (m5 and m6, Haiku 5.5, the 14-step autonomous task), Tether runs passed all hidden tests 19 of 24 times and baseline runs 16 of 24 (Fisher p = 0.52); counting a correct total returned inside an object as a pass, 21 of 24 against 17 of 24 (p = 0.29). The direction favors Tether in m6 (11 of 12 against 7 of 12) and not in m5 (8 of 12 against 9 of 12).

Earlier batches that looked like a large effect (m2: 6 of 6 against 1 of 6; m4: 12 of 12 against 6 of 12) did not compare arms in the same time window or ran buggy Tether code, and baseline pass rates on the identical task ranged from 1 of 6 to 6 of 6 between batches. That variance explains most of those differences.

What the data does support:

- **Recall of the user's rules and facts after the run is slightly higher with Tether** in every Haiku batch on the list task (for example 13.9 against 13.2 of 14 in m5, 13.9 against 13.5 in m6). It was lower on the m4 prose task (12.5 against 13.3), and tied on Sonnet.
- **No run in any batch broke a house rule** (164 runs, 0 breaks, counting only files the run actually wrote). These tasks therefore cannot show whether Tether keeps rules better, which is its core purpose; a test needs a task where baseline runs do break rules.
- **Cost per run is about the same** (m5: $0.106 against $0.112; m6: $0.114 against $0.103).
- **In interactive sessions (m1) there is no effect**: 8 of 8 in every arm.
- **No hallucinated file references** were observed in any arm; the reference check is silent by default.

## Concurrent batches (current code)

| | m5 baseline | m5 Tether | m6 baseline | m6 Tether |
|---|---|---|---|---|
| Plugin commit | | `f72994b` | | `b81899a` (adds the thrashing guard) |
| Runs passing all 19 hidden tests | 9/12 | 8/12 | 7/12 | 11/12 |
| Lenient on `checkoutTotal`'s return shape | 9/12 | 10/12 | 8/12 | 11/12 |
| All constraints kept, of runs that ended normally | 12/12 | 10/10 | 11/11 | 12/12 |
| Runs ending in Claude Code's "Autocompact is thrashing" error | 0 | 2 | 1 | 0 |
| Mean recall (of 14) | 13.2 | 13.9 | 13.5 | 13.9 |
| Mean cost per run | $0.112 | $0.106 | $0.103 | $0.114 |

Errored runs count as failures. m5 ran Tether before the thrashing guard; m6 was planned after seeing m5 and runs the guard, so the two Tether arms are not the same code.

What the failing runs did: m5 baseline, one failed only a receipt test, one failed stock, category, report and receipt tests, one failed 13 tests across nine modules; m5 Tether, two returned the total inside an object and two thrashed; m6 baseline, one returned an object, one thrashed, one stopped after 2 of 14 steps ("Next is module 3"), one failed 10 tests including checkout and receipt, one failed only the stock sorting test; m6 Tether, one failed only the stock sorting test.

## Compaction thrashing

Four runs in all batches ended with "Autocompact is thrashing": one m3 arm E run and two m5 arm B runs (all with Tether's restore on), and one m6 baseline run. Re-injecting the user's prompt right after compactions that came close together can make the agent repeat expensive steps the prompt asks for (here, reading the whole catalog), which refills the window. Since `b81899a` Tether skips its restore when a compaction follows the previous one within 8 tool calls; in m6 this fired in 5 of 12 Tether runs and no Tether run thrashed. Four events are too few to say whether Tether raises or lowers the rate.

## All batches

Runs passing all hidden tests; errored runs count as failures.

| Batch | Model | Task | Without Tether | With Tether | Same time window | Tether code |
|---|---|---|---|---|---|---|
| m1 | Haiku | interactive, 19 prompts | 8/8 | 8/8; card every prompt 8/8 | yes | early |
| m2 | Haiku | autonomous, 14 steps as a list | 1/6 | 6/6 | yes | restore in the wrong order |
| m3 | Haiku | same | 6/6 | 6/6; compaction instructions only 4/6; no instructions 4/6 | yes | restore wrong on repeated compactions |
| m3 | Haiku | same task as prose | 4/6 | 4/6 | yes | same |
| m4 | Haiku | list | 6/12 | 12/12 | no: Tether started after the baseline's bad early window | `a3025dc` |
| m4 | Haiku | prose | 4/6 | 5/6 | no | `a3025dc` |
| m4 | Sonnet | list | 4/4 | 4/4 | no | `a3025dc` |
| m4bug | Haiku and Sonnet | Tether runs on pre-`a3025dc` code, stopped and excluded | | list 1/3, Sonnet 3/3, prose 2/2 | overlapped m4's early window | old |
| m5 | Haiku | list | 9/12 | 8/12 | yes | `f72994b` |
| m6 | Haiku | list | 7/12 | 11/12 | yes | `b81899a` |

## How runs fail

Across m2 to m6, failing runs in both arms fall into three kinds:

1. Returning the correct checkout total inside an object; the task prompt never said it must be a number (lenient grading counts these as passes).
2. Not following explicit requirements stated at the start: `categoryTotals` as an array with renamed fields, receipts with an extra header or another line format, `restock` changing the catalog.
3. Stopping before the work is done, ending with "Next is step 4" or "I don't have the rest of the module list in view", or ending in the thrashing error.

## Limits

- One task family, written by the plugin's author and graded by the author's hidden tests and regular expressions; grading was not blind.
- The 100k compaction window forces far more compactions than the default (about 400k on 1M-context models).
- Which part of Tether matters is not separated: the m3 ablations ran with the restore-order bug.
- Sonnet compacted only about twice per run, so it barely exercises Tether.
- Runs in a batch shared one account and machine.

## What changed in Tether because of these experiments and audits

1. Restore after compaction is adaptive, waits until the new summary has been measured, and is skipped between crowded compactions.
2. No restore on resume.
3. File reference check silent by default.
4. Automatic supersession by "instead of" removed; listed items can be retired.
5. Stricter pin extraction, sentence-level loss checks that accept verbatim copies, visible pin caps, refusal to make agent-written pins permanent, wider secret redaction, locks for parallel hooks and tools.
