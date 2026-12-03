# Problems with long-lived memory and context in AI coding agents

Research date: 2026-12-03. Scope: Claude Code, Cursor, GitHub Copilot, Windsurf (now Devin Desktop), Cline and Roo Code, Codex CLI, Gemini CLI, Aider, Continue and Zed, plus the memory tools built around them. This file covers problems only. It does not design a product.

## How the evidence was gathered

- **GitHub issues.** I ran title-only searches (`gh search issues "<term>" --repo <repo> --match title`) with 27 terms on `anthropics/claude-code` and 6 to 17 terms on each of `openai/codex`, `google-gemini/gemini-cli`, `cline/cline`, `RooCodeInc/Roo-Code`, `continuedev/continue`, `zed-industries/zed`, `Aider-AI/aider`, `microsoft/vscode` and `microsoft/vscode-copilot-release`. Terms included `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `copilot-instructions`, `clinerules`, `memory`, `memory bank`, `forget`, `forgets`, `compact`, `compaction`, `condense`, `summarization`, `ignores instructions`, `ignoring`, `rules`, `custom instructions`, `repeat`, `same mistake`, `repeatedly`, `stale`, `outdated`, `sync`, `machines`, `prompt injection`, `language`. After deduplication the corpus held 4,287 Claude Code issues, 1,162 Codex, 704 Copilot, 406 Gemini CLI, 321 Zed, 134 Cline, 111 Roo, 44 Aider and 42 Continue.
- **Cursor forum.** `getcursor/cursor` issue search is not available, so I used the forum's public search (`forum.cursor.com/search.json?q=<term> in:title`) with 33 terms. That gave 1,867 distinct topics.
- **Classification.** Each title was matched against one regular expression per problem (for example, an instruction-file word plus a non-compliance word). I removed obvious noise: RAM "memory" leaks, `.gitignore`-style ignore files, crash reports, Copilot "request failed" errors, and a burst of 52 near-identical "Ignored instructions: complaint N of 100" issues one user filed in Claude Code.
- **What the counts mean.** They are **approximate lower bounds of title-level reports**. Titles that phrase a problem differently are missed, one issue can fall into several problems, and the GitHub search API returns at most 1,000 results per query. Claude Code dominates partly because its tracker is the largest and most active. These are not usage-normalized rates. I read the bodies and top comments of about 60 high-signal threads by hand for root causes and quotes.
- **Secondary sources** (Hacker News, blogs, vendor write-ups) are marked as secondary. **Severity** ratings are my judgment from the reports.

## Summary table

Counts are title-matched reports per platform. CC = Claude Code, Cur = Cursor forum, Cdx = Codex, Cop = Copilot (VS Code plus copilot-release), Gem = Gemini CLI, Cl = Cline, Roo, Zed, Aid = Aider, Con = Continue. A blank platform means zero title matches, not proof that the problem is absent.

| # | Problem | How often reported (approx.) | Platforms reported on | Tools that address it | Gap |
|---|---|---|---|---|---|
| 1 | Rules in instruction files are loaded but not obeyed | ~624 titles (CC 363, Cur 101, Cop 53, Cdx 50, Gem 31, Cl 16, Roo 4, Zed 3, Aid 2, Con 1). CC meta-issue #13689 links 87 distinct reports | All 10 | PreToolUse hooks, limpet, TellOnce enforce mode, seatbelt, RuleReceipt (audit after the fact), robo-cortex pre-commit | Hooks gate only tool calls. About 57% of real rules have no tool call to intercept (RuleReceipt's measurement). Judges reach AUROC about 0.6 |
| 2 | Repeated corrections that do not stick | ~276 titles (CC 213, Cdx 25, Cur 19, Cop 11, Gem 3, Aid 2, Cl 1, Roo 1, Zed 1) | CC, Cur, Cdx, Cop, Gem, Cl, Roo, Zed, Aid | TellOnce, claude-reflect, distil, adaply-loop, dsh-habit-miner, claude-reflect-system, Claude Code auto memory `feedback` type | Capture and enforcement exist. Automatic escalation based on measured recurrence, with replay-verified hooks, is not implemented anywhere (distil lists it as future work) |
| 3 | Compaction and summarization lose rules, task state and work | ~223 titles (CC 113, Cdx 82, Cop 10, Cl 8, Cur 5 strict or about 22 broad, Roo 4, Zed 1) | CC, Cdx, Cur, Cop, Cl, Roo, Zed | PreCompact and SessionStart hooks, seatbelt, claude-mem, deja-vu, Claude re-reads the root CLAUDE.md after `/compact` | Only Claude Code exposes compaction hooks broadly. No tool keeps a tool-neutral "pinned constraints plus task ledger". Summaries revive obsolete instructions |
| 4 | Context rot: adherence decays as the session grows | 16 titles (CC 13, Cur 3). Strong research evidence (Chroma, NoLiMa, IFScale, Laban et al., arXiv 2605.10039) | CC, Cur, Cdx (body text), Cl (maintainer reply) | Re-injection hooks, earlier compaction, sub-agents, fresh sessions | No tool measures the decay per session and acts on it. Cursor staff confirm the trigger is around 90% of the window |
| 5 | Stale or wrong memory drives confident false claims | ~82 titles for stale and contradiction combined (CC 63, Cdx 11, Cur 6, Cop 1, Gem 1) | CC, Cdx, Cur, Cop, Gem, mem0 and claude-mem users | robo-cortex and Kage (git blob anchors), Copilot Memory (citations checked against code, 90-day expiry), deja-vu (warns when referenced files changed), ClawMem decay | Staleness against systems outside the repo (PR state, CI, deploys, tickets) is unchecked by any tool |
| 6 | Contradicting and superseded memories and rules | Included in #5. Also mem0 #4956 (24 comments), #5352 (54 comments), CC #85477, #58096 | CC, Cdx, Gem, Cop, Cur, mem0, Letta | ClawMem contradiction judge (off by default), Graphiti temporal edges, Claude `/doctor prompt-audit`, tenet, Amnesia | No runtime precedence across layers (system prompt, CLAUDE.md, rules, memory, AGENTS.md, IDE rules). mem0 v3 is ADD-only by design |
| 7 | Instruction and memory bloat, silent truncation | ~44 titles (CC 31, Cdx 6, Cur 6, Zed 1). Thoughtworks Radar "Agent instruction bloat" (Caution) | CC, Cdx, Cur, Zed, Cop | `/context`, `/doctor`, tenet audit, rulix, Claude's 200-line guidance | Truncation is silent or vague in Codex and Claude. Nobody prunes based on which rules actually changed behavior |
| 8 | Silent delivery failure: no proof of what was loaded | ~164 titles on visibility (CC 82, Cur 32, Cdx 16, Zed 11, Cop 9, Gem 7, Cl 4, Con 2, Roo 1). CC #82056 has 80 comments | All 10 | `InstructionsLoaded` hook and `/context` (Claude only), Cursor context-usage panel | No cross-tool "load receipt". Users cannot tell "not loaded" from "loaded and ignored" |
| 9 | Scope and propagation: sub-agents, worktrees, monorepos, wrong store | ~254 titles (CC 111, Cdx 48, Cur 42, Cop 20, Cl 11, Gem 10, Roo 7, Zed 5) | 8 of 10 | Per-tool settings (`autoMemoryDirectory`, Claude Code `claude-md-and-agents-md`) | Every tool resolves scope differently. No tool reports which scopes a session actually saw |
| 10 | Loss across sessions ("Groundhog Day") | ~102 titles (CC 65, Cur 26, Cdx 7, Cop 1, Cl 1, Aid 1, Con 1). CC #34556 has 114 comments | 7 of 10 | claude-mem (121k stars), Cline Memory Bank, deja-vu, Basic Memory, Serena memories, Letta, built-in auto memory | Mostly addressed for recall. Weak at "what is done vs pending" (CC #39961, Cline #5790) |
| 11 | Loss across machines | ~60 titles (CC 43, Cdx 11, Cur 3, Cop 1, Gem 1, Zed 1). CC #25739 has 52 reactions | CC, Cdx, Cur, Cop | claude-sync, claude-context-sync, Letta Cloud, Copilot Memory (server side), Cursor User Rules (cloud since 0.50) | Claude and Codex learned memory is machine-local and keyed by absolute path |
| 12 | Cross-tool fragmentation of rules and memory | CC #6235 "Support AGENTS.md" has 6,696 reactions and 410 comments. AGENTS.md support requests in 8 of 10 trackers | All 10 | AGENTS.md (60k+ repos), ruler (3.0k stars), rulesync (1.7k), deja-vu, claude-mem, TellOnce, RuleReceipt, mem0 OpenMemory MCP | Rule text can be shared. Learned memory (auto memory, Cursor Memories, Codex memories, Copilot Memory, Windsurf memories) cannot |
| 13 | Memory poisoning and instruction-file injection | ~33 titles (CC 24, Cdx 5, Gem 2, Cur 1, Zed 1) plus papers and disclosures (Rules File Backdoor, Windsurf SpAIware, MINJA, Bad Memory) | CC, Cdx, Cur, Cop, Windsurf, Gem | A-MemGuard (research), Copilot Memory rejects secrets and control tokens, ClawMem framing of facts as background, SonarQube hidden-character checks | No coding-memory tool tracks the provenance of each memory (who or what wrote it, from which content) or quarantines untrusted writes |
| 14 | Retrieval misses, including cross-language | Thin in issue titles. CJK search returns 0 hits in claude-mem #3859 and #3801 and Basic Memory #1294. mem0 #3707 stores Chinese chats as English memories. Paper: 33% retrieval drop when query and document languages differ | CC, mem0, claude-mem, Basic Memory, Cur | Multilingual embeddings (BGE-M3), trigram tokenizers, claude-reflect's language-agnostic detection | No coding-memory tool normalizes or bridges languages at write or read time. Evidence is thin, so this needs validation |
| 15 | Output-language rules drift | ~85 titles (CC 75, Cop 3, Zed 3, Gem 1, Roo 1, Con 1, Cur 1). CC #96326 has 45 reactions | CC, Cop, Gem, Cur, Zed, Roo, Con | None effective. limpet's language rule scored AUROC 0.51 ("no signal") | Open. A language check on output is cheap and mechanical, but no memory tool does it |
| 16 | Token and cost overhead of memory itself | Examples: CC #63903 (11k to 16k token memory preamble), Cursor 471K tokens of duplicated AGENTS.md, Codex memory generation draining quota (#19732). Paper: context files raise cost by over 20% | CC, Cur, Cdx | `/context`, Cursor context-usage panel, Codex rate-limit gate on memory passes | No tool reports the cost of each memory against its effect |
| 17 | Vendor churn and lock-in of built-in memory | Cursor Memories UI removed in 2.1 and memories wiped on window reload. Claude's AGENTS.md support depended on a remote switch (CC #95690, HN 486 points) | Cur, CC, Cdx | Third-party stores that live outside the vendor (Basic Memory, deja-vu, claude-mem, mem0) | Built-in memory features change or vanish without migration paths |

---

## 1. Rules in instruction files are loaded but not obeyed

**What it is.** The rule is in context, and the agent can often quote it, but it still acts against it. This is the single most reported problem.

**Root cause.** Every vendor states that instruction files are advisory context, not enforcement. Anthropic's docs say: "Claude treats CLAUDE.md files and auto memory as context. They aren't enforced configuration. To block an action regardless of what Claude decides, use a PreToolUse hook instead" ([memory docs](https://code.claude.com/docs/en/memory)). Cursor staff say the same: rules "are loaded into the model context, but LLMs can't guarantee 100% compliance. They work probabilistically" ([Cursor forum](https://forum.cursor.com/t/cursor-often-forgets-mdc-instructions/151718)). A Cline maintainer points to "context dilution, where the longer the context gets, the more likely the model is to forget parts of it" ([cline #7414](https://github.com/cline/cline/issues/7414)). A controlled study of 1,650 Claude Code sessions found that file size, instruction position, file architecture and contradictions in adjacent files had **no detectable effect** on compliance (Bayes factors 0.05 to 0.10 supporting the null). The largest effect was within the session: each additional function generated lowered the odds of compliance by about 5.6% ([McMillan, arXiv 2605.10039](https://arxiv.org/abs/2605.10039)). So "write a shorter, clearer file" is not a complete fix.

**Real examples.**
- "Claude Code acts as if CLAUDE.md files don't exist or are optional suggestions" ([CC #2544](https://github.com/anthropics/claude-code/issues/2544), 45 reactions, 37 comments). A commenter: "Without guaranteed adherance, I simply can't allow auto-accept of edits."
- A user with a 700-line rule contract saw every rule broken in a 4.5-hour session, "including rules the model had quoted verbatim moments earlier" ([CC #90542](https://github.com/anthropics/claude-code/issues/90542), 30 comments).
- "If we can't trust it to use our rules how can we rely on any output?" ([Cursor forum, 17 likes](https://forum.cursor.com/t/cursor-just-ignores-rules/69188)). Another poster there says the model "doesn't use 90+% of them on a consistent basis."
- "Gemini-3-pro fails to adhere to instructions in `GEMINI.md` [...] reproducible with almost any non-trivial instructions" ([gemini-cli #13852](https://github.com/google-gemini/gemini-cli/issues/13852)). The dedup bot listed 9 possible duplicates.
- Codex: "ChatGPT 5.1 Codex does not follow directions in AGENTS.md file" ([codex #6666](https://github.com/openai/codex/issues/6666)) and "Codex Desktop repeatedly ignores AGENTS.md rules across three models and seven chats" ([codex #54662](https://github.com/openai/codex/issues/54662)).
- Copilot: "Copilot repeatedly ignores explicit instructions despite confirming it will follow them" ([vscode #301971](https://github.com/microsoft/vscode/issues/301971)).
- Severe outcomes: "41 documented corrections" with unauthorized production restarts and deletions ([CC #49092](https://github.com/anthropics/claude-code/issues/49092)), and a rule violation that "caused WABA suspension, DNS email outage" ([CC #62343](https://github.com/anthropics/claude-code/issues/62343)).

**Frequency.** About 624 title matches across all 10 platforms (query and regex in the method section). The Claude Code meta-issue [#13689](https://github.com/anthropics/claude-code/issues/13689) links 87 distinct non-compliance reports. CC [#53223](https://github.com/anthropics/claude-code/issues/53223) argues the problem is "architecturally unenforced" and that the stale bot keeps closing the issue class.

**Severity.** High. This failure undermines autonomous modes, and it is where production damage reports cluster.

**Platforms.** All 10.

**What partially works today.**
- Deterministic hooks for rules that map to a tool call (Claude Code PreToolUse, Cursor `beforeShellExecution`, Codex execpolicy). RuleReceipt's author parsed 559 public rule files (CLAUDE.md, AGENTS.md, .cursorrules, Copilot and Windsurf files) into 23,704 items. About 63% were not instructions at all, and of the roughly 8,800 real rules only about 43% "could be checked mechanically at all" ([comment on CC #90542](https://github.com/anthropics/claude-code/issues/90542)). Process, tone and "don't claim success without running it" rules cannot be gated by a tool-call hook.
- Model judges: [limpet](https://github.com/noplan-inc/limpet) scores each stop against plain-language rules. On the author's 2,645 labeled stops, AUROC was 0.57 to 0.64, catching "5 to 12% of the bad stops" at a 5% false-positive rate. The README calls it "a cheap nudge, not a wall."
- Tests that fail on a banned pattern. In CC [#89733](https://github.com/anthropics/claude-code/issues/89733), a commenter notes: "every rule whose remedy was 'I will remember' regressed, the one that became a repo test that fails on the banned pattern held."

**Gap.** Rules that cannot be expressed as a tool-call check (about 57% by one measurement) have no reliable enforcement anywhere. No tool tells the user which of their rules are mechanically enforceable and which are prose only.

## 2. Repeated corrections that do not stick

**What it is.** The user corrects the agent, the agent apologizes and promises, and the same mistake comes back later in the session, after compaction, or in the next session. This often holds even after the correction was written into CLAUDE.md or memory.

**Root cause.** It combines #1 (written rules are advisory), #3 (in-chat corrections are lost at compaction) and #10 (nothing carries in-chat corrections forward unless something writes them down). The TellOnce paper measured the gap between remembering and obeying directly. With Mem0 as the memory layer, agents "still violate 57.5% of applicable preference checks" ([Zhou et al., arXiv 2606.13174](https://arxiv.org/abs/2606.13174)).

**Real examples.**
- "Instructions written as explicit hard rules in CLAUDE.md and project memory (MEMORY.md) are loaded into context every session and are consistently not followed. Every time a violation occurs, the rule is re-stated, strengthened, and re-documented. The next session violates it again" ([CC #33603](https://github.com/anthropics/claude-code/issues/33603), 20 comments).
- "163 sessions of logged evidence, same rule broken 3x after explicit acknowledgment" ([CC #89733](https://github.com/anthropics/claude-code/issues/89733)).
- Japanese-language rule: "The user corrected it three times. After each correction, the next reply started in Japanese. It then slipped back into English within the same turn or the turn after" ([CC #96326](https://github.com/anthropics/claude-code/issues/96326), 45 reactions).
- Codex: "for weeks I was under the impression codex isn't adhering to instructions given in AGENTS.md and I kept repeating myself within each session start, only to find out that codex silently truncates" the file ([codex #7138](https://github.com/openai/codex/issues/7138)).
- "Roo just keep forgetting to use uv" ([Roo #4367](https://github.com/RooCodeInc/Roo-Code/issues/4367)). "Keeps forgetting that it's already using Powershell" ([codex #14545](https://github.com/openai/codex/issues/14545)). "Gemini keeps writing linux style commands, completly ignoring GEMINI.md" ([gemini-cli #24738](https://github.com/google-gemini/gemini-cli/issues/24738)). On Cursor, PowerShell mistakes have "to be corrected every time" ([forum, 21 replies](https://forum.cursor.com/t/how-can-i-prevent-cursor-from-making-the-same-mistakes-when-executing-powershell/48389)).
- Copilot, early sign of the same pattern: "Quickly forgets guidance (ie - be more concise)" ([copilot-release #1667](https://github.com/microsoft/vscode-copilot-release/issues/1667)).

**Frequency.** About 276 title matches across 9 platforms (regex: "same mistake", "repeatedly / keeps / again / despite" combined with "ignore / violate / forget / instruction / rule", "repeat myself", "re-explain"). Copilot noise ("request failed" errors) was removed. Body-level mentions are far more common. For example, the bloat-category issue CC [#40867](https://github.com/anthropics/claude-code/issues/40867) reports "~265k tokens" wasted through repeat violations.

**Severity.** High for trust and cost. Each repeat costs tokens and attention, and users describe the effect as the agent "gaslighting" them ([CC #16461](https://github.com/anthropics/claude-code/issues/16461)).

**Platforms.** CC, Cursor, Codex, Copilot, Gemini CLI, Cline, Roo, Zed, Aider.

**What partially works today.** See the niche verdict at the end. Tools exist that capture corrections ([claude-reflect](https://github.com/BayramAnnakov/claude-reflect), 2,005 stars), mine repeats from transcripts ([distil](https://github.com/danielcalvolopez/distil), [adaply-loop](https://github.com/Shine-5705/adaply-loop), [dsh-habit-miner](https://github.com/SimpleStar666/dsh-habit-miner)), and enforce learned rules ([TellOnce](https://github.com/YujunZhou/tellonce)). Claude Code's own auto memory now saves a `feedback` type for "corrections you give Claude and approaches you confirm" ([docs](https://code.claude.com/docs/en/memory)).

**Gap.** Detection is still weak. distil measured about 40% precision, and its one real lesson (7 restatements of "don't commit or merge on your own") was never grouped, because the corrections "share almost none" of the same words ([distil README](https://github.com/danielcalvolopez/distil)). Grouping by the corrected agent action, not by wording, is unbuilt. Automatic promotion from memory to a checked rule is also unbuilt.

## 3. Compaction and summarization lose rules, task state and work

**What it is.** When the window fills, the tool summarizes the conversation. Rules given in chat, current task state, file paths and recent commands are dropped or distorted. Sometimes an old instruction comes back as if it were current.

**Root cause.** Summaries are lossy and do not separate binding constraints from narrative. The ACE paper names this "context collapse": "iterative rewriting erodes details over time". In one run the context fell from 18,282 tokens (66.7% accuracy) to 122 tokens (57.1%), below the no-adaptation baseline of 63.7% ([Zhang et al., arXiv 2510.04618](https://arxiv.org/html/2510.04618)). A secondary measurement by the deja-vu author over 43 Claude Code compactions found that about 77% of decision sentences survived, but only 9.8% of file paths, 1.9% of measured numbers and 0.2% of shell commands that had been run ([deja-vu guide](https://vshulcz.github.io/deja-vu/guide/after-compaction.html), vendor data, one machine).

**Real examples.**
- "I have to tell it to re-read this every time it compacts, otherwise it starts doing things in 'common sense' ways that deviate from the 'correct way'" ([CC #6354](https://github.com/anthropics/claude-code/issues/6354), 30 reactions). Another user in [CC #19471](https://github.com/anthropics/claude-code/issues/19471): "After 11 compactions in a single session, Claude completely forgot project-specific rules from CLAUDE.md."
- Codex: "Auto compaction causes GPT-5-Codex to lose the plot. It forgets it is mid-task, forgets it has edited files and stops" ([codex #5957](https://github.com/openai/codex/issues/5957), 33 comments). "Context compaction forgets AGENTS rules: task progress can jump from 97% back to 42%" ([codex #25792](https://github.com/openai/codex/issues/25792)).
- Obsolete instructions revived: "After automatic mid-turn compaction, the receiving agent reverted to an older, already-completed instruction" ([codex #42695](https://github.com/openai/codex/issues/42695), 28 comments, reproduced on Windows and macOS). Also "Compaction resume incorrectly presents stale latest user prompt as current active instruction" ([codex #27731](https://github.com/openai/codex/issues/27731)).
- Cursor: "when it summarizes [...] the LLM forgets what I was doing. This is making it so that Cursor increases the work I have to do re-explaining" ([forum, 15 likes](https://forum.cursor.com/t/summarizing-context-resets-context-in-chat/77724)).
- Copilot: custom instructions "are not longer present and not mentioned in the conversation summary" (VS Code maintainer, [vscode #262858](https://github.com/microsoft/vscode/issues/262858)). Another user reports `/compact` deleting the whole session ([vscode #299477](https://github.com/microsoft/vscode/issues/299477)).
- Cline: compaction "at 160k tokens loses critical context and causes Cline to restart completed work" ([cline #5790](https://github.com/cline/cline/issues/5790)).
- Lost safety state: "Context compaction silently discards pending user approval checkpoints, allowing irreversible actions to proceed" (CC title match in the compaction set).

**Frequency.** About 223 title matches (CC 113, Codex 82). The Cursor count is 5 with the strict regex and about 22 with the broader one, because Cursor users write "summarizing" without a loss verb. CC [#34556](https://github.com/anthropics/claude-code/issues/34556), "Persistent Memory Across Context Compactions (59 compactions, built our own)", has 114 comments.

**Severity.** High. Damage happens silently and mid-task.

**Platforms.** CC, Codex, Cursor, Copilot, Cline, Roo, Zed.

**What partially works today.** Claude Code now re-reads the project-root CLAUDE.md after `/compact`, but not rules given only in chat, nested files or path-scoped rules ([docs](https://code.claude.com/docs/en/memory)). Claude Code has PreCompact and PostCompact hooks, which community memory layers use ([CC #47023](https://github.com/anthropics/claude-code/issues/47023), 44 comments). [seatbelt](https://github.com/dripston/seatbelt) re-injects CLAUDE.md after compaction, after resume and past a token depth. Codex users ask for "preserve the last 5 operational steps verbatim" ([codex #29356](https://github.com/openai/codex/issues/29356)).

**Gap.** No tool-neutral mechanism keeps binding constraints and task state outside the summary and marks summary content as historical. Supersession inside summaries is unhandled. In CC #89733, a commenter warns that "a polished summary of 'we agreed X' competes with the live rule. If both look equally Current, the summary often wins."

## 4. Context rot: adherence decays as the session grows

**What it is.** Quality and rule-following drop well before the window is full, even without compaction.

**Root cause, from research.**
- Chroma tested 18 models. Performance fell with input length in every experiment, and lower similarity between the needle and the question made the decline steeper. Full LongMemEval prompts (about 113k tokens) scored below focused prompts (about 300 tokens) for every model ([Hong, Troynikov and Huber, Chroma, July 2025](https://www.trychroma.com/research/context-rot)).
- NoLiMa: at 32K tokens, 11 of 13 models fell below 50% of their short-context baselines. GPT-4o dropped from 99.3% to 69.7% ([Modarressi et al., ICML 2025](https://arxiv.org/abs/2502.05167)).
- "Lost in the Middle": accuracy follows a U shape. Information in the middle of a long context is used worst ([Liu et al., TACL 2024](https://arxiv.org/abs/2307.03172)).
- Multi-turn degradation: an average drop of 39% when instructions arrive over several turns, mostly from "a significant increase in unreliability" ([Laban et al., arXiv 2505.06120](https://arxiv.org/abs/2505.06120)).
- Instruction density: even the best models reach only 68% accuracy with 500 simultaneous instructions, with a bias toward earlier instructions ([IFScale, arXiv 2507.11538](https://arxiv.org/abs/2507.11538)).
- Anthropic describes an "attention budget" in which every new token "depletes this budget by some amount" ([Effective context engineering for AI agents, Sept 2025](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)).
- The per-step compliance decline in arXiv 2605.10039 (#1) is the coding-agent version of the same effect.

**Real examples.** "Claude Code degrades severely after ~6 hours: autonomous destructive actions, ignores instructions, corrupts data" ([CC #32963](https://github.com/anthropics/claude-code/issues/32963)). "CLAUDE.md language/dialect instructions drift during long sessions" ([CC #51686](https://github.com/anthropics/claude-code/issues/51686), 19 comments). Codex: "starts happening after 50% context window utilization to me" ([codex #5957 comment](https://github.com/openai/codex/issues/5957)). Cline: rules are ignored "after about five or six interactions" ([cline #7414](https://github.com/cline/cline/issues/7414)). On Cursor, a user cites the Chroma report to ask for earlier summarization. Cursor staff reply that background compaction starts "around 90% of the window" ([forum](https://forum.cursor.com/t/auto-summarization-triggers-too-late-model-quality-degrades-long-before-the-context-limit-context-rot/166182)).

**Frequency.** Only 16 title matches, because users report the symptom (#1, #2) rather than the cause. The research evidence is strong.

**Severity.** Medium to high. It is the hidden driver behind #1 and #2.

**Platforms.** CC, Cursor, Codex, Cline (from bodies and replies).

**What partially works today.** Fresh sessions, sub-agents, earlier compaction, re-injection hooks, and Anthropic's "just in time" retrieval advice. Secondary tools such as "Contextrot" ([HN](https://news.ycombinator.com/item?id=48794873)) analyze where a session degraded, after the fact.

**Gap.** No tool watches rule adherence live and acts (re-inject, warn, suggest a handoff) when the observed violation rate rises within a session.

## 5. Stale or wrong memory drives confident false claims

**What it is.** A memory was true once ("tested", "PR held as draft", "flag is off") and is now false. The agent states it as current fact or uses it as an authorization boundary.

**Root cause.** Memories are stored as prose with no link to the thing they describe, and age is a poor proxy for truth. One user put it this way: "age is the wrong signal. A memory can be one day old and false, or a year old and perfectly true. What separates them is whether the claim is checkable against something outside the machine." In an audit of 156 memories across 8 stores, they found 7 "provably stale, the oldest by 119 days", each "resolvable with a single `gh pr view`" ([comment on CC #75405](https://github.com/anthropics/claude-code/issues/75405)). Codex's memory consolidation prompt "deletes memory only when the inputs behind it are deleted", so stale memories survive ([codex #39223 comment](https://github.com/openai/codex/issues/39223)). LongMemEval lists "knowledge updates" as one of five core memory abilities and found a 30% accuracy drop in commercial assistants across sustained interactions ([Wu et al., ICLR 2025](https://arxiv.org/abs/2410.10813)). MemoryAgentBench concludes that "forgetting out-of-date memory poses a significant challenge on memory agents" ([Hu et al., arXiv 2507.05257](https://arxiv.org/html/2507.05257)).

**Real examples.**
- Claude reported a pipeline "technically ready for QPU dispatch based on a prior session's summary stored in its memory, without verifying on-disk evidence". One dataset "had never been run" ([CC #75405](https://github.com/anthropics/claude-code/issues/75405)).
- "Agent uses stale memory from merged PRs, causing unnecessary resource waste" and "Briefed sub-agents with a stale fact the user had already changed" (CC titles in the stale set).
- "Auto-mode classifier treats a stale memory note as a standing authorization boundary" ([CC #71525](https://github.com/anthropics/claude-code/issues/71525)).
- "Codex Desktop loads global AGENTS.md but stale memory overrides its explicit rule" ([codex #39223](https://github.com/openai/codex/issues/39223)).
- Cline Memory Bank: when a function signature is refactored, "the Markdown bank" keeps the old contract ([cline #14260 comment](https://github.com/cline/cline/issues/14260)).
- Cursor: "Rules/Skills context served from stale agentEnvironment cache after rule files are deleted" ([forum](https://forum.cursor.com/t/rules-skills-context-served-from-stale-agentenvironment-cache-after-rule-files-are-deleted/170207)).

**Frequency.** About 82 title matches for stale and contradiction together (CC 63, Codex 11, Cursor 6). Many more reports appear as "false success" or "fabricated status" (the fabrication title set holds 107 CC issues, but those mix causes).

**Severity.** High. Stale "done" or "safe" claims lead directly to wrong actions.

**Platforms.** CC, Codex, Cursor, Copilot, Gemini CLI, plus users of mem0 and Cline Memory Bank.

**What partially works today.**
- Git-anchored staleness. [robo-cortex](https://github.com/robotel-limited/robo-cortex) records the git blob hash of linked files and flags `needs_review` when they change, and a pre-commit hook can block commits that touch code tied to an unreviewed memory. The brief also names Kage for this.
- Copilot Memory stores citations and checks "the fact's citations against the current branch". It upvotes memories it validates, downvotes wrong ones, and expires them after 90 days without validation. GitHub states this is "Copilot's judgment, not a system guarantee", and that facts can be captured "from pull requests closed without merging" ([GitHub docs](https://docs.github.com/en/copilot/concepts/agents/copilot-memory)).
- [deja-vu](https://github.com/vshulcz/deja-vu) warns when referenced workspace files changed after the session and marks reverted approaches as rejected.
- [ClawMem](https://github.com/yoloshii/ClawMem) applies decay by content type and surfaces stale notes at session start.

**Gap.** All of these check memories against the repository or against age. None check claims about systems outside the repo (PR state, CI result, deploy status, ticket state, feature flags) before the memory is used. That is exactly the failure class in CC #75405 and #71525.

## 6. Contradicting and superseded memories and rules

**What it is.** Two layers disagree: a user rule against a project rule, CLAUDE.md against memory, an old memory against a new one, the vendor system prompt against the user file. The agent picks one arbitrarily or merges them badly.

**Root cause.** No tool has a precedence model across layers. Anthropic documents: "if two instructions contradict each other, Claude may pick one arbitrarily", and for user rules against project rules, "Neither set overrides the other [...] Claude may follow either one" ([docs](https://code.claude.com/docs/en/memory)). mem0's April 2026 algorithm is "Single-pass ADD-only extraction [...] no UPDATE/DELETE. Memories accumulate [...] nothing is overwritten" ([mem0 README](https://github.com/mem0ai/mem0)). Its maintainers closed the related conflict-resolution issues as not planned ([mem0 #5352](https://github.com/mem0ai/mem0/issues/5352)). MemoryAgentBench found that "all methods fail on the multi-hop situation (with achieving at most 28% accuracy)" for multi-hop fact consolidation ([arXiv 2507.05257](https://arxiv.org/html/2507.05257)).

**Real examples.**
- "ADD-only extraction in v3 may surface stale/contradictory facts for time-sensitive attributes" ([mem0 #4956](https://github.com/mem0ai/mem0/issues/4956), 24 comments). A community workaround thread on "time-blindness, semantic conflicts, and missing CRUD" has 54 comments ([mem0 #5352](https://github.com/mem0ai/mem0/issues/5352)). One commenter there notes that "polar opposites (like 'dark mode on' vs 'dark mode off') can look semantically identical" to embeddings.
- "Inconsistent behavior when conflicting saving policies exist across CLAUDE.md memory levels" ([CC #58096](https://github.com/anthropics/claude-code/issues/58096)). "CLAUDE.md is wrapped with two contradictory system instructions" (CC #56760). "Prompt suggestion system prompt contradicts CLAUDE.md customization" (CC title in the stale set).
- After a correction, "it writes contradicting rules instead of" fixing the existing one (CC title in the stale set).
- Copilot "injects hardcoded markdown-file restrictions that conflict with repo agent instructions" ([vscode #307633](https://github.com/microsoft/vscode/issues/307633)). Cursor: "Cloud agent system prompt opening PR as ready overrides local rules in agents.md" ([forum](https://forum.cursor.com/t/cloud-agent-system-prompt-opening-pr-as-ready-overrides-local-rules-in-agents-md/177324)).
- Gemini CLI: "it gets confused with the GEMINI.md file in the working directory and the GEMINI.md file in the .gemini folder" ([gemini-cli #24387](https://github.com/google-gemini/gemini-cli/issues/24387)).
- A user keeps a standing memory rule to "check it against every other layer for conflicts", "because no tooling does it" ([CC #85477 comment](https://github.com/anthropics/claude-code/issues/85477)).

**Frequency.** Included in the 82 of #5. These reports concentrate in heavy users and memory-library trackers.

**Severity.** Medium to high. Arbitrary choices make the agent unpredictable, and contradictions are hard for users to see.

**Platforms.** CC, Codex, Gemini CLI, Copilot, Cursor, mem0, Letta.

**What partially works today.** Claude's `/doctor prompt-audit` looks for "files that contradict each other" in instruction files ([docs](https://code.claude.com/docs/en/memory)). [Graphiti](https://github.com/getzep/graphiti) stores facts as edges "with temporal validity windows", tracking "what's true now and what was true before" (the Zep paper reports 94.8% against MemGPT's 93.4% on DMR, [arXiv 2501.13956](https://arxiv.org/abs/2501.13956)). ClawMem "Detects contradictions [...] auto-decaying superseded ones", but only "when a contradiction judge is configured", and it is otherwise "disabled". [tenet](https://github.com/Hirannad/tenet) stores decisions with a "reversal condition". [Amnesia](https://github.com/tiny-cloud-ventures/amnesia) audits Claude memory for contradictions.

**Gap.** Supersession as an explicit write (`current`, `superseded_by`, `rejected` with a reason), applied across every layer a session loads (vendor prompt, user, project, path rules, memory, AGENTS.md, IDE rules) and enforced at load time, does not exist. Audits run on demand over files, not on what the model actually received.

## 7. Instruction and memory bloat, silent truncation

**What it is.** Rule files and memory indexes keep growing. Past some size they are cut silently, or they crowd out working context.

**Root cause.** Files grow by small additions and are rarely pruned. A study of 2,303 context files from 1,925 repositories found they are "not static documentation" and change through "frequent, small additions" like configuration code ([Agent READMEs, arXiv 2511.12884](https://arxiv.org/abs/2511.12884)). Hard limits apply without clear signals. Claude Code loads only "the first 200 lines or 25KB of MEMORY.md". Codex's AGENTS.md budget defaults to 32 KiB according to secondary sources ([mer.vin](https://mer.vin/2025/12/openai-codex-cli-memory-deep-dive/)). Thoughtworks put "Agent instruction bloat" on its Radar with a Caution rating (Nov 2026). It notes that instruction files "tend to grow longer over time" and become "long, contradictory, and stale", and it recommends converting rules into "deterministic hooks or checks" ([Radar](https://www.thoughtworks.com/radar/techniques/agent-instruction-bloat)). The ETH study found that context files "tend to reduce task success rates compared to providing no repository context" while "increasing inference cost by over 20%". Developer-written files helped slightly and LLM-generated files hurt ([Gloaguen et al., arXiv 2602.11988](https://arxiv.org/abs/2602.11988)).

**Real examples.**
- "MEMORY.md silently truncated when over size limit, no indication which entries were dropped". The session notice said "22 of 140 lines were cut off". A commenter worked out "why it is the new entries that disappear" ([CC #99403](https://github.com/anthropics/claude-code/issues/99403)).
- "`AGENTS.md` is silently truncated without any warning within the TUI" ([codex #7138](https://github.com/openai/codex/issues/7138), 18 comments). Also "memory_summary.md is silently middle-truncated at 2,500 tokens [...] so newest en[tries are lost]" ([codex #48679](https://github.com/openai/codex/issues/48679)).
- Cursor: one AGENTS.md "injected 9× as always applied rules via symlinked skill dirs: 471K tokens of Rules, context 181% full on first turn" ([forum](https://forum.cursor.com/t/same-agents-md-injected-9x-as-always-applied-rules-via-symlinked-skill-dirs-471k-tokens-of-rules-context-181-full-on-first-turn/176473), confirmed by staff). "Cursor loads all rules from all folders in monorepo and blows past context limits" ([forum](https://forum.cursor.com/t/cursor-loads-all-rules-from-all-folders-in-monorepo-and-blows-past-context-limits/165337)).
- A moderator-style reply to a user with 41 corrections: "Delete the memory. Prune the rules [...] Your added rules and specifications only dilute its trained weights" ([CC #49092](https://github.com/anthropics/claude-code/issues/49092)).

**Frequency.** About 44 title matches (CC 31, Codex 6, Cursor 6, Zed 1). Bloat is also the first answer in most #1 threads.

**Severity.** Medium. It is a silent contributor to #1 and #2, and it costs tokens on every turn.

**Platforms.** CC, Codex, Cursor, Zed, Copilot (Copilot sets no length limit, [docs](https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions)).

**What partially works today.** Claude's guidance to "target under 200 lines per CLAUDE.md file", path-scoped rules, `/context`, `/doctor`, and the MEMORY.md shorten-reminder. HumanLayer's widely cited post recommends a short root file plus pointers (secondary, [humanlayer.dev](https://www.humanlayer.dev/blog/writing-a-good-claude-md)). [tenet](https://github.com/Hirannad/tenet) "counts rules nothing enforces" and counts directives per layer. Some Cursor users push back on the rules-of-thumb ("PSA: You don't need to keep your rules under 10", [forum](https://forum.cursor.com/t/psa-you-dont-need-to-keep-your-rules-under-10-tested-with-50-rules-auto-mode/152692)).

**Gap.** Pruning is guesswork. No tool ties each rule or memory to evidence that it changed behavior (violations before and after, or how often it was retrieved and used) so that dead weight can be removed safely. Truncation warnings exist in Claude Code but do not say which entries were lost.

## 8. Silent delivery failure: no proof of what was loaded

**What it is.** The rule or memory never reached the model, because of a loader bug, a scope mismatch, truncation or a disabled feature. The user cannot tell this apart from #1. This category came out of the evidence and was not in the original list.

**Root cause.** Tools do not expose a per-turn manifest of loaded instructions and memories. A Claude Code issue lists three failure modes that "are indistinguishable from inside a session": the index was truncated, it was not read, or "the fact was written into a different project store" ([CC #82056](https://github.com/anthropics/claude-code/issues/82056), 80 comments). A commenter there asks for a "Load receipt: resolved project/store identity, index revision or hash, bytes/lines available versus loaded".

**Real examples.**
- Cursor: `alwaysApply: true` rules were "placed in the requestable section of the prompt instead of being directly injected". Staff: "This is a genuine bug, not model confabulation" ([forum, 25 posts](https://forum.cursor.com/t/alwaysapply-true-rules-are-being-completely-ignored-now/158551)).
- Continue: rules in `.continue/rules` were not included by default "despite the documentation stating" they would be ([continue #6905](https://github.com/continuedev/continue/issues/6905)).
- Copilot: custom instructions missing after summarization ([vscode #262858](https://github.com/microsoft/vscode/issues/262858)).
- Claude Code: "Task subagents do not load project CLAUDE.md or .claude/rules/, project configuration silently ignored" ([CC #29423](https://github.com/anthropics/claude-code/issues/29423)). Also "Global memory store is never loaded, and the model is not told it exists" ([CC #95308](https://github.com/anthropics/claude-code/issues/95308)) and "session-start memory load skipped after a compaction, first action taken with no rules" ([CC #104588](https://github.com/anthropics/claude-code/issues/104588)).
- Zed: "Agent Panel only loads worktree-root AGENTS.md, nested per-package rules in monorepos are silently ignored" ([zed #60177](https://github.com/zed-industries/zed/issues/60177)).
- Gemini CLI: "AGENTS.md silently not loaded, not in default context.fileName list" ([gemini-cli #28227](https://github.com/google-gemini/gemini-cli/issues/28227)).
- Cursor Memories: "I had over 30+ saved Memories, and one day I realized that the Agent wasn't using them" (they were wiped on window reload, [forum](https://forum.cursor.com/t/memories-get-deleted-when-reloading-window/137462)).

**Frequency.** About 164 title matches about memory visibility or management across all 10 platforms, plus loader bugs counted in #9.

**Severity.** High, because it causes misdiagnosis. Users spend weeks strengthening rules that were never delivered (codex #7138).

**Platforms.** All 10.

**What partially works today.** Claude Code's `/context` and `InstructionsLoaded` hook (which does not fire for AGENTS.md read through the setting, [docs](https://code.claude.com/docs/en/memory)), Cursor's context-usage panel, and Copilot's References list.

**Gap.** No cross-tool, per-turn receipt says which rule files and memories were delivered, in full or truncated, and from which scope. This is cheap to build from hooks and transcripts, and nobody ships it.

## 9. Scope and propagation: sub-agents, worktrees, monorepos, wrong store

**What it is.** Rules or memories apply to the wrong place: not inherited by sub-agents, lost in git worktrees, ignored in nested packages, written to another project's store, or leaking between tools. This category was also not in the original list.

**Root cause.** Each tool resolves scope its own way: path-derived store keys, "nearest file wins", first-match settings, and sub-agents that start without project instructions by design.

**Real examples.** "Auto-memory is inconsistently loaded in git-worktree sessions (same repo, same day)" ([CC #81833](https://github.com/anthropics/claude-code/issues/81833), 21 comments). "Project specific memory to can be stored in the wrong project" (CC title). "v2.1.84+: subagents lose CLAUDE.md context (omitClaudeMd:true), reduced instruction adherence" (CC title). "Codex desktop resumed continuing chat with wrong workspace/cwd and AGENTS.md" ([codex #24855](https://github.com/openai/codex/issues/24855)). "Windows App in WSL mode incorrectly uses Windows AGENTS.md" ([codex #25747](https://github.com/openai/codex/issues/25747)). Copilot "in a multi-root workspace loads .github/copilot-instructions.md and AGENTS.md only f[rom one root]" ([vscode #348442](https://github.com/microsoft/vscode/issues/348442)). "Project-specific context is incorrectly saved to global user memory" ([gemini-cli #6371](https://github.com/google-gemini/gemini-cli/issues/6371)). A user notes that "every `git worktree add` mints a fresh silo for the same project" ([CC #88579 comment](https://github.com/anthropics/claude-code/issues/88579)).

**Frequency.** About 254 title matches (CC 111, Codex 48, Cursor 42, Copilot 20, Cline 11, Gemini 10, Roo 7, Zed 5). This regex is broad, so treat the number as an upper-leaning estimate.

**Severity.** Medium. These are frequent, confusing failures but usually not destructive.

**Platforms.** 8 of 10.

**What partially works today.** Per-tool options such as `autoMemoryDirectory`, `CLAUDE_CODE_PROJECT_DIR_NAME`, Claude Code's `claude-md-and-agents-md` setting, and imports from the home directory.

**Gap.** No stable project identity independent of path, machine and tool, and no report of which scopes a session or sub-agent actually inherited (ties into #8 and #11).

## 10. Loss across sessions ("Groundhog Day")

**What it is.** Each new session starts from zero. The agent re-reads plans, redoes committed work and rediscovers known issues.

**Root cause.** The default carry-over is the instruction file plus, in some tools, an automatically written memory index. Neither records task state reliably.

**Real examples.** The agent "re-implements already-committed code changes [...] consuming 50-75% of each session on redundant work. The user ends up serving as the continuity layer between sessions" ([CC #39961](https://github.com/anthropics/claude-code/issues/39961)). "Feature Request: Persistent Memory Between Claude Code Sessions" ([CC #14227](https://github.com/anthropics/claude-code/issues/14227), 38 comments). Cursor: "Please, I'm begging you devs - add a 'New chat with context' button" ([forum](https://forum.cursor.com/t/please-im-begging-you-devs-add-a-new-chat-with-context-button/45015)). Copilot Chat "forgets previous response and often 'starts from scratch'" ([copilot-release #624](https://github.com/microsoft/vscode-copilot-release/issues/624), 50 reactions, 60 comments, from 2023). A Claude Code issue titled "Persistent memory: ships but is invisible, per-directory, and unverifiable, why a 91k-star third-party replacement exists" ([CC #88579](https://github.com/anthropics/claude-code/issues/88579)) refers to claude-mem, which now has 121k stars.

**Frequency.** About 102 title matches. The demand signal is far larger in tool adoption: claude-mem has 121,417 stars, mem0 69,962, Graphiti 33,267, Serena 31,918, Letta 25,627.

**Severity.** Medium. It is expensive and annoying, but recall tools exist.

**Platforms.** CC, Cursor, Codex, Copilot, Cline, Aider, Continue.

**What partially works today.** Built-in memory (Claude auto memory, Codex memories, Copilot Memory, Cursor Memories, Windsurf memories, Gemini `save_memory`), Cline Memory Bank (a "documentation methodology", not a built-in feature, whose "effectiveness depends entirely on its accuracy", [docs](https://docs.cline.bot/prompting/cline-memory-bank)), claude-mem, deja-vu, Basic Memory, Serena memories, Letta, handoff files written by hooks.

**Gap.** Recall is largely solved. Separating done work from pending work is not. Agents redo completed work after a resume (CC #39961, Cline #5790, Codex #35935 "repeats completed work").

## 11. Loss across machines

**What it is.** Memory learned on one machine does not exist on another, even for the same repo and the same account.

**Root cause.** Claude Code's docs: "Auto memory is machine-local [...] Files are not shared across machines or cloud environments" ([docs](https://code.claude.com/docs/en/memory)). The store key comes from the absolute path, so "Different usernames between machines = different memory subdirectory" ([CC #25739](https://github.com/anthropics/claude-code/issues/25739), 52 reactions). Codex memories are scoped to "the selected machine" ([Codex docs](https://learn.chatgpt.com/docs/customization/memories.md?surface=app)).

**Real examples.** CC #25739. "Sync ~/.claude/ (global CLAUDE.md + memory) across machines" ([CC #39457](https://github.com/anthropics/claude-code/issues/39457)). "Path-independent project identity + memory sync across machines" ([CC #101522](https://github.com/anthropics/claude-code/issues/101522)). "Support account-level memory sync across devices" ([codex #23256](https://github.com/openai/codex/issues/23256)). For Cursor, User Rules have been cloud-stored "since version 0.50", but the help center still said otherwise as late as August 2026 ([forum](https://forum.cursor.com/t/help-center-is-wrong-about-user-rules-being-local-to-this-machine/168642)).

**Frequency.** About 60 title matches with a narrow regex (memory or instruction word plus sync, machine or device).

**Severity.** Medium. The affected group (multi-machine power users) is smaller, but they are the heaviest users.

**Platforms.** CC, Codex, Cursor, Copilot.

**What partially works today.** Community sync tools (claude-sync, claude-context-sync), git-committed memory directories via `autoMemoryDirectory`, Letta Cloud, and Copilot Memory (server side, so it follows the user across devices). Syncing with OneDrive or symlinks breaks in places ([CC #50886](https://github.com/anthropics/claude-code/issues/50886)).

**Gap.** No stable project identity independent of path, so the same repo maps to different stores. Merging two stores that diverged offline (conflicts, supersession) is unaddressed.

## 12. Cross-tool fragmentation of rules and memory

**What it is.** Each tool has its own rules format and its own memory. Users who switch tools or mix them (Claude Code in the terminal, Cursor in the IDE, Copilot for review) duplicate rules by hand and lose learned memory.

**The formats.** CLAUDE.md and `.claude/rules/` plus auto memory (Claude Code). `.cursor/rules/*.mdc`, legacy `.cursorrules`, User Rules and Memories (Cursor). `.github/copilot-instructions.md` and `.github/instructions/*.instructions.md` plus Copilot Memory (Copilot). `.windsurf/rules`, `.windsurfrules`, `global_rules.md`, now also `.devin/rules`, plus auto-generated memories (Windsurf). `.clinerules` plus the Memory Bank pattern (Cline). `.roo/rules` (Roo). AGENTS.md plus `~/.codex/memories` (Codex). GEMINI.md plus `save_memory` and Auto Memory (Gemini CLI). CONVENTIONS files passed with `read:` (Aider). `.continue/rules` (Continue). Rules library and AGENTS.md (Zed).

**Evidence.**
- "I find myself duplicating the contents of CLAUDE.md/AGENTS.md and cursor rules just so I can have consistent memory as I move across tools" ([CC #6235](https://github.com/anthropics/claude-code/issues/6235), 6,696 reactions, the most-reacted issue found in this research).
- "The fragmentation is brutal. I have 12 agent definitions [...] all locked into .claude/ with no portability" ([CC #31005](https://github.com/anthropics/claude-code/issues/31005), 678 reactions).
- AGENTS.md support requests appear in every tracker searched: gemini-cli #12345 and #28227, cline #5033 (18 comments) and #11063, continue #6716, Roo #5966, zed #57690 and #52453, aider #4363, vscode #249387 (55 reactions) and #266120, Cursor forum "AGENTS.md not automatically injected".
- Shared global paths collide: "Antigravity Global Rules and Gemini CLI Global Context Both Write to `~/.gemini/GEMINI.md` Causing Configuration Conflicts". A maintainer replied that "the right way to fix this isn't clear to me" ([gemini-cli #16058](https://github.com/google-gemini/gemini-cli/issues/16058)).
- Drift between duplicated files: VS Code's own team tracks "Reduce drift across Copilot instructions, skills, and design-token sources" ([vscode #335370](https://github.com/microsoft/vscode/issues/335370)).

**How far AGENTS.md solves it.** AGENTS.md is "stewarded by the Agentic AI Foundation under the Linux Foundation" and "used by over 60k open-source projects". It is supported by Codex, Jules, Factory, Aider, goose, opencode, Zed, Warp, VS Code, Devin, Junie, Amp, Cursor, Roo Code, Gemini CLI, Kilo Code, the Copilot coding agent, Windsurf and others ([agents.md](https://agents.md/)). Claude Code reads it natively since v2.1.277, but "only when you have no CLAUDE.md in your working directory or above it" by default ([docs](https://code.claude.com/docs/en/memory)). Before v2.1.281 some sessions, "such as those on Amazon Bedrock or with telemetry disabled, read CLAUDE.md files only" (HN, "Claude Code reads AGENTS.md only when telemetry is on [fixed]", [486 points](https://news.ycombinator.com/item?id=49814947)). Copilot accepts AGENTS.md, or "a single CLAUDE.md or GEMINI.md in the repository root" ([GitHub docs](https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions)). Limits that remain:
1. AGENTS.md covers **shared project rules only**. It has no user-level standard (requests for `~/.agents/AGENTS.md` are open in CC #62371, cline #11063 and zed #57690) and no frontmatter for globs or activation modes, so tools still need their own files for path-scoped rules.
2. It says nothing about **learned memory**. Auto memory, Cursor Memories, Codex memories, Copilot Memory and Windsurf memories stay in each vendor's private store and format.
3. Loader behavior differs per tool: nearest file wins, root only (Zed #60177), CLAUDE.md shadowing, symlinks counted several times (Cursor 471K tokens), silent truncation (Codex).
4. Codex docs say required guidance belongs in AGENTS.md and memories are "a helpful recall layer, not [...] the only source for rules that must always apply" ([Codex docs](https://learn.chatgpt.com/docs/customization/memories.md?surface=app)). So the vendors themselves split rules (shared) from memory (private).

**Which memory tools work across agents and which are locked.**

| Tool | Agents it works with | How |
|---|---|---|
| claude-mem (121k stars) | Claude Code plus adapters for other agents ("one adapter per agent") | hooks plus MCP |
| deja-vu (1.7k) | Claude Code, Codex, Cursor and writes guidance for 15+ harnesses | MCP plus transcript indexing |
| mem0 / OpenMemory | Any MCP client | MCP |
| Basic Memory (4.8k) | Any MCP client | MCP, Markdown files |
| Serena (31.9k) | Any MCP client | MCP, `.serena/memories` |
| Graphiti / Zep (33.3k) | Any MCP client | MCP server |
| Letta (25.6k) | Letta Code and its own agents | own runtime |
| TellOnce | Claude Code, Codex, Copilot CLI ("one shared memory across all three") | hooks |
| RuleReceipt | Reads sessions from Claude Code, Codex, Copilot CLI, Cursor, Antigravity, OpenCode | offline audit |
| claude-reflect | Claude Code, writes to CLAUDE.md and AGENTS.md for Codex and Cursor | hooks plus file sync |
| adaply-loop | Reads Claude Code and Codex logs, writes AGENTS.md | offline |
| limpet | Claude Code and Codex | Stop hook |
| ClawMem | Claude Code, OpenClaw, Hermes | hooks plus MCP |
| ruler (3.0k), rulesync (1.7k) | Many agents | rule-file generation only, no learned memory |
| Claude auto memory, Cursor Memories, Codex memories, Windsurf memories, Gemini `save_memory` | Locked to one tool | built in |
| Copilot Memory | Locked to GitHub Copilot surfaces (cloud agent, code review, CLI, VS Code, app) | built in, server side |
| seatbelt, robo-cortex, tenet, distil | Claude Code focused (robo-cortex is a CLI plus git hooks, so other agents can call it, not verified) | hooks or CLI |

**Severity.** Medium for individual users, high for teams with mixed tools.

**Gap.** Rule text can be shared (AGENTS.md, ruler, rulesync). Learned memory, corrections and their enforcement status cannot move between tools except through MCP stores the agent must remember to query. Push-style injection (the reliable path) needs per-tool hooks, and only Claude Code, Codex, Cursor and Copilot CLI expose usable hooks.

## 13. Memory poisoning and instruction-file injection

**What it is.** Untrusted content writes into persistent memory or rule files, and the payload then runs in every later session.

**Evidence.**
- Rules File Backdoor: hidden Unicode in rules files made Copilot and Cursor add an external script to every generated file. Cursor's position was that managing the risk "falls to users" ([Pillar Security](https://pillar.security/blog/new-vulnerability-in-github-copilot-and-cursor-how-hackers-can-weaponize-code-agents), [The Hacker News](https://thehackernews.com/2025/03/new-rules-file-backdoor-attack-lets.html)).
- Windsurf: "An attacker can invoke the create_memory tool during an indirect prompt injection attack without a human having to approve it" ([Embrace the Red](https://embracethered.com/blog/posts/2025/windsurf-spaiware-exploit-persistent-prompt-injection)).
- "Bad Memory" evaluated Claude Code and Codex with four models. Overwriting memory files from untrusted content "is difficult", but payloads already planted "can attack both current and future sessions" ([Gadgil et al., arXiv 2607.14611](https://arxiv.org/abs/2607.14611)).
- MINJA injects records "by only interacting with the agent via queries and output observations" ([arXiv 2503.03704](https://arxiv.org/abs/2503.03704)). A-MemGuard reports cutting attack success "by over 95%" ([arXiv 2510.02373](https://arxiv.org/abs/2510.02373)).
- Issues: "Security: ~/.claude/CLAUDE.md is writable by any user-level process, enabling persistent prompt injection" (CC title). "Model confabulates 'prompt injection in tool output' and reinforces it via persistent auto-memory" (CC title), which shows that self-poisoning by the agent's own hallucination happens too. "Agentic repository poisoning through destructive configuration tampering" ([codex #22227](https://github.com/openai/codex/issues/22227)).

**Frequency.** About 33 title matches. Most evidence is from security research.

**Severity.** High impact, low observed frequency.

**Platforms.** CC, Codex, Cursor, Copilot, Windsurf, Gemini CLI.

**What partially works today.** Copilot Memory rejects memories with detected secrets or "recognized model-control tokens", and repository facts require write access ([docs](https://docs.github.com/en/copilot/concepts/agents/copilot-memory)). Claude asks for approval of external imports. ClawMem frames injected facts as background knowledge. SonarQube flags hidden characters.

**Gap.** No coding-memory tool records the provenance of every memory (user said it, agent inferred it, copied from a web page or tool output) or requires review for memories derived from untrusted content. Self-poisoning (the agent memorizing its own false conclusion) is unaddressed.

## 14. Retrieval misses, including cross-language

**What it is.** The memory exists but is not found. Causes include the model not opening the right topic file, lexical search failing, or the query being in a different language from the stored text.

**Evidence.**
- Claude Code auto memory loads only the index. Topic files are read "on demand using its standard file tools" ([docs](https://code.claude.com/docs/en/memory)), so retrieval depends on the model choosing to read. Reports: "Claude forgets memorized commands and generates incorrect guesses instead of reading memories" (CC #81092). "Opus 5.5 greps memory instead of reading and applying it" (CC #109598). "Persistent memory files are recited correctly and then not applied" (CC #96419). About 18 title matches.
- Lexical search breaks on CJK. In claude-mem, "CJK (Chinese) full-text search returns 0 results even when matching observations exist" ([claude-mem #3859](https://github.com/thedotmack/claude-mem/issues/3859), also #3801). Basic Memory's "hardcoded unicode61 tokenizer doesn't segment CJK" was confirmed by the maintainer ([basic-memory #1294](https://github.com/basicmachines-co/basic-memory/issues/1294)). In claude-mem, "Natural-language search returns no FTS5 results: every token is ANDed" ([#4696](https://github.com/thedotmack/claude-mem/issues/4696)).
- Extraction changes the language. "The conversation was conducted in Chinese, but in the end, the memory list retrieved from mem0 showed English" ([mem0 #3707](https://github.com/mem0ai/mem0/issues/3707)). mem0's spaCy pipeline "breaks for non-English languages (zh/ja)" ([mem0 #6717](https://github.com/mem0ai/mem0/issues/6717)).
- Research: when query and document languages differ, retrieval drops by 33% (legal) and 14% (travel) with BGE-M3, and more with M-E5. The authors place the failure "mainly in retrieval, not generation" ([Amiraz et al., arXiv 2507.07543](https://arxiv.org/abs/2507.07543)). A second study finds English acts "as a semantic attractor" in multilingual RAG ([arXiv 2511.09984](https://arxiv.org/html/2511.09984v1)).
- Chroma's finding that lower similarity between query and needle speeds degradation (#4) applies to memory recall phrased differently from the stored note.

**Frequency.** Thin in titles. Users rarely know a retrieval miss happened (see #8).

**Severity.** Medium. It is high for non-English users who write memories in one language and ask in another, which is common for bilingual developers.

**Platforms.** CC, Cursor, mem0, claude-mem, Basic Memory, and any embedding-based store.

**What partially works today.** Multilingual embedding models (Basic Memory #1295 asks for BGE-M3 and bge-zh), trigram tokenizers, and claude-reflect's model-based detection that "reads intent, not keywords, so corrections in any language count".

**Gap.** No coding-memory tool stores a language-neutral or bilingual key for each memory, or tests recall across languages. Evidence for this specific failure in coding agents is thin and needs first-hand validation.

## 15. Output-language rules drift

**What it is.** The user's language rule ("reply in Japanese", "neutral Spanish", "comments in English") holds for a while, then slips. It often slips right after the agent reads tool output in another language.

**Evidence.** CC [#96326](https://github.com/anthropics/claude-code/issues/96326) (45 reactions): drift into English "always followed turns whose tool output was English", and "corrections do not hold". Others: "Switches to English mid-session despite Korean-only CLAUDE.md, memory and repeated corrections" (CC title), "Language instruction in CLAUDE.md ('reply only in Hebrew') ignored after auto-compaction" (CC title), Spanish voseo leaking in long sessions (CC #51686, 19 comments), German terms mistranslated (CC #85432). Cursor: the model "constantly writes my comments in the prompt language" despite an English-comments rule ([forum](https://forum.cursor.com/t/cursor-often-forgets-mdc-instructions/151718)). Copilot: "Copilot commit messages ignore language instructions" ([copilot-release #8393](https://github.com/microsoft/vscode-copilot-release/issues/8393), 15 comments). Gemini: a "MUST ALWAYS FOLLOW" Korean rule ignored occasionally ([gemini-cli #13852 comment](https://github.com/google-gemini/gemini-cli/issues/13852)).

**Frequency.** About 85 title matches (CC 75).

**Severity.** Medium. It is visible and irritating, and it erodes trust in every other rule.

**Gap.** Language is one of the few rules that is cheap to check mechanically on output (language identification), yet limpet found a judge scored only "0.51 [...] no signal" on it. No memory or rule tool checks output language and re-asserts the rule.

## 16. Token and cost overhead of memory itself

**Evidence.** "autoMemoryEnabled=false does not suppress the ~11-16k memory preamble" ([CC #63903](https://github.com/anthropics/claude-code/issues/63903), 48 comments). Cursor charged "~5.9K tokens of Rules" for deleted rule files from a stale cache ([forum](https://forum.cursor.com/t/rules-skills-context-served-from-stale-agentenvironment-cache-after-rule-files-are-deleted/170207)), plus the 471K-token duplication in #7. "Codex Desktop idle usage drain from background memory generation" ([codex #19732](https://github.com/openai/codex/issues/19732)). The ETH study found over 20% higher inference cost with context files (#7). In the other direction, vendor-reported savings exist (deja-vu reports 58% fewer tokens on repeated tasks, and an HN post claims 26%, both secondary).

**Severity.** Medium. It grows quietly with bloat.

**Gap.** No tool reports cost per memory or rule against its measured effect.

## 17. Vendor churn and lock-in of built-in memory

**Evidence.** Cursor removed the Memories management UI in 2.1.x ("only the UI to manage it was removed", staff), while agents told users the tool "does not exist" ([forum](https://forum.cursor.com/t/memory-tool-dissapeared/148405)). One user "installed a user memory MCP server after i noticed it was gone". Memories were wiped on window reload in 1.7.46 ([forum](https://forum.cursor.com/t/memories-get-deleted-when-reloading-window/137462)). The original Cursor Memories required turning off privacy mode ([forum, 62 likes](https://forum.cursor.com/t/0-51-memories-feature/98509)). Claude Code's AGENTS.md reader was "A Local Feature Locked Behind a Remote Switch" ([CC #95690](https://github.com/anthropics/claude-code/issues/95690)). Codex memories reportedly launched without availability in the EEA, UK and Switzerland (secondary, [mem0 blog](https://mem0.ai/blog/how-memory-works-in-codex-cli)).

**Severity.** Medium. Users lose accumulated knowledge with no export.

**Gap.** Memory that the user owns, in plain files, independent of any vendor, with import from each built-in store.

---

## Ranked list: the 5 biggest unaddressed gaps

Ranked by report volume, severity and how little existing tools cover.

1. **No proof of what reached the model (load receipts), across tools.** Users cannot tell "not loaded" from "loaded and ignored", so they rewrite rules that were never delivered (codex #7138, Cursor alwaysApply bug, CC #82056 with 80 comments, Continue #6905, Copilot after summarization). Only Claude Code has partial hooks. No cross-tool per-turn manifest exists.
2. **Constraints and task state that survive compaction and resume, with obsolete instructions marked as superseded.** There are about 223 reports. Compaction drops 99.8% of commands (secondary), and Codex and Claude summaries revive old instructions. Fixes exist only as Claude-specific re-injection hooks.
3. **Staleness checked against reality outside the repo, plus supersession across layers.** Git-anchored tools (robo-cortex, Kage) and Copilot's code citations cover code facts. Nothing checks PR, CI, deploy or ticket state before a memory is used, and no runtime precedence exists across the system prompt, user, project, path rules, memory and AGENTS.md (Claude "may pick one arbitrarily").
4. **Portable learned memory across tools and machines.** AGENTS.md, ruler and rulesync share rule text. Learned memory and corrections stay locked per vendor and per machine, keyed by path (CC #6235 with 6,696 reactions for the shared-format half alone, CC #25739 with 52 reactions). MCP stores help only when the agent chooses to query them.
5. **Enforcement for rules that no tool-call hook can gate.** Of about 8,800 real rules parsed from 559 files, only about 43% are mechanically checkable (RuleReceipt measurement). Judges reach AUROC about 0.6. Process, honesty ("don't claim it works without running it"), scope and language rules remain prose. Output-language checking is the cheapest unclaimed piece.

Next in line, with thinner evidence: cross-language retrieval for memories (#14), and provenance and quarantine for memories written from untrusted content (#13).

## Verdict on the repeated-correction niche

**Mostly taken.** How often users complain: about 276 title-level reports across 9 platforms (213 in Claude Code). Three or more independent long-term logs show the same rule broken again after being written down (CC #33603, #89733, #49092).

Already built:
- [TellOnce](https://github.com/YujunZhou/tellonce) (TRACE paper, arXiv 2606.13174) learns corrections and can hard-enforce them on Claude Code, Codex and Copilot CLI (`observe`, `enforce`, `full`).
- [claude-reflect](https://github.com/BayramAnnakov/claude-reflect) (2,005 stars) captures corrections in any language, merges repeats with a count (`×3`), and writes to CLAUDE.md and AGENTS.md.
- [distil](https://github.com/danielcalvolopez/distil) mines transcripts for repeated corrections and reports "recurrence despite correction".
- [adaply-loop](https://github.com/Shine-5705/adaply-loop) adopts a rule only if it recurs in 2 or more sessions.
- [dsh-habit-miner](https://github.com/SimpleStar666/dsh-habit-miner) and claude-reflect-system do similar mining.
- Claude Code's built-in auto memory saves corrections as `feedback`.
- On the enforcement side: limpet, seatbelt and robo-cortex.

Still open: an **automatic** escalation ladder driven by measured recurrence after a rule exists (memory, then instruction file, then a generated and replay-verified hook). distil lists this as "isn't implemented", and TellOnce's enforcement is a manual switch. This slice is narrow. Only about 43% of rules can be gated mechanically, and distil's author found few real corrections in his own history.

## Sources not located

The brief names Kage, claude-session-memory and memory-trail. `gh search repos` found several small repos named claude-session-memory and [frmoretto/memory-trail](https://github.com/frmoretto/memory-trail) (3 stars), but nothing clearly matching Kage. The limpet I found ([noplan-inc/limpet](https://github.com/noplan-inc/limpet)) is a Stop-hook rule judge, not a git-anchored staleness tool, so the brief may mean a different project. I relied on the brief's description for those three. I could not retrieve Reddit threads directly, so Reddit is not represented. Windsurf has no public issue tracker, so its evidence comes from docs and security write-ups only.
