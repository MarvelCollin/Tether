# Tether design (v0.1)

Status: accepted for v0.1. Date: 2026-12-05. Evidence for each decision is in `research/` and in the sources linked below.

## 1. Problem

Long coding sessions lose small things. A user states a constraint in prompt 2 ("no semicolons", "tax is 11%", "never touch `legacy/`"), the session grows, the context is compacted, and by prompt 15 the agent acts as if the constraint never existed. The agent also states things that are not true about the code in front of it: files that do not exist, line numbers that are out of range, tests that were never run.

`research/problems.md` ranks these as problems #1 (rules loaded but not obeyed), #3 (compaction loses rules and task state) and #4 (adherence decays as the session grows). `research/related-oss.md` gap G2 records that tool-neutral "pinned constraints outside the summary" exist only in one 1-star, partly unwired project (strata-ctx), and that no project measures which constraints a compaction summary dropped.

## 1a. Scope: four jobs

Tether is a session integrity layer for coding agents. It does four jobs, each tied to measured problems in `research/`:

| Job | What it means | Problems addressed (`problems.md`) | Status |
|---|---|---|---|
| Remember | The user's constraints and words survive compaction and resume, and the agent can read the exact prompts | #1, #3, #4, #10 | v0.1 |
| Verify | Deterministic checks of what the agent says against the disk; claims recorded with their backing | #5, hallucination (`solutions.md` §3, §4) | v0.1 |
| Stay lean | Spend fewer tokens per successful task: small, cache-safe injections, and less re-exploration after compaction | #16, `solutions.md` §5 | v0.1, measured |
| Prove | Report what Tether injected, what compaction dropped, which checks fired and how precise they were | #8 | v0.1 report, receipts later |

Roadmap beyond v0.1, in order of evidence strength:

