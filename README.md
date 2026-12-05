# Tether

Tether is a Claude Code plugin for long and autonomous coding sessions. It keeps the constraints and the task list you gave in force after the context is compacted, lets the agent read your earlier prompts word for word instead of guessing them, and records whether the files and lines the agent cites exist on disk.

It is built from a study of about 4,300 Claude Code issues and 1,900 Cursor forum threads about agents forgetting rules and losing work (`research/problems.md`), and every design decision cites its evidence (`docs/design.md`). Its effect is measured with pre-registered A/B experiments (`experiment/`), including where it does nothing.

## What it does

| | |
|---|---|
| **Remembers your constraints and your spec** | Sentences like "never touch `legacy/`", "jangan pakai semicolon" or "only edit files under src" become pins, and numbered or bulleted lists in your prompt become listed items. Both are shown to Claude when they change and every 4th prompt, carried into every compaction summary word for word, and re-anchored every 40 tool calls in long autonomous runs. |
| **Restores only what compaction lost** | After each compaction Tether compares your constraints, listed items and prompts with the summary Claude Code wrote and re-injects only what is missing, in your words. When nothing is missing it adds one line. |
| **Gives back your exact words** | `tether_recall` returns earlier prompts verbatim by number or search terms; `tether_pin` adds a pin the extractor missed or retires one you replaced. |
| **Checks file references** | Records when Claude's final reply cites a file that does not exist or a line past the end of a file. Silent by default (it fired 3 times in our experiments and was wrong each time); `TETHER_REFS=nudge` makes it ask for a correction once. |
| **Records claims quietly** | "Done" and "tests pass" claims are recorded with whether a test ran after the last edit. This stays silent until its precision is measured, because a similar checker was wrong on 43 of 46 sampled flags. |
| **Stays cheap** | Hook output is appended after Claude Code's cached prefix, so Tether never invalidates the prompt cache. Injections are capped (card 1,500 characters, anchor 4,000, restore 9,000), skipped when you have stated no constraints, and after compaction limited to what the summary lost. |

## Install

Requires Claude Code 2.1.323 or later and Node.js 20 or later on `PATH`. Without `node` on `PATH` every hook fails with a command-not-found error; check with `node --version` before installing.

```
/plugin marketplace add MarvelCollin/Tether
/plugin install tether@tether
```

To try it without installing, from a clone: `claude --plugin-dir ./plugin`.

## Use

Nothing to configure. Work as usual and state constraints in plain words, in English or Indonesian. Then:

- `/tether:report` shows what Tether recorded for this project: pins, what each compaction dropped, nudges sent, claim verdicts, and how many characters it injected.
- Ask Claude to "check the exact wording of my second prompt" and it can use `tether_recall`.
- Say "scratch the semicolon rule" and Claude can retire that pin with `tether_pin`.
- Say "make the semicolon rule permanent for this project" and Claude can promote it; it then loads at the start of every session. A pin you keep restating across sessions is marked "also in N earlier sessions".

Settings, as environment variables:

| Variable | Values | Default |
|---|---|---|
| `TETHER_CARD` | `always`, `off`, or a number of prompts | `4` |
| `TETHER_REFS` | `nudge`, `observe`, `off` | `observe` |
| `TETHER_ANCHOR` | a number of tool calls, or `off` | `40` |
| `TETHER_RESTORE` | `adaptive`, `full` | `adaptive` |
| `TETHER_CLAIMS` | `observe`, `off` | `observe` |
| `TETHER_HOME` | a directory for ledgers | the plugin data directory |

## Results

Measured with pre-registered A/B experiments on Claude Haiku 5.5 (`experiment/RESULTS.md`):

| | Without Tether | With Tether |
|---|---|---|
| **Long autonomous run** (one task, 14 steps, 4 to 7 auto-compactions), runs passing all 19 hidden tests | 1 of 6 (3 of 6 if an ambiguous return type is accepted) | **6 of 6** |
| Long autonomous run, cost per fully passing run | $0.56 ($0.19 lenient) | **$0.12** |
| Long autonomous run, cost per run | $0.094 | $0.124 |
| **Interactive session** (19 prompts, 2 compactions), runs passing all hidden tests | 8 of 8 | 8 of 8 |
| Interactive session, cost per run | $0.057 | $0.059 |

In plain terms: in short interactive sessions Claude Code's own compaction already keeps everything and Tether adds about 4% cost for nothing. In long runs that compact many times, baseline runs dropped explicit requirements or, in one case, stopped with "I don't have the rest of the module list in view"; every Tether run finished the whole task. With 6 runs per arm the strict difference is significant (p = 0.015) and the lenient one is not (p = 0.18). One model, one task family: read `experiment/RESULTS.md` for the limits before relying on these numbers.

No run in either arm cited a file or line that does not exist, so Tether's reference check is silent by default until it proves useful.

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
