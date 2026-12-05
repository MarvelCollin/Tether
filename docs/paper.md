# Is this a paper? Assessment and plan

Date: 2026-12-05. Written for the repository owner deciding whether and where to publish.

## Verdict

Not yet for a main research track. The outcome results are inconclusive, the tasks never made the baseline break a rule, and the effect seen in early batches did not survive a concurrent comparison. A workshop paper on the measurement method and on how batch variance misleads memory-tool evaluations is realistic now.

## What is already publishable

1. **A measurement instrument nobody else has.** Claude Code passes each compaction summary to a `PostCompact` hook. Tether compares it with the user's constraints, listed items and prompts and records what the summary dropped, per compaction. No paper or tool in `research/related-papers.md` or `research/competitors.md` measures requirement loss at the compaction boundary in a production agent.
2. **A clear negative result.** In interactive sessions (19 prompts, 2 compactions, 8 runs per arm) neither Claude Code's own compaction nor Tether lost anything, and Tether only added cost. Negative results on "memory tools" are rare and useful.
3. **An inconclusive outcome comparison.** In concurrent batches (m5 and m6), Tether runs passed all hidden tests 19 of 24 times against 16 of 24 (p = 0.52). Earlier apparent wins came from non-concurrent comparisons and buggy code, and baseline pass rates on one task varied from 1 of 6 to 6 of 6 between batches. That batch variance is itself a finding about how coding-agent memory tools should be evaluated.
4. **A deterministic hallucination check that found nothing to catch.** Across the 92 Tether sessions in the measured batches it flagged 4 replies, none a fabricated reference: they were quoted imports, offers to create files, or files the run had been asked to build. Current models did not fabricate file references in this setting.

## What a reviewer would reject today

| Weakness | Why it matters | Fix |
|---|---|---|
| 12 to 24 runs per arm | Pooled concurrent result 19/24 against 16/24, p = 0.52; about 300 runs per arm would be needed to detect 70% against 80% | A harder task where the baseline fails more often, or a continuous outcome |
| Mostly one model (Haiku 5.5; Sonnet 5.5 in one small batch, where it compacted too rarely to test) | Effects of memory scaffolds differ by model | Haiku, Sonnet and one frontier model, each with enough compactions |
| One task family written by the tool's author | Scenario may suit the tool (the first spec was a numbered list, which Tether extracts) | The prose variant in `m3`, plus tasks the author did not write: long-horizon tasks from an existing benchmark or real repository issues |
| Grader written by the author, not blind | Experimenter bias in hidden tests and probes | Freeze tests before runs (done through git), add a second grader blind to arm, report agreement |
| Artificial 100k compaction window | Real sessions compact near 400k on 1M models | One arm at the default window with longer tasks |
| Mechanism not separated | Unclear whether the compaction instructions, the restore or the recall did the work | Ablation arms D and E in `m3` |
| Lexical loss check | Paraphrase counts as loss, negation was missed until the audit | Report its agreement with a human label on a sample of summaries |

## Target paper

**Working title:** "What Compaction Forgets: Measuring and Restoring User Requirements in Long-Running Coding Agents"

**Research questions**

1. How often do compaction summaries in a production coding agent drop user constraints, listed requirements and task state, as a function of the number of compactions?
2. Does restoring only what was dropped, in the user's own words, keep autonomous runs on task, and at what cost per successful run?
3. Which part does the work: instructions to the summarizer, post-compaction restore, or verbatim recall on demand?

**Study design**

- Tasks: 4 or more families (the shop task in list and prose form, two repository-based tasks from an existing benchmark, one refactoring task with standing constraints).
- Models: 3. Runs: 20 per arm per model and task family where cost allows.
- Arms: no plugin, full Tether, compaction instructions only, restore and recall only.
- Measures: hidden tests (strict and lenient), constraint compliance, recall probe, per-compaction loss from the `PostCompact` record, cost per fully passing run, tool calls, compactions.
- Pre-registration on OSF before runs, with the repository's git history as the record of changes.
- Release: plugin, harness, scenarios, graders, anonymized transcripts.

**Venues, in order of fit**

1. Workshops: LLM4Code (ICSE), AIware, Deep Learning for Code (ICLR or NeurIPS). Four to eight pages; the current data plus the `m3` replication fit here.
2. New ideas and emerging results tracks: ICSE NIER, FSE IVR.
3. Main tracks (FSE, ASE, ICSE, EMNLP) after the full study above. `research/related-papers.md` §4 lists where this line of work already appears.

## Next steps, in order

1. Power the outcome comparison: with pass rates near 70% and 80%, about 300 runs per arm are needed for 80% power, so a smaller study should use a harder task or a continuous outcome (share of hidden tests, recall).
2. Add Sonnet runs for arms A and B on both scenarios.
3. Build one repository-based long-horizon task the author did not write.
4. Hand-label 30 compaction summaries for loss, compare with Tether's lexical check.
5. Write the workshop version; extend to the full study if the effect holds.
