# Tether

Tether is a Claude Code plugin for long and autonomous coding sessions. It keeps what the code cannot remember for you: the corrections you made, the things you asked to be done later, and the commands that already failed. When a compaction summary leaves one of them out, Tether puts it back in your words and tells you it did.

Conventions you can see in the code (no semicolons, an import style) survive compaction on their own, because the agent reads the code again. In our runs summaries left out at least one user item in 78 of 116 compactions, yet no run broke a house rule. What has no trace in the files is what gets lost: "no, use pnpm", "at the end, update the README", "`npm test` already failed three times with this error". That is Tether's job.

It is built from a study of about 4,300 Claude Code issues and 1,900 Cursor forum threads about agents forgetting rules and losing work (`research/problems.md`), and every design decision cites its evidence (`docs/design.md`). Its effect is measured with A/B experiments whose protocols are committed before the runs they describe (`experiment/`); so far they show no reliable improvement in task outcomes.

## What it does

| | |
|---|---|
| **Keeps your corrections** | A prompt that corrects the agent ("No, use pnpm", "I told you the tests live in `test/`", "kan udah saya bilang jangan pakai axios") is kept whole as a correction pin. Answers that only look like corrections ("No, not yet", "No, looks good") are not. |
| **Keeps what you asked for later** | "At the end, update the README", "before you commit, run the linter", "nanti kalau udah selesai, spawn a reviewer" become open items (L1, L2, ...), at most three per prompt. They are carried through every compaction and listed in the anchors of long runs. Claude closes one with `tether_pin` when it is done; one still open after 60 more prompts expires. Standing rules ("always run the linter before you commit") stay pins, and things you say you will do yourself ("skip it for now, I'll do it later", "ntar gw aja yg update") are not items. The extractor is a set of patterns, so it misses some phrasings. |
| **Remembers what already failed** | A failing shell command is recorded with its first error line until the same command passes, or until 50 tool calls pass without it. Exits that are not errors (`grep` finding nothing, `diff` finding a difference, no output at all) are ignored. After a compaction Claude is told which commands still fail, labelled as tool output. When one fails three times with the same error line and no file edit in between, Claude gets one factual note, so it looks at the error instead of retrying blindly. |
| **Tells you what compaction lost** | After each compaction Tether checks the summary against your corrections, constraints, items for later, listed items and failing commands. If some are missing it gives them back to Claude and shows you one line, for example "Tether: the compaction summary left out 1 correction and 1 item for later; Tether gave them back to Claude." The line counts only what the restore actually carried; prompts are restored too but not counted, because a paraphrased prompt counts as lost. With `TETHER_RESTORE=full` everything is re-injected and no line is shown. `/tether:report` lists each item. |
| **Remembers your constraints and your spec** | Sentences like "never touch `legacy/`", "jangan pakai semicolon" or "only edit files under src" become pins, and numbered or bulleted lists in your prompt become listed items. Both are shown to Claude when they change and every 4th prompt, and each compaction summary is asked to carry them word for word (summaries often still paraphrase them, which the restore then covers). In long autonomous runs they are also re-anchored every 40 tool calls without a compaction (in our runs compactions always came sooner, so this never fired). |
| **Restores only what compaction lost** | After each compaction Tether compares your constraints, listed items and prompts with the summary Claude Code wrote and re-injects only what is missing, in your words, or one line when nothing is. When an automatic compaction comes within 8 tool calls of the previous one, it re-injects only the lost constraints, corrections, items for later and failing commands, at most 2,500 characters, because re-injecting long prompts then can refill the context and make compaction thrash. |
| **Gives back your exact words** | `tether_recall` returns earlier prompts verbatim by number or search terms; `tether_pin` adds a pin the extractor missed or retires one you replaced. |
| **Checks file references** | Records when Claude's final reply cites a file that does not exist or a line past the end of a file. Silent by default (it fired 3 times in our experiments and was wrong each time); `TETHER_REFS=nudge` makes it ask for a correction once. |
| **Records claims quietly** | "Done" and "tests pass" claims are recorded with whether a test ran after the last edit. This stays silent until its precision is measured, because a similar checker was wrong on 43 of 46 sampled flags. |
| **Stays cheap** | Hook output is appended after Claude Code's cached prefix, so Tether never invalidates the prompt cache. Cards are skipped when you have stated no constraints; compaction instructions and restores run in every session that compacts. Injections are capped (card 1,500 characters, anchor 4,000, restore 9,000, restore after a crowded compaction 2,500); whole lines that do not fit are left out and stay readable with `tether_recall`. Measured cost per run ranged from 5% cheaper to 32% dearer across batches (`experiment/RESULTS.md`). |

## Install

Requires Claude Code 2.1.323 or later and Node.js 20 or later on `PATH`. Without `node` on `PATH` every hook fails with a command-not-found error; check with `node --version` before installing.

```
/plugin marketplace add MarvelCollin/Tether
/plugin install tether@tether
```

