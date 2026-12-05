# What the experiments show

Last updated: 2026-12-05. Claude Code 2.1.332, headless (`claude -p`), Windows, auto-compact window 100k for the autonomous tasks. Per-batch tables: `results/m1.md` to `results/m4.md`. Protocols and every change made along the way, including two bugs found by independent audits: `PROTOCOL.md` and `PROTOCOL-auto.md`. Raw transcripts stay local because they contain machine paths.

## Short version

- **Long autonomous runs on Haiku, current code (m4, 12 runs per arm): Tether runs passed all hidden tests 12 of 12 times, baseline runs 6 of 12** (Fisher p = 0.014). Three of the six baseline failures came only from returning the correct total inside an object, which our task prompt did not rule out; counting those as passes gives 12 of 12 against 9 of 12 (p = 0.22). Mean share of hidden tests passed: 100% against 86%. Cost per fully passing run: $0.12 against $0.24, with cost per run 3.9% higher.
- **The same task written as prose (m4, 6 per arm): 5 of 6 against 4 of 6** (6 of 6 against 4 of 6 lenient). Both failing baseline runs stopped early, after 1 and 3 of 14 steps, announcing the next step instead of doing it.
- **Sonnet (m4, 4 per arm): 4 of 4 in both arms.** Sonnet compacted only 1.5 to 2 times per run, so this setting barely tests Tether.
- **Batch-to-batch variance is large.** The baseline on the same Haiku task passed 1 of 6 in m2, 6 of 6 in m3 and 6 of 12 in m4. Only m4 ran the final Tether code, so the Haiku result above is one batch, consistent in direction with m2 but not yet reproduced on the final code.
- **Interactive sessions (m1, 19 prompts, 2 compactions): no effect.** 8 of 8 in every arm.
- **Hallucinated file references: none observed** in any session. The reference check fired 3 times early on and was wrong each time; it is silent by default.

## All batches

Runs passing all hidden tests; errored runs count as failures.

| Batch | Model | Task | Without Tether | With Tether | Tether code |
|---|---|---|---|---|---|
| m1 | Haiku | interactive, 19 prompts | 8/8 | 8/8 (card every 4th prompt), 8/8 (every prompt) | early version |
| m2 | Haiku | autonomous, 14 steps as a list | 1/6 | 6/6 | restore ran in the wrong order |
| m3 | Haiku | same | 6/6 | 6/6; compaction instructions only 4/6; no instructions 4/6 | restore still wrong on repeated compactions |
| m3 | Haiku | same task as prose | 4/6 | 4/6 | same |
| m4 | Haiku | autonomous, list | 6/12 | 12/12 | final (commit `a3025dc`) |
| m4 | Haiku | autonomous, prose | 4/6 | 5/6 | final |
| m4 | Sonnet | autonomous, list | 4/4 | 4/4 | final |

## Why baseline runs failed in m4

| Run | What went wrong | Kind |
|---|---|---|
| long A07, A09, A12 | `checkoutTotal` returned an object holding the correct total | Ambiguous task prompt |
| long A02 | Receipt gained a header and a different line format (also returned the total inside an object) | Explicit requirements not followed |
| long A03 | `categoryTotals` returned an array with renamed fields; receipt format changed (also returned the total inside an object) | Explicit requirements not followed |
| long A08 | `categoryTotals` returned an array with renamed fields (`items`, `units`) | Explicit requirements not followed |
| prose A03 | Stopped after step 1 of 14: "Next is `src/stock.js`" | Stopped early |
| prose A06 | Stopped after step 3 of 14: "Next is step 4" | Stopped early |

The one failing Tether run (prose B01) returned the checkout total inside an object; it passes under lenient grading.

## What Tether did in m4

- Its loss check, now per sentence, found something missing in every one of 67 compaction summaries on the list task, mostly listed items the summary paraphrased (checkout and receipt most often), and in 1 of 23 on the prose task, where there are no listed items. Each was restored after the measurement, in the user's words: about 11,800 characters per run on the list task and 700 on the prose task.
- Compaction instructions asked each summary to carry pins and listed items word for word: about 14,000 characters per run on the list task.
- The agent called `tether_recall` 11 times in 12 list-task runs, none in the prose runs.
- No step anchor fired: compactions came before 40 tool calls had passed.

Which of these does the work is not separated. The ablation arms in m3 ran the restore with the order bug, so they do not answer it.

## Limits

- One task family, written by the plugin's author, graded by the author's hidden tests and regular expressions. The task prompt leaves `checkoutTotal`'s return type open; both gradings are reported.
- Small samples and large variance between batches of the same arm.
- The 100k compaction window forces far more compactions than the default (about 400k on 1M-context models).
- The loss check is lexical: a summary that paraphrases a listed item counts as a loss, so restores may be larger than needed.
- Runs in a batch ran concurrently on one account.
- m4 arm B ran a lock with a race found afterwards: a hook could read a half-written owner id and break another hook's lock, losing one ledger update when hooks ran in parallel. It is fixed in the next commit; its effect on m4 is limited to occasional lost ledger entries.

## What changed in Tether because of these experiments and audits

1. Restore after compaction is adaptive (only what the summary lost) and waits until the new summary has been measured.
2. No restore on resume, which fired on every `claude -p --resume` turn.
3. File reference check silent by default.
4. Automatic supersession by "instead of" removed: it retired unrelated pins.
5. Stricter pin extraction (quotes, logs, chatter, temporary instructions), sentence-level loss checks, wider secret redaction, locking for parallel hooks and tools.
