# Competitive analysis: keeping long autonomous agent runs on task

Research date: 2026-12-05. Scope: tools that claim to keep a coding agent on task across long sessions, compaction or hallucinated progress. READMEs were read from GitHub on the date above (`gh api repos/<repo>/readme`); stars and last push come from the GitHub API. README claims were not re-run unless stated. Companion to `related-oss.md`, which surveys about 60 more projects.

## 1. Demand

- Claude Code issue titles (title-only search, 2026-12-05): "auto-compact" 531, "hours" 325, "long running" 278, "after compaction" 149, "goal" 153, "overnight" 55. `problems.md` #3 (compaction loses rules and state) counts about 223 titles across 7 tools.
- People already run agents for hours: Anthropic ships `/goal` (a completion condition checked after each turn, "Claude keeps working toward it without you prompting each step", [docs](https://code.claude.com/docs/en/goal)) and an official Ralph Wiggum plugin (a Stop hook that re-feeds the task until done). frankbria/ralph-claude-code has 9,744 stars and planning-with-files 28,368.
- What breaks in those runs, from practitioners and papers: rules and corrections lose effect after several compaction rounds; compaction can thrash when tool output refills the window (anthropics/claude-code#96414); agents redo or abandon their pre-compaction direction ([Woolford and Suzuki, arXiv 2611.38421](https://arxiv.org/abs/2611.38421), 35 runs per arm); drift is not reset by compaction ([ContextEcho, arXiv 2605.24279](https://arxiv.org/abs/2605.24279), 57 real sessions).

`/goal` and Ralph keep the agent working. Neither keeps the user's requirements and constraints intact across compactions, and neither checks what the agent claims. That is the gap Tether targets.

## 2. The strongest competitors, mechanism by mechanism

| Project | Stars | What keeps the agent on task | Who writes the state | Compaction handling | Checks on what the agent says | Published evidence |
|---|---|---|---|---|---|---|
| [planning-with-files](https://github.com/OthmanAdi/planning-with-files) | 28,368 | `task_plan.md`, `findings.md`, `progress.md` re-injected every turn; hash attestation; Stop gate until phases complete; 6+ hosts | The agent writes the plan | PreToolUse/UserPromptSubmit re-injection; OpenCode adapter keeps a plan pointer in the summary | Stop gate on plan phase status, not on facts | 29/30 assertions vs 2/30, 3/3 blind A/B. Their note: it "measures file-pattern fidelity ... not goal-drift over long autonomous runs" |
| [memro](https://github.com/memrohq/memro) | 29 | "never / always / from now on" phrases saved to `.memro/rules.md`, shown at every prompt, 5 tools; file claims between agents | Extracted from user prompts | Per-prompt injection, no compaction hooks described | None | 150/150 rule-trap avoidance vs 58/150 for search (own benchmark); LongMemEval retrieval 90% top-10 |
| [claude-mem](https://github.com/thedotmack/claude-mem) | 121,813 | Compact index of past observations at session start, 3-step search | A model summarizes tool use | Cross-session recall, not in-session compaction | None | Index rows about a tenth of a record's size, "not a measured recall or end-to-end saving" (their wording) |
| [agentmemory](https://github.com/rohitg00/agentmemory) | 30,772 | One memory server fed by native hooks in many agents; PreCompact re-inject | Captured from hooks | PreCompact re-inject | None | Retrieval benchmarks |
| [ralph-claude-code](https://github.com/frankbria/ralph-claude-code) | 9,744 | Loop re-feeds the prompt; dual-condition exit gate; circuit breakers; token budgets | User's PROMPT file | Fresh context each iteration | Exit signal parsing | 784 tests of the tool itself |
| [token-optimizer](https://github.com/alexgreensh/token-optimizer) | 3,255 | Checkpoint before auto-compact, restore after, "re-orientation without re-reads", cost dashboard | Captured by hooks | Checkpoint and restore | None | Dollar estimates, some labeled as estimates |
| [claude-compaction-state](https://github.com/ColdBore-RD/claude-compaction-state) | 3 | PreCompact saves plan step, latest ask, open questions; SessionStart(compact) restores | Read from transcript | Restore, 10,000-char cap, secret redaction | None | None |
| [strata-ctx](https://github.com/VinodAtwal/strata-ctx) | 1 | Proxy with an immutable pinned constraint buffer, `Compact(H) ∪ P`, canary probes | Configured | Pins outside the summary | Canary probes | Pre-registered gates described; README says several operators are not wired yet |
| [stalegreen](https://github.com/pavangupta352/stalegreen) | 4 | Unmasks test commands, records receipts, Stop blocks stale, failed or masked green claims once | Hooks | n/a | Deterministic claim-vs-receipt | Verdicts from real logs |
| [Andon](https://github.com/PrimeFoldTools/Andon) | 172 | Defect log and countermeasures; claim-check Stop hook | Agent writes verification entries | n/a | Phrase-based claim check, warn by default | Lists its own known limits |

## 3. What nobody does (checked against the table and `related-oss.md`)

1. **Capture the user's intent without the agent's cooperation and keep it verbatim.** planning-with-files depends on the agent writing a faithful plan; a detail the agent leaves out of `task_plan.md` is gone. memro keeps only directive sentences. No tool restores the user's own prompts word for word after compaction.
2. **Measure what each compaction dropped.** Claude Code passes the generated summary to `PostCompact` (`compact_summary`), but no project compares it with the user's constraints and reports the loss. strata-ctx aims at "was the compaction safe" through a proxy and is partly unwired.
3. **Re-anchor an autonomous run by steps, not prompts.** Per-prompt injection (memro, planning-with-files on Claude Code) rarely fires in a run that started from one prompt and then works for hours. planning-with-files refreshes PreToolUse context only when the plan view changes.
4. **Check the agent's statements about the repository deterministically.** stalegreen checks test claims against receipts. No tool checks the file paths and line numbers the agent cites against the disk.
5. **Publish a controlled, long-horizon measurement.** The closest published numbers measure file-pattern fidelity (planning-with-files), rule traps in retrieval (memro) or index size (claude-mem). None measures task success and requirement recall after several compactions in an autonomous run, with cost per successful task.

## 4. Where competitors are ahead of Tether today

- **Host coverage.** planning-with-files supports 6+ agents, memro 5, agentmemory many. Tether supports Claude Code only.
- **Task state.** planning-with-files has phases, attestation and a completion gate. Tether deliberately has no task tracker and relies on Claude Code's own.
- **Test-claim enforcement.** stalegreen's unmasking and receipts are more complete than Tether's silent claim record.
- **Cross-session memory.** claude-mem, agentmemory and engram remember across sessions and machines. Tether's ledger is per session; cross-session recurrence is on the roadmap.
- **Maturity.** planning-with-files is at v3.29 with many fixed edge cases (Windows hook latency of 7 to 12 seconds before v3.17, model-facing text sent as `systemMessage` before v3.16). Tether is v0.1.

## 5. Consequences for Tether

Tether competes on the five gaps in section 3 and composes with the rest instead of copying it:

1. Keep capture automatic and verbatim (done), and add a requirement list taken from numbered and bulleted items in the user's prompts, so a long spec survives as items, not as a paraphrase.
2. Keep the per-compaction loss receipt (done) and surface it in the restore block and `/tether:report` (done).
3. Add step-based anchoring: every N tool calls in a run, re-inject the active constraints and the task prompt, cache-safe and budgeted. Reset the counter after a post-compaction restore.
4. Keep deterministic reference checks, but silent: in 41 sessions the nudge fired 3 times and was wrong every time, and no session produced a genuinely false reference (`experiment/RESULTS.md`).
5. Run and publish a long-horizon autonomous experiment: one large task prompt, auto-compaction forced several times with `CLAUDE_CODE_AUTO_COMPACT_WINDOW=100000`, hidden tests, recall and fabrication probes, cost per successful run, against a no-plugin baseline.
6. Work alongside `/goal`, Ralph, planning-with-files and stalegreen: Tether does not block stopping, does not own task state, and does not rewrite commands, so it does not fight them.
7. Learn from their fixed bugs: measure hook latency on Windows (one Node process per event, no shell), and always send model-facing text as `additionalContext`.
