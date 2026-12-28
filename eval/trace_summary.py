"""Export only aggregate metrics from the private SellTraces evaluation."""
import json
import math
import statistics
import sys
from pathlib import Path


def scores(rows, method):
    results = [r["methods"][method] for r in rows]
    answered = [r for r in results if r["status"] == 200]
    times = sorted(r["elapsed"] for r in answered)
    matches = [
        [a == b for a, b in zip(r["reference"], result["answer"] or [None, None], strict=True)]
        for r, result in zip(rows, results)
    ]
    return dict(
        task=sum(m[0] for m in matches),
        outcome=sum(m[1] for m in matches),
        both=sum(all(m) for m in matches),
        median=round(statistics.median(times), 4),
        p95=times[math.ceil(0.95 * len(times)) - 1],
        perThousand=round(statistics.mean(r["list_usd"] for r in answered) * 1000, 5),
        failures=len(rows) - len(answered),
    )


def cohort(rows):
    return {"n": len(rows), **{m: scores(rows, m) for m in ("adaptive", "single", "full", "raven")}}


if __name__ == "__main__":
    rows = json.loads(Path(sys.argv[1]).read_text())
    assert len({r["case"] for r in rows}) == len(rows)
    assert all(len(r["reference"]) == 2 and all(r["reference"]) for r in rows)
    summary = dict(
        all=cohort(rows),
        fresh=cohort([r for r in rows if r["split"] == "fresh"]),
        reviewedTwice=sum(bool(r["audit"]) for r in rows),
        secondPasses=sum(r["methods"]["adaptive"].get("calls") == 2 for r in rows),
    )
    print(json.dumps(summary, indent=2))
