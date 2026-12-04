# Related published papers and journal articles

Research date: 2026-12-04. Companion to `research/problems.md` (problems #1 to #17, gaps G1 to G5) and `research/related-oss.md`. This file lists **published, peer-reviewed** work only: journal articles and conference or workshop proceedings. Preprints appear only in the status table for papers `problems.md` already cites.

## Method

- Discovery: 20 topic queries (one or more per problem theme) through the `paper-search` skill, which searches Semantic Scholar and falls back to OpenAlex, filtered to works with a venue or journal and a non-arXiv DOI, years 2023 to 2026. About 130 unique published works came back. Off-topic hits were dropped by hand.
- Verification: each paper below has a venue and a DOI from Semantic Scholar or OpenAlex. Key findings come from the abstract, fetched from OpenAlex. Full texts were not read.
- "Listed" means Semantic Scholar names the venue but the only DOI on record is the arXiv DOI, so the proceedings page was not confirmed.
- Method adapted from Google Research PaperOrchestra's literature agent: discover candidates, then accept a paper only after it matches a scholarly record.

## 1. Status of the arXiv papers `problems.md` cites

| arXiv | Paper | Status on 2026-12-04 | DOI |
|---|---|---|---|
| 2307.03172 | Liu et al., Lost in the Middle | **Journal**: TACL 12 (2024) | 10.1162/tacl_a_00638 |
| 2511.12884 | Chatlatanagulchai et al., Agent READMEs | **Journal**: ACM TOSEM (2026) | 10.1145/3840295 |
| 2503.03704 | Dong et al., MINJA (memory injection) | **Conference**: NeurIPS 2025 | 10.52202/085713-1554 |
| 2507.07543 | Amiraz et al., The Cross-Lingual Cost | **Workshop**: ArabicNLP 2025 (ACL Anthology) | 10.18653/v1/2025.arabicnlp-main.6 |
| 2505.06120 | Laban et al., LLMs Get Lost in Multi-Turn Conversation | Listed: ICLR 2026 | arXiv only |
| 2410.10813 | Wu et al., LongMemEval | Listed: ICLR 2025 | arXiv only |
| 2502.05167 | Modarressi et al., NoLiMa | Listed: ICML 2025 | arXiv only |
| 2510.04618 | Zhang et al., ACE (Agentic Context Engineering) | Listed: ICLR 2026 | arXiv only |
| 2507.05257 | Hu et al., MemoryAgentBench | Listed: ICLR 2026 | arXiv only |
| 2511.09984 | Language Drift in Multilingual RAG | Listed: AAAI 2026 | arXiv only |
| 2501.13956 | Rasmussen et al., Zep | Preprint | |
| 2510.02373 | A-MemGuard | Preprint | |
| 2507.11538 | IFScale (How Many Instructions Can LLMs Follow at Once?) | Preprint | |
| 2602.11988 | Gloaguen et al., Evaluating AGENTS.md | Preprint | |
| 2605.10039 | McMillan, Instruction Adherence in Coding Agent Configuration Files | Preprint | |
| 2606.13174 | Zhou et al., TellOnce | Preprint | |
| 2607.14611 | Gadgil et al., Bad Memory | Preprint | |

So 4 of the 17 are confirmed published, 6 are listed at a top venue without a confirmed proceedings DOI, and 7 are still preprints. For a publication, cite the published versions and confirm the 6 "listed" ones on OpenReview or PMLR.

## 2. Published work by theme

### 2.1 Context files and rules in coding agents (#1, #6, #7, #8, #12)

The most direct prior work for Tether. All are empirical software engineering studies from 2025 and 2026.

| Paper | Venue, type | DOI | Key finding | Supports |
|---|---|---|---|---|
| Chatlatanagulchai et al. 2026, Agent READMEs: An Empirical Study of Context Files for Agentic Coding | ACM TOSEM, journal | 10.1145/3840295 | 2,303 context files from 1,925 repos evolve like configuration code through small additions. Test procedures appear in 75.9%, security in only 14.8% | #7, #12 |
| dos Santos et al. 2026, Configuration Smells in AGENTS.md Files | IEEE SCAM 2026, conference | 10.1109/scam71261.2026.00028 | First smell catalog for agent config files. In 100 popular repos, Lint Leakage hits 62%, Context Bloat 42%, Skill Leakage 35%. Bloat co-occurs with Conflicting Instructions | #6, #7 |
| Galster et al. 2026, Configuring Agentic AI Coding Tools: An Exploratory Study | ACM AIware 2026, conference | 10.1145/3805760.3814887 | Eight configuration mechanisms across Claude Code, Copilot, Cursor, Gemini, Codex. In 2,853 repos, context files dominate and AGENTS.md is emerging as the interoperable standard. Skills and sub-agents are rare | #12 |
| Jiang and Nam 2026, Beyond the Prompt: An Empirical Study of Cursor Rules | MSR 2026, conference | 10.1145/3793302.3793367 | Taxonomy from 401 repos: Conventions, Guidelines, Project Information, LLM Directives, Examples | #1, #12 |
| Chatlatanagulchai et al. 2025, On the Use of Agentic Coding Manifests: An Empirical Study of Claude Code | Springer LNCS, conference | 10.1007/978-3-032-12089-2_40 | Earlier CLAUDE.md study by the Agent READMEs group (abstract not indexed) | #7, #12 |
| Khatri 2026, Do Context Files Help Coding Agents? A Two-Agent Ablation Study | REALM 2026 workshop (ACL Anthology) | 10.18653/2026.realm-1.5 | 288 runs on Claude Code and Codex: the context strategy does not move correctness (bounded to 10 to 15 points). Failures come from implementation skill, not missing repo knowledge | #1, #7, #16 |

**Takeaway for Tether.** Published work measures what is *in* context files and whether they help task success. None measures delivery (G1), survival across compaction (G2), or supersession (G3). Galster et al. explicitly call for longitudinal and experimental follow-ups.

### 2.2 Coding agents in the field (#1, #2, #5)

| Paper | Venue, type | DOI | Key finding | Supports |
|---|---|---|---|---|
| Watanabe et al. 2026, On the Use of Agentic Coding: An Empirical Study of Pull Requests on GitHub | ACM TOSEM, journal | 10.1145/3798166 | 567 Claude Code PRs in 157 projects: 83.8% merged, but 45.1% of merged PRs needed human revision, often for project-specific standards | #1 |
| Oukhay et al. 2026, When AI Code Doesn't Stick: Reverted Changes Introduced by AI Coding Agents | MSR 2026, conference | 10.1145/3793302.3793587 | 33,580 agentic PRs from five agents: 2.66% contain a revert (0.7% Codex to 7.6% Copilot). Top causes are unintended side effects (22.3%) and overengineering (22.1%), attributed to scope and context understanding | #1, #9 |
| Xia et al. 2025, Demystifying LLM-Based Software Engineering Agents (Agentless) | PACMSE (FSE 2025), journal | 10.1145/3715754 | A fixed three-phase pipeline beats complex agents on SWE-bench Lite (32.0%, $0.70) | background |
| Bouzenia and Pradel 2025, Understanding Software Engineering Agents: Thought-Action-Result Trajectories | ASE 2025, conference | 10.1109/ase63991.2025.00234 | 120 trajectories, 2,822 LLM calls from three agents: anti-patterns separate failed from successful runs | #4 |
| Liu et al. 2026, Large Language Model-Based Agents for Software Engineering: A Survey | ACM TOSEM, journal | 10.1145/3796507 | Survey of LLM agents in SE (357 citations) | background |
| Hou et al. 2024, Large Language Models for Software Engineering: A Systematic Literature Review | ACM TOSEM 33, journal | 10.1145/3695988 | SLR of LLM4SE (1,649 citations) | background |

### 2.3 Agent memory: architectures, benchmarks, surveys (#5, #6, #10)

| Paper | Venue, type | DOI | Key finding | Supports |
|---|---|---|---|---|
| Zhang et al. 2025, A Survey on the Memory Mechanism of LLM-based Agents | ACM TOIS 43, journal | 10.1145/3748302 | The standard survey of agent memory (about 1,100 citations) | framing |
| Maharana et al. 2024, Evaluating Very Long-Term Conversational Memory of LLM Agents (LoCoMo) | ACL 2024, conference | 10.18653/v1/2024.acl-long.747 | The standard long-term conversational memory benchmark | #10 |
| Uddin et al. 2026, From Recall to Forgetting: Benchmarking Long-Term Memory for Personalized Agents (Memora) | Findings of ACL 2026, conference | 10.18653/v1/2026.findings-acl.1337 | Introduces FAMA, a metric that penalizes use of obsolete memory. Four LLMs and six memory agents frequently reuse invalidated memories | #5, #6, G3 |
| Xiong et al. 2026, How Memory Management Impacts LLM Agents: Experience-Following Behavior | ACL 2026, conference | arXiv 2505.16067 (listed) | Agents copy retrieved past executions ("experience-following"), so bad memories cause *error propagation*. Future task evaluations can serve as free quality labels for stored memories | #2, #5, G3 |
| Kang et al. 2025, Memory OS of AI Agent | EMNLP 2025, conference | 10.18653/v1/2025.emnlp-main.1318 | OS-style short, mid, long-term tiers. +48.4% F1 on LoCoMo over baselines | #10 |
| Tan et al. 2025, Reflective Memory Management for Long-term Personalized Dialogue Agents | ACL 2025, conference | 10.18653/v1/2025.acl-long.413 | Prospective and retrospective reflection improve retrieval | #14 |
| Xu et al. 2025, A-MEM: Agentic Memory for LLM Agents | NeurIPS 2025, conference | listed | Zettelkasten-style self-organizing memory | #6 |
| Zhong et al. 2024, MemoryBank | AAAI 2024, conference | listed | Forgetting-curve memory updates | #5 |
| Packer et al. 2023, MemGPT | preprint only | | Still not published at a venue. Cite as a preprint | |
| Park et al. 2023, Generative Agents | ACM UIST 2023, conference | 10.1145/3586183.3606763 | Memory stream with reflection and retrieval | framing |
| Shinn et al. 2023, Reflexion | NeurIPS 2023, conference | 10.52202/075280-0377 | Verbal self-reflection stored as memory | #2 |
| Zhao et al. 2024, ExpeL: LLM Agents Are Experiential Learners | AAAI 2024, conference | listed | Insights extracted from past trajectories | #2 |
| Wang et al. 2025, Agent Workflow Memory | ICML 2025, conference | listed | Reusable workflows induced from past runs | #2 |
| Sumers et al. 2024, Cognitive Architectures for Language Agents (CoALA) | TMLR, journal | listed | Working, episodic, semantic, procedural memory framework | framing |
| Wang et al. 2025, Recursively Summarizing Enables Long-Term Dialogue Memory | Neurocomputing, journal | listed | Recursive summaries as memory | #3 |
| Chhikara et al. 2025, Mem0 | ECAI 2025, conference | listed | Production memory layer, LoCoMo results | #6, #10 |

### 2.4 Compaction and context compression (#3, G2)

| Paper | Venue, type | DOI | Key finding | Supports |
|---|---|---|---|---|
| Wang et al. 2026, Context Compression for LLM Agents: A Survey of Methods, Failure Modes, and Evaluation | EMNLP 2026, conference | 10.18653/2026.emnlp-main.2396 | Failure taxonomy: F1 pre-compression decision error, F2 in-compression information loss, F3 post-compression access failure. Discusses SE agents specifically | #3, G2 (best framing citation) |
| Wei et al. 2026, PACE: Predictive Adaptive Context Extraction for Long-Horizon LLM Agents | ACL 2026, conference | 10.18653/v1/2026.acl-long.1252 | Summarization "discards critical information prematurely". Predicting next-step relevance sustains 4,897 steps, +66.2 over full-context ReAct | #3, G2 |
| Jiang et al. 2024, LongLLMLingua | ACL 2024, conference | 10.18653/v1/2024.acl-long.91 | Prompt compression for long contexts | #3, #16 |
| Jiang et al. 2023, LLMLingua | EMNLP 2023, conference | listed | Prompt compression baseline | #16 |
| Xu et al. 2024, RECOMP | ICLR 2024, conference | listed | Compress retrieved documents selectively | #3 |
| Li et al. 2025, Prompt Compression for LLMs: A Survey | NAACL 2025, conference | listed | Survey | #3 |

### 2.5 Instruction following, hierarchy and conflicts (#1, #4, #6, G3, G5)

| Paper | Venue, type | DOI | Key finding | Supports |
|---|---|---|---|---|
| Geng et al. 2026, Control Illusion: The Failure of Instruction Hierarchies in LLMs | AAAI 2026, conference | 10.1609/aaai.v40i36.40339 | Six LLMs fail consistent prioritization even for simple format conflicts. System/user separation does not create a reliable hierarchy | #6, G3 |
| Zhang et al. 2026, Many-Tier Instruction Hierarchy in LLM Agents (ManyIH-Bench) | Findings of EMNLP 2026, conference | 10.18653/2026.findings-emnlp.1420 | Up to 12 privilege levels, 853 tasks (427 coding). Frontier models reach about 40% | #6, G3 (closest to "precedence across layers") |
| Hwang et al. 2026, How Instruction Hierarchy Breaks Under Pairwise Multi-Conflict Pressure (MIH-Bench) | EMNLP 2026, conference | 10.18653/2026.emnlp-main.2261 | 21 LLMs: compliance falls sharply as conflicts accumulate. System-involving conflicts are the most fragile | #6, #7 |
| Zhang et al. 2025, IHEval: Evaluating LMs on Following the Instruction Hierarchy | NAACL 2025, conference | 10.18653/v1/2025.naacl-long.425 | Benchmark for hierarchy compliance | #6 |
| Li et al. 2026, Mitigating Lost in Multi-turn Conversation via Curriculum RL | ACL 2026, conference | 10.18653/v1/2026.acl-long.1540 | Training reduces multi-turn decay (62.6% to 75.1%) | #4 |
| Kwan et al. 2024, MT-Eval | EMNLP 2024, conference | listed | Multi-turn capability benchmark | #4 |
| Jiang et al. 2024, FollowBench | ACL 2024, conference | listed | Fine-grained constraint following | #1 |
| Qin et al. 2024, InFoBench | Findings of ACL 2024, conference | listed | Decomposed instruction-following metric | #1 |

### 2.6 Stale and conflicting knowledge (#5, #6, G3)

| Paper | Venue, type | DOI | Key finding | Supports |
|---|---|---|---|---|
| Xu et al. 2024, Knowledge Conflicts for LLMs: A Survey | EMNLP 2024, conference | 10.18653/v1/2024.emnlp-main.486 | Context-memory, inter-context and intra-memory conflict taxonomy | #6 |
| Wallat et al. 2026, When Facts Change: Temporal Knowledge Conflict Resolution in LLMs | Findings of ACL 2026, conference | 10.18653/v1/2026.findings-acl.103 | Larger models *detect* that a fact changed but fail to act on it. Prompting about mutability does not help accuracy | #5, G3 |
| Schuster et al. 2026, Whose Facts Win? LLM Source Preferences under Knowledge Conflicts | ACL 2026, conference | 10.18653/v1/2026.acl-long.1357 | 13 LLMs prefer institutional sources, but simple repetition reverses that. A fix cuts repetition bias by up to 79.2% | #6, #13 (repeated stale memories win) |
| Su et al. 2024, ConflictBank | NeurIPS 2024, conference | 10.52202/079017-3280 | Benchmark for knowledge-conflict effects | #6 |
| Hou et al. 2024, WikiContradict | NeurIPS 2024, conference | 10.52202/079017-3481 | Real-world contradictions from Wikipedia | #6 |
| Anokhin et al. 2025, AriGraph: Knowledge Graph World Models with Episodic Memory | IJCAI 2025, conference | 10.24963/ijcai.2025/2 | Graph memory that updates outdated facts | #5 |

### 2.7 Long-context degradation (#4)

| Paper | Venue, type | DOI | Key finding | Supports |
|---|---|---|---|---|
| Liu et al. 2024, Lost in the Middle | TACL 12, journal | 10.1162/tacl_a_00638 | U-shaped use of context by position | #4 |
| Gao et al. 2026, U-NIAH: Unified RAG and LLM Evaluation for Long Context Needle-in-a-Haystack | ACM TOIS, journal | 10.1145/3786609 | RAG wins 82.58% over direct long context. Retrieval noise and chunk order degrade results; reasoning models are more distractible | #4, #14 |
| Zhang et al. 2024, ∞Bench | ACL 2024, conference | 10.18653/v1/2024.acl-long.814 | Evaluation beyond 100K tokens | #4 |
| An et al. 2024, L-Eval | ACL 2024, conference | 10.18653/v1/2024.acl-long.776 | Standardized long-context evaluation | #4 |

### 2.8 Memory poisoning and prompt injection (#13)

| Paper | Venue, type | DOI | Key finding | Supports |
|---|---|---|---|---|
| Dong et al. 2025, MINJA: Memory Injection Attacks via Query-Only Interaction | NeurIPS 2025, conference | 10.52202/085713-1554 | Poison memory through normal queries only | #13 |
| Chen et al. 2024, AgentPoison | NeurIPS 2024, conference | listed | Backdoors through poisoned memory or knowledge bases | #13 |
| Yazdinejad and Karimipour 2026, Temporal Dynamics of Memory Poisoning in Web3-Style LLM Agents | IEEE Access, journal | 10.1109/ACCESS.2026.3693560 | 2,614 multi-step attack trajectories over shared memory (chain poisoning, policy rewriting, backdoor, slow drift), with delayed activation metrics | #13 |
| Bouras et al. 2026, Authority Is Not a String: Capability-Scoped Harness for Prompt-Injection-Resistant Coding Agents | ACM LMPL 2026 workshop | 10.1145/3843750.3843843 | Typed capabilities stored outside the model's context block injected requests from repo files and tool output, per sub-agent | #13, #9 |
| Jia et al. 2025, The Task Shield | ACL 2025, conference | 10.18653/v1/2025.acl-long.1435 | Checks each action against user goals: 2.07% attack success at 69.79% utility on AgentDojo | #13 |
| Zhan et al. 2024, InjecAgent | Findings of ACL 2024, conference | 10.18653/v1/2024.findings-acl.624 | Indirect prompt injection benchmark for tool agents | #13 |
| Abdelnabi et al. 2023, Not What You've Signed Up For | ACM AISec 2023 workshop | 10.1145/3605764.3623985 | The founding indirect prompt injection paper | #13 |
| Zhang et al. 2025, Agent Security Bench (ASB) | ICLR 2025, conference | listed | Memory poisoning among benchmarked attacks | #13 |
| Debenedetti et al. 2024, AgentDojo | NeurIPS 2024, conference | listed | Attack and defense environment | #13 |
| Gan et al. 2026, Navigating the Risks: Security and Privacy Threats in LLM-Based Agents | ACM TOSEM, journal | 10.1145/3807666 | Survey | #13 |

### 2.9 Output language and cross-lingual retrieval (#14, #15)

| Paper | Venue, type | DOI | Key finding | Supports |
|---|---|---|---|---|
| Marchisio et al. 2024, Understanding and Mitigating Language Confusion in LLMs | EMNLP 2024, conference | listed | Defines language confusion and a benchmark for it | #15 |
| Oh et al. 2026, OLA: Output Language Alignment in Code-Switched LLM Interactions | ACL 2026, conference | arXiv 2601.03589 (listed) | Frontier models answer in the wrong language under code-switching, with mid-response switching. The bias generalizes to **Indonesian** and Chinese pairs. About 1K DPO examples fix much of it | #15 (directly relevant to Indonesian-English users) |
| Amiraz et al. 2025, The Cross-Lingual Cost | ArabicNLP 2025 workshop | 10.18653/v1/2025.arabicnlp-main.6 | Retrieval drops when query and document languages differ | #14 |
| Liu et al. 2025, XRAG: Cross-lingual Retrieval-Augmented Generation | Findings of EMNLP 2025, conference | 10.18653/v1/2025.findings-emnlp.849 | Cross-lingual RAG benchmark | #14 |

### 2.10 Developers and AI assistants (trust, #1, #2)

| Paper | Venue, type | DOI | Key finding | Supports |
|---|---|---|---|---|
| Perry et al. 2023, Do Users Write More Insecure Code with AI Assistants? | ACM CCS 2023, conference | 10.1145/3576915.3623157 | Users with an assistant wrote less secure code and were more confident | background |
| Sergeyuk et al. 2024, Using AI-based coding assistants in practice | Information and Software Technology, journal | 10.1016/j.infsof.2024.107610 | Survey of practitioner use and perceptions | background |
| Wang et al. 2024, Investigating and Designing for Trust in AI-powered Code Generation Tools | ACM FAccT 2024, conference | 10.1145/3630106.3658984 | Trust design for code tools | #8 (visibility) |
| Nam et al. 2024, Using an LLM to Help with Code Understanding | ICSE 2024, conference | 10.1145/3597503.3639187 | In-IDE LLM study | background |
| Malki 2026, Towards Usable, Privacy Respecting Long-Term Memory for LLM-based Conversational Agents | CHI 2026 EA | 10.1145/3772363.3799198 | User controls for agent memory | #8, #17 |

## 3. What the published literature says about the five gaps

1. **G1 load receipts.** No published paper studies instruction delivery or load verification in coding agents. Khatri (REALM 2026) and Gloaguen (preprint) measure whether context files help, assuming they were delivered. This is a publishable empirical gap.
2. **G2 compaction.** Framed well by the EMNLP 2026 compression survey (failure classes F1 to F3, with SE agents included) and PACE (ACL 2026). Neither separates binding constraints from narrative or handles supersession inside summaries.
3. **G3 staleness and supersession.** Strong supporting evidence: Memora/FAMA (obsolete memory reuse is frequent), When Facts Change (models detect change but do not act), Whose Facts Win (repetition beats credibility), experience-following (bad memories propagate), ManyIH and Control Illusion (precedence fails at about 40%). No published work checks memories against external system state (PR, CI, deploy).
4. **G4 portable memory.** Only background (Galster et al. on AGENTS.md as the interoperable standard). Portability of learned memory across vendors is unstudied in published work.
5. **G5 enforcement beyond hooks.** Capability-scoped harnesses (LMPL 2026) and Task Shield (ACL 2025) enforce outside the model, but for security, not user rules. OLA (ACL 2026) gives published evidence for output-language failures, including Indonesian.

## 4. Where this line of work is published

- **Journals:** ACM TOSEM (Agent READMEs, agentic PRs, LLM4SE surveys), ACM TOIS (memory survey, U-NIAH), TACL (Lost in the Middle), PACMSE / FSE (Agentless), IEEE Access (memory poisoning), Information and Software Technology, Neurocomputing, TMLR.
- **SE conferences:** ICSE, FSE, ASE, MSR (Cursor rules, reverted agent PRs), SCAM (AGENTS.md smells), AIware (configuration mechanisms).
- **NLP and ML conferences:** ACL, EMNLP, NAACL and their Findings (memory benchmarks, instruction hierarchy, compression survey), ICLR, NeurIPS, ICML, AAAI, IJCAI.
- **Workshops:** REALM (agent LMs), LMPL (language models and PL), AISec, ArabicNLP.
- **Security:** ACM CCS, USENIX Security, IEEE S&P (none found yet on coding-agent memory files).

## 5. Not verified

- "Listed" rows: venue from Semantic Scholar, proceedings DOI not confirmed.
- Chatlatanagulchai et al. 2025 (LNCS): DOI confirmed, abstract not indexed, so no key finding.
- Author lists were shortened to the first author; venue years follow the DOI record and may differ from the arXiv year.
- Full texts were not read. Numbers come from abstracts.