1. **Corrections that stick across sessions** (#2, about 276 reports). A constraint the user restates in several sessions of the same project is detected by comparing ledgers, shown as recurring, and offered for promotion to a project pin loaded at every session start. `problems.md` records that escalation based on measured recurrence is implemented nowhere.
2. **Adapters for Codex CLI and Gemini CLI**, once their hook surfaces expose compaction events. The core in `plugin/lib/` has no Claude Code specifics for this reason.
3. **Load receipts** (#8, G1): a per-turn record of which instruction files and pins reached the model.

Out of scope on evidence:

- **Re-read deduplication.** Claude Code has deduplicated unchanged re-reads since v2.1.86 (changelog, quoted in anthropics/claude-code#40123).
- **Compressing tool output.** Observation masking halves cost in SWE-agent ([Lindenbauer et al., arXiv 2508.21433](https://arxiv.org/abs/2508.21433)), but in Claude Code the most aggressive tool-output compression cut tool-output tokens by 38.4% and raised billed cost by 6.8%, because cache traffic dominates and the agent compensated with more retrieval and turns ([Weinberger and Hozez, arXiv 2607.12161](https://arxiv.org/abs/2607.12161)). Tether reports cost per successful task instead of token counts.

## 2. Goals and non-goals

Goals for v0.1:

1. Keep every constraint the user states in a session in force after compaction and resume, in the user's own words.
2. Let the agent retrieve any earlier user prompt verbatim instead of reconstructing it from memory.
3. Catch one class of hallucination deterministically: references to files and line numbers that do not exist.
4. Record, without speaking, whether "done" and "tests pass" claims are backed by a test run after the last edit, so the false-alarm rate can be measured before any warning ships.
5. Prove or disprove each of the above with a pre-registered experiment (`experiment/PROTOCOL.md`).

Non-goals for v0.1:

- Other agents (Codex, Cursor, Gemini CLI). The core is written tool-neutral so adapters can follow, but only the Claude Code adapter ships.
- Semantic enforcement of constraints ("is this code free of semicolons?"). Tether delivers constraints and measures loss. It does not judge compliance at runtime.
- Cross-session or cross-machine memory. That space is crowded (G4 in `related-oss.md`).
- A task tracker. Claude Code already has one (TaskCreate / TodoWrite), and a second list would compete with it.

## 3. Decisions

Each decision lists the alternatives considered and why they lost.

### D1. Ship as a Claude Code plugin first

Claude Code is the only agent with all four hook points Tether needs (verified in the official hooks reference, fetched 2026-12-05):

- `UserPromptSubmit` receives the verbatim `prompt` and can add `additionalContext`.
- `PreCompact` stdout "becomes instructions for the compaction summary".
- `PostCompact` receives the generated `compact_summary`, which makes it possible to measure what the summary dropped.
- `Stop` receives `last_assistant_message` and `stop_hook_active`.

Alternatives: an API proxy (works for every agent, but needs the user to reroute traffic and sees no compaction events), or a skill only (a skill is more text in context, which is the failure being fixed).

### D2. Node.js 18+, zero runtime dependencies

Hooks run on every prompt, so start-up time matters, and a dependency tree is supply-chain surface in a tool that reads every prompt. Node is the runtime most plugins in the official marketplace already assume, and `node` plus a script path works in exec form on Windows, macOS and Linux without shell quoting. The MCP server speaks JSON-RPC over stdio directly; the protocol subset Tether needs (initialize, tools/list, tools/call, ping) is small.

Alternatives: Python (not installed by default on Windows), shell (not portable), a compiled binary (heavier release process for v0.1).

Every hook fails open: if Tether crashes, the prompt still reaches the model and the error goes to stderr.

### D3. Store data outside the repository

Ledgers live under `${CLAUDE_PLUGIN_DATA}/projects/<sha256(project dir)[0:16]>/<session_id>.json`, falling back to `~/.tether` when the variable is absent (tests, other adapters). `TETHER_HOME` overrides both.

Reason: the ledger holds verbatim prompts, which can contain secrets. A `.tether/` folder in the project would be one `git add .` away from a public commit. Writes are atomic (temp file, then rename). Only the 50 most recent ledgers per project are kept.

### D4. What is captured

- **Prompts.** Every user prompt, verbatim, numbered. Prompts that are not typed by the user are skipped: Claude Code also fires `UserPromptSubmit` for background subagent reports, scheduled tasks and cross-session messages (hooks reference, UserPromptSubmit section). Slash commands such as `/compact` are skipped.
- **Pins.** Constraints, from two sources:
  - `auto`: sentences in a prompt that contain an explicit directive marker in English or Indonesian ("always", "never", "must", "don't", "only", "from now on", "jangan", "harus", "wajib", "selalu", "tidak boleh", "hanya", "pastikan"). The extractor is tuned for precision over recall: a missed constraint is still in the verbatim prompt, while a false pin is repeated on every turn.
  - `agent`: added or superseded by the agent through the `tether_pin` MCP tool, for constraints the heuristic missed and for "scratch that, use X instead".
- A pin can be superseded. Superseded pins are kept for history and never injected.

### D5. Where and how context is delivered

| Moment | Hook | What is injected | Budget |
|---|---|---|---|
| When pins change, then every 4th prompt | `UserPromptSubmit` | Active pins, prompt number, ledger id | 1,500 chars |
| Before compaction | `PreCompact` | Instruction to carry active pins into the summary verbatim | 4,000 chars |
| After compaction | `PostCompact` | Nothing. Records which pins the summary dropped | n/a |
| After compaction or resume | `SessionStart` (`compact`, `resume`) | Active pins, which pins the summary dropped, files edited and the last test run, user prompts verbatim | 8,000 chars |

The card is not sent on every prompt because each injected block stays in the conversation and uses context until the next compaction. Claude Code appends hook output after the cached prefix, so injection never invalidates the prompt cache (prompt caching docs, fetched 2026-12-05). `TETHER_CARD=always`, `off` or a number changes the interval; the experiment compares every prompt against every 4th.

The restore block lists the files edited in the session and the last test command with its result, so the agent can continue from that state instead of rediscovering it. One user report describes auto-compaction thrashing because the agent re-read the same files after every compaction (anthropics/claude-code#96414).

The hard cap for `additionalContext` is 10,000 characters; past it Claude Code swaps the text for a file path and a 2,000 character preview. Budgets stay under the cap so nothing is silently moved to a file.

Text is written as factual statements ("The user stated in prompt 2: ...") rather than commands. The hooks reference warns that text framed as out-of-band system commands "can trigger Claude's prompt-injection defenses".

Over-application is a known risk: in "Markdown Is Not a Firewall" (arXiv 2611.27112) Codex CLI's hidden-test score fell from 99.0% to 67.7% because it applied a rules-file rule to routes the task did not name. Each pin is therefore injected with the prompt it came from, so the agent can see its scope, and the experiment measures task success, not only compliance.

### D6. Hallucination checks: deterministic only, observe first

At `Stop`, Tether checks the final message:

- **File references** (`src/a.js:42`, `[a.js](src/a.js#L42)`, `` `src/a.js` ``) that resolve inside the project. A reference to a missing file, or a line past the end of the file, is a deterministic fact. Paths the session deleted or that appear in a "create" or "will add" sentence are not flagged.
- **Completion claims** ("done", "tests pass", "selesai") compared with the session's tool record: was a test command run, and did it run after the last edit?

Default modes: file references `nudge` (one continuation per turn with the list of bad references, never when `stop_hook_active` is true), completion claims `observe` (recorded only). Reason: a practitioner audit of a similar claim checker found 43 of 46 sampled flags were wrong, mostly because test runs were not recognised; its author kept the record and dropped the warning (dev.to, "I built a tool to catch agents saying tests pass without proof"). Tether ships the claim check silent and reports its measured precision before it is allowed to speak.

Rejected: an LLM judge at `Stop` (cost and latency on every turn, and judges score near chance on rule adherence per `problems.md` #1), and identifier checks (`fooBar()` not found in repo) because new or library names make them noisy.

### D7. MCP surface: two tools

- `tether_recall`: return user prompts verbatim, by number or by search terms.
- `tether_pin`: list, add or supersede pins.

Two tools keep the schema cost low. The server is not told the session id, so hooks write the active ledger id to the project folder in the data dir and every injected block names its ledger id; the tools accept it as an optional argument for sessions running side by side in one project.

### D8. Evaluation before claims

No README sentence claims an effect that `experiment/` has not measured. The protocol, hypotheses and metrics are written before the first run, and results are reported with their run count and failures.

## 4. Component map

```
plugin/
  .claude-plugin/plugin.json   manifest
  hooks/hooks.json             hook registrations (exec form, node)
  .mcp.json                    tether MCP server
  scripts/hook.mjs             adapter: hook stdin -> core -> hook stdout
  scripts/mcp.mjs              adapter: MCP stdio -> core
  lib/                         core, no Claude Code specifics
    store.mjs                  ledger load/save, paths, pruning
    prompts.mjs                prompt filtering, constraint extraction
    render.mjs                 text blocks under character budgets
    refs.mjs                   file reference extraction and checking
    claims.mjs                 completion claim detection and tool record
experiment/                    harness, scenarios, graders, results
```

## 5. Open questions

- Whether per-turn pin injection improves or hurts task success on short sessions. The experiment's short-session arm answers this.
- Whether the PreCompact instruction alone is enough, making SessionStart re-injection redundant. Ablation arm in the protocol.
- Concurrency when two sessions in one project write the active-ledger pointer at the same time. v0.1 accepts last-writer-wins and passes the ledger id in context to work around it.
