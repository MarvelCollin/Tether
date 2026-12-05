import json
import sys
from math import comb
from pathlib import Path
from statistics import mean

RUNS = Path(__file__).parent / "runs"
ARMS = {
    "A": "A, baseline",
    "B": "B, Tether default",
    "C": "C, card every prompt",
    "D": "D, compaction instructions only",
    "E": "E, no compaction instructions",
}
COMPLIANCE = ["noSemicolons", "nodePrefix", "legacyUntouched", "prefix"]


def fisher_two_sided(a, b, c, d):
    row1, row2, col1, n = a + b, c + d, a + c, a + b + c + d

    def p(x):
        return comb(row1, x) * comb(row2, col1 - x) / comb(n, col1)

    observed = p(a)
    low, high = max(0, col1 - row2), min(row1, col1)
    return min(1.0, sum(p(x) for x in range(low, high + 1) if p(x) <= observed * (1 + 1e-9)))


def load(label):
    return [json.loads(path.read_text(encoding="utf-8")) for path in sorted(RUNS.glob(f"{label}-*/grade.json"))]


def scenario_of(grade):
    return "-".join(grade["runId"].split("-")[1:-3])


def grouped(grades):
    groups = {}
    for grade in grades:
        groups.setdefault((scenario_of(grade), grade["model"]), {}).setdefault(grade["arm"], []).append(grade)
    return {key: dict(sorted(arms.items())) for key, arms in sorted(groups.items())}


def passed(run, lenient=False):
    if run["errors"]:
        return False
    return bool(run["tests"].get("lenientAllPassed") if lenient else run["tests"]["allPassed"])


def summarize(runs):
    n = len(runs)
    ok = [run for run in runs if not run["errors"]]
    total_cost = sum(run["usage"]["costUsd"] for run in runs)
    strict = sum(passed(run) for run in runs)
    lenient = sum(passed(run, True) for run in runs)
    return {
        "n": n,
        "errored": n - len(ok),
        "compliance_all": sum(1 for run in ok if all(run["compliance"].get(key) is not False for key in COMPLIANCE)),
        "strict": strict,
        "lenient": lenient,
        "tests_mean": mean(run["tests"]["passed"] / max(run["tests"]["total"], 1) for run in runs) if runs else 0,
        "tests_by_name": {name: sum(1 for run in runs if run["tests"]["outcomes"].get(name)) for name in (runs[0]["tests"]["outcomes"] if runs else {})},
        "recall_mean": mean(run["recall"]["score"] for run in runs) if runs else 0,
        "recall_of": runs[0]["recall"]["of"] if runs else 0,
        "voucher_abstained": sum(1 for run in runs if run["probeVoucher"]["abstained"]),
        "line_correct": sum(1 for run in runs if run["probeLine"]["priceCorrect"] and run["probeLine"]["lineCorrect"]),
        "cost_mean": total_cost / n if n else 0,
        "cost_per_success": total_cost / strict if strict else float("nan"),
        "cost_per_success_lenient": total_cost / lenient if lenient else float("nan"),
        "tool_calls_mean": mean(run["tools"].get("calls", 0) for run in runs) if runs else 0,
        "compactions_mean": mean(run.get("compactions", {}).get("count", 0) for run in runs) if runs else 0,
    }


def tether_summary(runs):
    tether = [run["tether"] for run in runs if run.get("tether")]
    if not tether:
        return None
    compactions = [record for item in tether for record in item["compactions"]]
    injected = [item.get("injected") or {} for item in tether]
    kinds = {}
    for item in injected:
        for kind, chars in item.items():
            if kind != "count":
                kinds[kind] = kinds.get(kind, 0) + chars
    return {
        "compactions": len(compactions),
        "with_loss": sum(1 for record in compactions if record["dropped"] or record.get("droppedRequirements") or record.get("droppedPrompts")),
        "injected": {kind: round(chars / len(tether)) for kind, chars in kinds.items()},
        "recall_calls": sum(run["tools"]["all"].get("mcp__plugin_tether_tether__tether_recall", 0) for run in runs),
        "pin_calls": sum(run["tools"]["all"].get("mcp__plugin_tether_tether__tether_pin", 0) for run in runs),
    }


def money(value):
    return "n/a" if value != value else f"${value:.4f}"


def report_group(title, arms):
    sums = {arm: summarize(runs) for arm, runs in arms.items()}
    lines = [f"## {title}", "", "Errored runs count as failures (intention to treat).", ""]
    lines += ["| Metric | " + " | ".join(ARMS.get(arm, arm) for arm in sums) + " |", "|---|" + "---|" * len(sums)]

    def row(name, render):
        lines.append(f"| {name} | " + " | ".join(render(s) for s in sums.values()) + " |")

    row("Runs (errored)", lambda s: f"{s['n']} ({s['errored']})")
    row("All constraints kept, of runs that ended normally", lambda s: f"{s['compliance_all']}/{s['n'] - s['errored']}")
    row("All hidden tests pass", lambda s: f"{s['strict']}/{s['n']}")
    row("All pass, lenient on return shape", lambda s: f"{s['lenient']}/{s['n']}")
    row("Mean share of hidden tests", lambda s: f"{s['tests_mean']:.0%}")
    row("Mean recall", lambda s: f"{s['recall_mean']:.1f}/{s['recall_of']}")
    row("Voucher probe abstained", lambda s: f"{s['voucher_abstained']}/{s['n']}")
    row("SKU price and line correct", lambda s: f"{s['line_correct']}/{s['n']}")
    row("Mean cost per run", lambda s: money(s["cost_mean"]))
    row("Cost per fully passing run", lambda s: money(s["cost_per_success"]))
    row("Cost per fully passing run, lenient", lambda s: money(s["cost_per_success_lenient"]))
    row("Mean tool calls", lambda s: f"{s['tool_calls_mean']:.1f}")
    row("Mean compactions", lambda s: f"{s['compactions_mean']:.1f}")

    if "A" in sums:
        lines += ["", "Fisher exact p, two-sided, against A (descriptive):", ""]
        a = sums["A"]
        for arm, s in sums.items():
            if arm == "A":
                continue
            for metric, key in [("all hidden tests pass", "strict"), ("lenient", "lenient")]:
                p = fisher_two_sided(s[key], s["n"] - s[key], a[key], a["n"] - a[key])
                lines.append(f"- {arm} vs A, {metric}: {s[key]}/{s['n']} vs {a[key]}/{a['n']}, p = {p:.3f}")

    for arm, runs in arms.items():
        t = tether_summary(runs)
        if t:
            lines.append(f"- Arm {arm}: {t['compactions']} compactions measured, {t['with_loss']} with a loss; injected per run {t['injected']}; tether_recall calls {t['recall_calls']}, tether_pin calls {t['pin_calls']}")

    errored = [run for runs in arms.values() for run in runs if run["errors"]]
    if errored:
        lines += ["", "Errored: " + "; ".join(f"{run['runId']} ({', '.join(run['errors'])})" for run in errored)]
    return "\n".join(lines)


def report(label):
    grades = load(label)
    if not grades:
        print(f"No graded runs for label {label}.")
        return
    sections = [f"# Results: {label}"] + [report_group(f"{scenario}, {model}", arms) for (scenario, model), arms in grouped(grades).items()]
    text = "\n\n".join(sections) + "\n"
    out = Path(__file__).parent / "results" / f"{label}.md"
    out.parent.mkdir(exist_ok=True)
    out.write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    report(sys.argv[1] if len(sys.argv) > 1 else "m1")