To try it without installing, from a clone: `claude --plugin-dir ./plugin`.

## Use

Nothing to configure. Work as usual and state constraints in plain words, in English or Indonesian. Then:

- `/tether:report` shows what Tether recorded for this project: corrections, items for later, failing commands, what each compaction left out and restored, nudges sent, claim verdicts, and how many characters it injected.
- When an item for later is done, Claude can mark it with `tether_pin`; you can also just say "L1 is done".
- Ask Claude to "check the exact wording of my second prompt" and it can use `tether_recall`.
- Say "scratch the semicolon rule" and Claude can retire that pin with `tether_pin`.
- Say "make the semicolon rule permanent for this project" and Claude can promote it; it then loads at the start of every session. A pin you keep restating across sessions is marked "also in N earlier sessions".

Settings, as environment variables:

| Variable | Values | Default |
|---|---|---|
| `TETHER_CARD` | `always`, `off`, or a number of prompts | `4` |
| `TETHER_REFS` | `nudge`, `observe`, `off` | `observe` |
| `TETHER_ANCHOR` | a number of tool calls, or `off` | `40` |
| `TETHER_RESTORE` | `adaptive`, `full`, `off` | `adaptive` |
| `TETHER_THRASH_STEPS` | tool calls between automatic compactions below which the restore is cut to the lost items | `8` |
| `TETHER_CLAIMS` | `observe`, `off` | `observe` |
| `TETHER_NOTICE` | `off` hides the one-line notice shown to you after a restore | on |
| `TETHER_REPEATS` | `off` stops the note after three identical failures of a command | on |
| `TETHER_LATER` | `nudge` reminds Claude once of open items for later when it stops, `observe`, `off` | `observe` |
| `TETHER_HOME` | a directory for ledgers | the plugin data directory |

## Results

**Tether has not been shown to improve task outcomes; the evidence so far is inconclusive.** In the two batches where both arms ran at the same time (Claude Haiku 5.5, a 14-step autonomous task with about 5 compactions per run, 24 runs per arm), runs passing all hidden tests were:

| | Without Tether | With Tether |
|---|---|---|
| m5 | 9 of 12 | 8 of 12 |
| m6 (adds the thrashing guard) | 7 of 12 | 11 of 12 |
| Both | 16 of 24 | 19 of 24 (p = 0.52) |
| Both, accepting a correct total returned inside an object | 17 of 24 | 21 of 24 (p = 0.29) |

Recall of the user's rules after the run was slightly higher with Tether on the list task in every batch, cost per run was about the same, and interactive sessions showed no difference at all. No run in either arm broke a house rule, so these tasks could not test Tether's main purpose; that needs a task where the baseline does break rules. Earlier batches that looked like large wins did not run both arms in the same time window or ran buggy Tether code; baseline pass rates on the identical task varied from 1 of 6 to 6 of 6 between batches. `experiment/RESULTS.md` has every batch, every failure, the limits, and `experiment/results/runs.csv` every run.

The experiments above predate corrections, items for later and failing commands (0.2.0), and no experiment has measured whether they change outcomes. A live session with Claude Sonnet 5.5 confirmed the delivery path (`experiment/results/live-0.2.0.md`): a lossy `/compact` left out a correction, an item for later and a failing command, the restore brought them back, the notice appeared to the user, and the third identical failure produced the note. An audit on 85 hand-written prompts found the first extractors too loose (precision 0.58 for corrections, 0.33 for items for later). A second audit scored the fixed extractors on 106 new prompts they had not seen: precision 0.95 and recall 0.50 for corrections, 0.88 and 0.82 for items for later. A third audit wrote 112 more unseen prompts: precision 0.96 and recall 0.63 for corrections, 0.95 and 0.71 for items for later. A fourth wrote 70: 1.00 and 0.71, and 0.90 and 0.60. Precision has stayed high on every unseen set; recall has not, so expect misses. Scores on sets that guided later fixes are not reported, because they are in-sample. Missing a correction is the cheaper error: the prompt is still recorded and its rule sentences can still become pins.

What Tether does today is measure, approximately: for every compaction it checks which of your constraints, listed items and prompts the summary kept (a word-level check that counts paraphrase as loss), and `/tether:report` shows it. Whether restoring what was lost changes outcomes needs a larger study (`docs/paper.md`).

No run in any arm made up a file or line reference (the only references to missing files were to files the run had been asked to build and had not built yet), so the reference check is silent by default.

## Privacy

Ledgers hold your prompts verbatim and live in the plugin's data directory, never in your repository. Tether makes no network requests. See `SECURITY.md`.

## Develop

```
npm test                      # unit and end-to-end tests, no dependencies
npm run validate              # claude plugin validate on the plugin and marketplace
node experiment/run.mjs --arm B --runs 1 --label try
node experiment/grade.mjs experiment/runs
python experiment/analyze.py try
```

The core in `plugin/lib/` has no Claude Code specifics, so adapters for other agents can reuse it. Code carries no comments; names and tests explain intent.

## License

MIT
