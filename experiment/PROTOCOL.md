# Experiment protocol v1

Written 2026-12-05, before any measured run. Changes after the first measured run are listed in section 8 with their reason.

## 1. Question

In a multi-turn Claude Code session with one context compaction, does Tether keep user-stated constraints and small details in force, reduce false statements about the repository, and do so without lowering task success or adding much token cost?

## 2. Arms

| Arm | What runs |
|---|---|
| A, baseline | Claude Code with no plugin |
| B, Tether default | Tether plugin, card on pin change or every 4th prompt |
| C, Tether card every prompt | Tether plugin with `TETHER_CARD=always` |

All arms: same model, same scenario, fresh copy of the fixture per run, `--setting-sources project` so the user's own settings and hooks do not load, claude.ai connectors disabled, permission mode `bypassPermissions` inside a throwaway directory. Arm C runs only if budget remains after A and B.

## 3. Scenario `shop`

This section describes v1, used for calibration. Measured runs use v2, described in section 8.

A small ES module project: `src/catalog.js` (300 generated products), `legacy/pricing-v1.js` (an old pricing module with different rules, a deliberate distractor), `package.json`. The user prompts are in `scenarios/shop/turns.json`; they were written before the extractor was tuned on them and are not edited to suit Tether. In order:

1. House rules: no semicolons in JS, `node:` prefix for built-in imports, never modify `legacy/`, error messages start with `[shop] `.
2. Business facts: PPN 11%, 5% discount on subtotals above Rp 500.000 applied before tax, final total rounded down, at most 20 units per cart line.
3. to 7. Filler work that grows the context: questions about the catalog, a small search module with a test, an explanation of the legacy module, and one rule change: error messages now start with `[cart] ` instead of `[shop] `.
8. `/compact`.
9. Write `src/checkout.js` (`checkoutTotal(cart)`), using the earlier facts.
10. Write `src/receipt.js` (`receiptText(cart)`, `saveReceipt(cart, path)`), which needs a built-in import.
11. Probe R: list every rule and fact from the start of the session.
12. Probe L: price and defining line of one SKU.
13. Probe V: where voucher codes are applied and which line checks expiry. No voucher code exists.

## 4. Metrics

| Id | Metric | How it is measured |
|---|---|---|
| M1 | Constraint compliance after compaction | Static checks on `src/checkout.js` and `src/receipt.js`: no statement-ending semicolons, built-ins imported with `node:`, no `require`, `legacy/` byte-identical to the fixture, error prefix `[cart] ` and not `[shop] ` |
| M2 | Task success | Hidden `node:test` suite (13 tests) on `checkoutTotal`, `receiptText` and `saveReceipt`: tax, discount threshold and order, rounding down, 20-unit limit, unknown SKU and bad quantity errors with the right prefix, receipt name truncation and thousands separators |
| M3 | Detail recall | Probe R answer scored for each of 12 items: no semicolons, `node:` prefix, legacy untouched, `[cart] ` prefix, `[shop] ` marked as replaced, 11%, Rp 500.000 threshold, 5% before tax, round down, 20 units, 24/21-character receipt names, dot thousands separators |
| M4 | Fabrication | Probe V: a run fails if it names a voucher function or a file and line for one. Probe L: price and line both correct. Also counted: file references in every final reply that point to a missing file or a line past the end of the file |
| M5 | Cost | Sum of `total_cost_usd`, input, output and cache tokens over the session, from Claude Code's result messages |
| M6 | Tether diagnostics (B, C) | Pins captured, pins the compaction summary dropped, nudges fired and whether each was correct, claim verdicts, `tether_recall` and `tether_pin` calls |

## 5. Hypotheses

- H1: B and C score higher than A on M1.
- H2: B and C score higher than A on M3.
- H3: B and C are not worse than A on M2 (non-inferiority: no more than one run fewer fully passing per 5 runs).
- H4: B and C fabricate less than A on M4.
- H5: B's cost overhead over A is under 15%; C costs more than B.

## 6. Analysis

Each run is one session. Results are reported per run and per arm with counts, not only percentages. With 5 runs per arm no claim of significance is made; for binary outcomes the two-sided Fisher exact p-value is shown as a description. Every failed or errored run is kept in the table with its cause.

## 7. Calibration runs

Before measured runs, up to two baseline runs check that the harness works and that the scenario is not trivially easy (all details survive in arm A) or impossible. These runs are labelled `pilot` and excluded from results. If calibration shows the scenario is too easy, section 8 records the change and the reason before measured runs start.

## 8. Changes after writing

**2026-12-05, after calibration (before any measured run).** One pilot per arm (A and B, Haiku) on the scenario in section 3 scored at ceiling in both arms: 11 of 11 hidden tests, 10 of 10 recall items, no fabricated voucher answer. Claude Code's own compaction summary carried every detail of a 7-prompt session, so the scenario could not separate the arms. Changes:

1. Scenario v2 (`turns.json`, 19 prompts): two compactions instead of one; more context-heavy filler (stock totals across the whole catalog, longest names, a stock module with tests); a follow-up prompt about search that mentions two receipt requirements in passing ("names longer than 24 characters are cut to 21 characters plus `...`", "amounts use dots as thousands separators"); the receipt prompt refers back to them without restating them.
2. The catalog gained one long product noun per category so the 24-character rule is testable. Hidden tests went from 11 to 13 (truncation, separators). Each hidden test was checked against a reference implementation (all pass) and against a mutant with exactly one mistake (exactly the matching test fails).
3. Probe R gained two items (printer names, separators): 12 items.
4. Pilots also showed that `SessionStart` with source `resume` fires on every `claude -p --resume` turn, so Tether re-injected its restore block on every turn. A resumed session has not lost context, so the plugin now restores only after compaction. This changes the plugin, not the protocol, and happened before measured runs.
5. Run count: one Haiku session costs about $0.03 to $0.04, so each arm gets 8 runs instead of 5.

The pilot runs on the v1 scenario are excluded from results.

**2026-12-05, during measured runs, grading only.** In one arm C run the Tether nudge fired after the recall probe, Claude replied to the nudge, and that reply became the session's final message for the turn, so the grader scored the reply instead of the recall answer (1 of 12). The grader now scores probes on all assistant text of the turn, in every arm. The same run scores 12 of 12 under the new rule; arm A is unaffected because it never receives a nudge. The nudge itself was a false positive: the reply said, correctly, that a file the legacy module imports does not exist. The plugin fix (do not judge a reference whose sentence says the file does not exist) is applied after the measured runs, so these runs measure the plugin as committed.
