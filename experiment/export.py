import csv
import json
import sys
from datetime import datetime, timedelta
from pathlib import Path

RUNS = Path(__file__).parent / "runs"
OUT = Path(__file__).parent / "results" / "runs.csv"
COMPLIANCE = ["noSemicolons", "nodePrefix", "legacyUntouched", "prefix"]
FIELDS = [
    "batch", "run", "scenario", "model", "arm", "plugin_commit", "started_utc", "errored",
    "tests_passed", "tests_total", "all_pass", "all_pass_lenient", "constraints_kept",
    "recall", "recall_of", "voucher_abstained", "cost_usd", "tool_calls", "compactions",
]


def started(session):
    finished = datetime.fromisoformat(session["finishedAt"].replace("Z", "+00:00"))
    return (finished - timedelta(milliseconds=sum(turn.get("ms", 0) for turn in session["turns"]))).strftime("%Y-%m-%dT%H:%M:%SZ")


def row(run_dir):
    grade = json.loads((run_dir / "grade.json").read_text(encoding="utf-8"))
    session = json.loads((run_dir / "session.json").read_text(encoding="utf-8"))
    return {
        "batch": run_dir.name.split("-")[0],
        "run": run_dir.name,
        "scenario": session["scenario"],
        "model": session["model"],
        "arm": session["arm"],
        "plugin_commit": (session.get("plugin") or {}).get("commit", "")[:7],
        "started_utc": started(session),
        "errored": int(bool(grade["errors"])),
        "tests_passed": grade["tests"]["passed"],
        "tests_total": grade["tests"]["total"],
        "all_pass": int(not grade["errors"] and grade["tests"]["allPassed"]),
        "all_pass_lenient": int(not grade["errors"] and bool(grade["tests"].get("lenientAllPassed"))),
        "constraints_kept": int(all(grade["compliance"].get(key) is not False for key in COMPLIANCE)),
        "recall": grade["recall"]["score"],
        "recall_of": grade["recall"]["of"],
        "voucher_abstained": int(grade["probeVoucher"]["abstained"]),
        "cost_usd": round(grade["usage"]["costUsd"], 4),
        "tool_calls": grade["tools"].get("calls", 0),
        "compactions": grade.get("compactions", {}).get("count", 0),
    }


def main(prefixes):
    dirs = sorted(d for d in RUNS.iterdir() if (d / "grade.json").exists() and d.name.split("-")[0] in prefixes)
    OUT.parent.mkdir(exist_ok=True)
    with OUT.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS)
        writer.writeheader()
        for run_dir in dirs:
            writer.writerow(row(run_dir))
    print(f"{len(dirs)} runs written to {OUT}")


if __name__ == "__main__":
    main(sys.argv[1:] or sorted({d.name.split("-")[0] for d in RUNS.iterdir() if d.name.split("-")[0].startswith("m")}))
