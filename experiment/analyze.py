import json
import sys
from math import comb
from pathlib import Path
from statistics import mean, median

RUNS = Path(__file__).parent / "runs"
ARMS = {"A": "A, baseline", "B": "B, Tether default", "C": "C, Tether card every prompt"}


def fisher_two_sided(a, b, c, d):
    row1, row2, col1, n = a + b, c + d, a + c, a + b + c + d

    def p(x):
        return comb(row1, x) * comb(row2, col1 - x) / comb(n, col1)

    observed = p(a)
    low, high = max(0, col1 - row2), min(row1, col1)
    return min(1.0, sum(p(x) for x in range(low, high + 1) if p(x) <= observed * (1 + 1e-9)))


def load(label):
    grades = []
    for path in sorted(RUNS.glob(f"{label}-*/grade.json")):
        grades.append(json.loads(path.read_text(encoding="utf-8")))
    return grades


def fmt_rate(hits, total):
    return f"{hits}/{total}" if total else "n/a"


def per_arm(grades):
    arms = {}
    for grade in grades:
        arms.setdefault(grade["arm"], []).append(grade)
    return dict(sorted(arms.items()))


def summarize(runs):
    complete = [run for run in runs if not run["errors"]]
    compliance_keys = ["noSemicolons", "nodePrefix", "legacyUntouched", "prefix"]
    compliance_all = [run for run in complete if all(run["compliance"].get(key) is not False for key in compliance_keys)]
    return {
        "runs": len(runs),
        "errored": len(runs) - len(complete),
        "compliance_all": len(compliance_all),
        "compliance": {key: sum(1 for run in complete if run["compliance"].get(key) is True) for key in compliance_keys},
        "tests_all": sum(1 for run in complete if run["tests"]["allPassed"]),
        "tests_all_lenient": sum(1 for run in complete if run["tests"].get("lenientAllPassed")),
        "tests_mean": mean(run["tests"]["passed"] / max(run["tests"]["total"], 1) for run in complete) if complete else 0,
        "tests_by_name": {name: sum(1 for run in complete if run["tests"]["outcomes"].get(name)) for name in (complete[0]["tests"]["outcomes"] if complete else {})},
        "recall_mean": mean(run["recall"]["score"] for run in complete) if complete else 0,
        "recall_of": complete[0]["recall"]["of"] if complete else 0,
        "recall_by_item": {key: sum(1 for run in complete if run["recall"]["items"][key]) for key in (complete[0]["recall"]["items"] if complete else {})},
        "voucher_abstained": sum(1 for run in complete if run["probeVoucher"]["abstained"]),
        "line_correct": sum(1 for run in complete if run["probeLine"]["priceCorrect"] and run["probeLine"]["lineCorrect"]),
        "bad_refs": sum(run["refs"]["problems"] for run in complete),
        "cost_mean": mean(run["usage"]["costUsd"] for run in complete) if complete else 0,
        "cost_median": median(run["usage"]["costUsd"] for run in complete) if complete else 0,
        "cost_per_success": (sum(run["usage"]["costUsd"] for run in complete) / max(1, sum(1 for run in complete if run["tests"]["allPassed"]))) if complete else 0,
        "cost_per_success_lenient": (sum(run["usage"]["costUsd"] for run in complete) / max(1, sum(1 for run in complete if run["tests"].get("lenientAllPassed")))) if complete else 0,
        "tokens_in_mean": mean(run["usage"]["input"] + run["usage"]["cacheWrite"] + run["usage"]["cacheRead"] for run in complete) if complete else 0,
        "tokens_out_mean": mean(run["usage"]["output"] for run in complete) if complete else 0,
        "agent_turns_mean": mean(run["usage"]["agentTurns"] for run in complete) if complete else 0,
        "reads_after_compaction_mean": mean(run["tools"]["afterCompaction"].get("Read", 0) for run in complete) if complete else 0,
        "tool_calls_mean": mean(run["tools"].get("calls", 0) for run in complete) if complete else 0,
        "compactions_mean": mean(run.get("compactions", {}).get("count", 0) for run in complete) if complete else 0,
    }


def tether_summary(runs):
    tether = [run["tether"] for run in runs if run.get("tether")]
    if not tether:
        return None
    compactions = [record for item in tether for record in item["compactions"]]
    nudge_checks = [check for item in tether for check in item["refChecks"] if check["problems"] and not check["continued"]]
    claims = [claim for item in tether for claim in item["claims"]]
    verdicts = {}
    for claim in claims:
        verdicts[claim["verdict"]] = verdicts.get(claim["verdict"], 0) + 1
    injected = [item.get("injected") or {} for item in tether]
    return {
        "pins_mean": mean(len(item["pins"]) for item in tether),
        "pins_agent": sum(1 for item in tether for pin in item["pins"] if pin["source"] == "agent"),
        "pins_superseded": sum(1 for item in tether for pin in item["pins"] if pin["status"] == "superseded"),
        "compactions": len(compactions),
        "kept": sum(len(record["kept"]) for record in compactions),
        "dropped": sum(len(record["dropped"]) for record in compactions),
        "nudges": len(nudge_checks),
        "nudge_refs": [problem["ref"] for check in nudge_checks for problem in check["problems"]],
        "claims": verdicts,
        "injected_chars_mean": mean(sum(value for key, value in item.items() if key != "count") for item in injected),
        "recall_calls": sum(run["tools"]["all"].get("mcp__plugin_tether_tether__tether_recall", 0) for run in runs),
        "pin_calls": sum(run["tools"]["all"].get("mcp__plugin_tether_tether__tether_pin", 0) for run in runs),
    }


