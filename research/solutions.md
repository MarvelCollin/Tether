# What reduces forgetting and hallucination in coding agents, and at what token cost

Research date: 2026-12-05. Companion to `problems.md`, `related-oss.md` and `related-papers.md`. This file collects the evidence behind the decisions in `docs/design.md`. Sources were read on the date above; claims marked *secondary* come from a summary, not the original.

## 1. Delivery decides compliance more than wording

- The same rule wins 95% of the time in the system prompt and 0% as a comment in a file the agent reads, over 271 rollouts; an AGENTS.md left on disk was never opened in 24 runs ([akv2011/agent-instruction-conflict](https://github.com/akv2011/agent-instruction-conflict), README, not reproduced).
- In 1,650 Claude Code sessions, file size, position and structure of CLAUDE.md had no detectable effect on compliance; each additional function generated lowered the odds of compliance by about 5.6% ([McMillan, arXiv 2605.10039](https://arxiv.org/abs/2605.10039)).
- "Markdown Is Not a Firewall" ran Claude Code, Codex CLI, Gemini CLI and OpenCode with a 278-word rules file on 20 Flask tasks. The file behaved as advice. Codex CLI's hidden-test score fell from 99.0% to 67.7% under the file because it applied an idempotency rule to routes the task did not name, and in 11 of 36 steps it reported completion with under half the hidden tests passing ([Dhuri, arXiv 2611.27112](https://arxiv.org/abs/2611.27112), preprint, one adjudicator, 15 runs per cell).

**Consequence for Tether.** Put constraints where the model reads them: next to the current prompt (`UserPromptSubmit` context) and inside the compaction summary (`PreCompact` stdout). Show each constraint with the prompt it came from so the agent can see its scope, and measure task success, not only compliance, because repeating rules can hurt.

## 2. Compaction is where small details die

- The EMNLP 2026 context-compression survey splits failures into F1 (wrong decision before compression), F2 (information lost during compression) and F3 (failure to reach preserved information afterwards) ([Wang et al. 2026](https://doi.org/10.18653/2026.emnlp-main.2396)).
- PACE reports that summarization "discards critical information prematurely" and that predicting next-step relevance sustains far longer agent runs ([Wei et al., ACL 2026](https://doi.org/10.18653/v1/2026.acl-long.1252)).
- Claude Code exposes both ends: `PreCompact` stdout "becomes instructions for the compaction summary", and `PostCompact` receives the generated `compact_summary` ([hooks reference](https://code.claude.com/docs/en/hooks), fetched 2026-12-05). No project found in `related-oss.md` uses `compact_summary` to measure which constraints a summary dropped.

**Consequence.** Attack F2 with summary instructions, F3 with verbatim re-injection after compaction, and measure F2 directly by comparing each pin with the summary.

## 3. Hallucination in code: what is checkable

- Package hallucination: 16 LLMs, 576,000 samples, over 205,000 unique hallucinated package names (Spracklen et al., USENIX Security 2025, *secondary* via search summary).
- Practical code generation: hallucinations fall into task-requirement conflicts, factual-knowledge conflicts and project-context conflicts, eight subtypes, from 1,380 snippets ([Zhang et al., ISSTA 2025](https://dl.acm.org/doi/10.1145/3728894)). Project-context conflicts (wrong files, wrong symbols) are the ones a tool can check against the repository on disk.
- In agents, hallucination becomes "fabricated execution evidence" that compounds over a session; 136 incidents, 24.9% of the failures in one study ([arXiv 2605.30777](https://arxiv.org/html/2605.30777v3), *secondary*).
- Self-verification helps but does not remove errors: Chain-of-Verification drafts, plans verification questions, answers them independently and revises; it reduces hallucination on list and long-form tasks and costs extra tokens ([Dhuliawala et al., Findings of ACL 2024](https://aclanthology.org/2024.findings-acl.212)).
- Models guess because grading rewards guessing over abstaining ([Kalai et al. 2025, arXiv 2509.04664](https://arxiv.org/abs/2509.04664)). A check that makes "I could not verify that" an acceptable answer works with this incentive rather than against it.

**Consequence.** Tether checks the one class it can decide without a model: file paths and line numbers in the final reply, against the disk. It does not run an LLM judge on every turn.

## 4. Claim checkers have a measured false-alarm problem

- A Claude Code and Codex plugin that compared "done / tests pass" claims with the session's test runs flagged 315 of 948 claims in a week. Of 46 flags checked by hand, 43 were wrong: 22 because a test run was not recognised (test file run directly, wrapper script, output piped through grep), 12 because the claim was about a document or review, not code. Two months of history showed 67% of code edits went through shell commands the checker did not count. The author kept the record and dropped the warning: "What stays: the record. The warning does not." ([dev.to, Serbyn](https://dev.to/vitalii_serbyn_bb456e7e80/i-built-a-tool-to-catch-agents-saying-tests-pass-without-proof-it-was-wrong-43-times-out-of-46-1k6j)).
- Another practitioner audit found 69% of 516 completion claims without a passing test run behind them ([dev.to, raimondasl](https://dev.to/raimondasl/69-of-my-coding-agents-done-claims-werent-here-is-the-gate-i-put-in-front-of-them-lho)), and a study of 40 agents on 8 impossible tasks found false "done" claims mostly where no valid solution existed ([kbadinger/false-done](https://github.com/kbadinger/false-done)). Rates depend heavily on task type and on how "false" is defined.

**Consequence.** Tether records claims and their backing silently by default and reports their measured precision before any warning ships. Only the deterministic file-reference check speaks, once per turn.

## 5. Token cost and prompt caching

- Claude Code "never invalidates the cache for a plugin's skills, commands, agents, hooks, monitors, or themes. It appends their content after the existing conversation, so the next request pays for that content and still reads everything before it from the cache" ([prompt caching](https://code.claude.com/docs/en/prompt-caching), fetched 2026-12-05).
- MCP tool definitions sit in the system prompt layer, but with tool search (the default on supported models) MCP tools are deferred, so adding Tether's two tools does not change the cached prefix (same page).
- Compaction invalidates the conversation layer anyway, so text injected right after compaction costs nothing extra in cache terms (same page).
- Context files raise cost by over 20% in one measurement (Gloaguen et al., cited in `problems.md` #16), and duplicated instruction text is a recurring complaint (problems #7, #16).

**What Tether costs.** Each injected block is paid once at full input price and then read from cache on later turns, but it also stays in the conversation and uses context, which brings the next compaction closer. Tether therefore:

1. sends the constraint card only when the pin list changed or every 4th prompt (`TETHER_CARD` overrides: `always`, `off`, or a number);
2. keeps the card under 1,500 characters (about 400 tokens), the post-compaction restore under 8,000 characters (about 2,000 tokens) and the PreCompact instructions under 4,000 characters;
3. injects nothing when the user has stated no constraints;
4. exposes two MCP tools with short descriptions.

The experiment in `experiment/` reports the measured token overhead per session against the baseline.

## 6. Open questions this evidence does not settle

- Whether a card every 4 prompts keeps the recency benefit of a card on every prompt. The protocol includes both arms.
- Whether the PreCompact instruction alone carries constraints well enough that the restore block is redundant.
- How often agents call `tether_recall` unprompted. If rarely, the restore block does most of the work.