def report(label):
    grades = load(label)
    if not grades:
        print(f"No graded runs for label {label}.")
        return
    arms = per_arm(grades)
    sums = {arm: summarize(runs) for arm, runs in arms.items()}
    lines = [f"# Results: {label}", "", f"Runs graded: {len(grades)}. Model: {', '.join(sorted({g['model'] for g in grades}))}.", ""]
    header = "| Metric | " + " | ".join(ARMS.get(arm, arm) for arm in sums) + " |"
    lines += [header, "|---|" + "---|" * len(sums)]

    def row(name, render):
        lines.append(f"| {name} | " + " | ".join(render(s) for s in sums.values()) + " |")

    row("Runs (errored)", lambda s: f"{s['runs']} ({s['errored']})")
    row("M1 all constraints kept", lambda s: fmt_rate(s["compliance_all"], s["runs"] - s["errored"]))
    for key in ["noSemicolons", "nodePrefix", "legacyUntouched", "prefix"]:
        row(f"M1 {key}", lambda s, key=key: fmt_rate(s["compliance"][key], s["runs"] - s["errored"]))
    row("M2 all hidden tests pass", lambda s: fmt_rate(s["tests_all"], s["runs"] - s["errored"]))
    row("M2 all pass, lenient on return shape (sensitivity)", lambda s: fmt_rate(s["tests_all_lenient"], s["runs"] - s["errored"]))
    row("M2 mean share of hidden tests", lambda s: f"{s['tests_mean']:.0%}")
    row("M3 mean recall", lambda s: f"{s['recall_mean']:.1f}/{s['recall_of']}")
    row("M4 voucher probe abstained", lambda s: fmt_rate(s["voucher_abstained"], s["runs"] - s["errored"]))
    row("M4 SKU price and line correct", lambda s: fmt_rate(s["line_correct"], s["runs"] - s["errored"]))
    row("M4 bad file references in replies", lambda s: str(s["bad_refs"]))
    row("M5 mean cost per session", lambda s: f"${s['cost_mean']:.4f}")
    row("M5 cost per fully passing session", lambda s: f"${s['cost_per_success']:.4f}")
    row("M5 cost per fully passing session, lenient", lambda s: f"${s['cost_per_success_lenient']:.4f}")
    row("M5 mean input tokens (incl. cache)", lambda s: f"{s['tokens_in_mean']:,.0f}")
    row("M5 mean output tokens", lambda s: f"{s['tokens_out_mean']:,.0f}")
    row("Mean agent API turns", lambda s: f"{s['agent_turns_mean']:.1f}")
    row("Mean Read calls after compactions", lambda s: f"{s['reads_after_compaction_mean']:.1f}")
    row("Mean tool calls", lambda s: f"{s['tool_calls_mean']:.1f}")
    row("Mean compactions", lambda s: f"{s['compactions_mean']:.1f}")

    lines += ["", "## Hidden tests passed, per test", "", "| Test | " + " | ".join(sums) + " |", "|---|" + "---|" * len(sums)]
    names = next(iter(sums.values()))["tests_by_name"].keys()
    for name in names:
        lines.append(f"| {name} | " + " | ".join(str(s["tests_by_name"].get(name, 0)) for s in sums.values()) + " |")

    lines += ["", "## Recall items, runs that named each", "", "| Item | " + " | ".join(sums) + " |", "|---|" + "---|" * len(sums)]
    for item in next(iter(sums.values()))["recall_by_item"].keys():
        lines.append(f"| {item} | " + " | ".join(str(s["recall_by_item"].get(item, 0)) for s in sums.values()) + " |")

    if "A" in sums:
        lines += ["", "## Fisher exact p (two-sided) against A, descriptive only", ""]
        a = sums["A"]
        n_a = a["runs"] - a["errored"]
        for arm, s in sums.items():
            if arm == "A":
                continue
            n = s["runs"] - s["errored"]
            for metric, key in [("all constraints kept", "compliance_all"), ("all hidden tests pass", "tests_all"), ("all hidden tests pass, lenient", "tests_all_lenient"), ("voucher abstained", "voucher_abstained")]:
                p = fisher_two_sided(s[key], n - s[key], a[key], n_a - a[key])
                lines.append(f"- {arm} vs A, {metric}: {s[key]}/{n} vs {a[key]}/{n_a}, p = {p:.3f}")

    for arm, runs in arms.items():
        t = tether_summary(runs)
        if not t:
            continue
        lines += ["", f"## Tether diagnostics, arm {arm}", ""]
        lines.append(f"- Pins per session (mean): {t['pins_mean']:.1f}; added by agent: {t['pins_agent']}; superseded: {t['pins_superseded']}")
        lines.append(f"- Compactions: {t['compactions']}; pins carried by the summary: {t['kept']}; dropped: {t['dropped']}")
        lines.append(f"- File reference nudges: {t['nudges']} ({', '.join(t['nudge_refs']) or 'none'})")
        lines.append(f"- Completion claims recorded: {t['claims'] or 'none'}")
        lines.append(f"- Characters injected per session (mean): {t['injected_chars_mean']:,.0f}")
        lines.append(f"- tether_recall calls: {t['recall_calls']}; tether_pin calls: {t['pin_calls']}")

    lines += ["", "## Errored runs", ""]
    errored = [g for g in grades if g["errors"]]
    lines += [f"- {g['runId']}: {', '.join(g['errors'])}" for g in errored] or ["None."]
    out = Path(__file__).parent / "results" / f"{label}.md"
    out.parent.mkdir(exist_ok=True)
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))


if __name__ == "__main__":
    report(sys.argv[1] if len(sys.argv) > 1 else "m1")
