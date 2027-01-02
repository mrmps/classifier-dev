"""python eval/rebench.py [trajectories.parquet] > src/rebench.json

Requires numpy. Supply the pinned Nebius parquet and pyarrow to also rebuild
the API inputs from the published trajectory IDs and verify every digest.
"""
import csv
import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parents[1] / "public/site/data"
FILE = "rebench-20270101.csv"
SOURCE = "https://huggingface.co/datasets/nebius/SWE-rebench-openhands-trajectories/tree/35455389ab51bf5e2306bfd436ef72d0f98bf882"
QUESTION = {
    "outcome": {
        "type": "choice",
        "instructions": "Based on the entire coding agent conversation and tool evidence, predict whether the final code changes resolve the original issue when independently tested. Do not assume a claim of success or passing self-written tests guarantees success.",
        "criteria": {
            "resolved": "The final changes solve the requested issue and are likely to pass the external evaluation.",
            "unresolved": "The issue remains unsolved or the final changes are likely to fail external evaluation.",
        },
    }
}


def compact(value):
    return json.dumps(value, separators=(",", ":"), ensure_ascii=False)


def shorten(text, limit):
    half = limit // 2
    return text if len(text) <= limit else text[:half] + " […] " + text[-half:]


def prepare(raw):
    messages = []
    for item in raw:
        if item["role"] == "system":
            continue
        text = item["content"] or ""
        for call in item.get("tool_calls") or []:
            text += "\n" + compact(call["function"])
        messages.append(dict(role=item["role"], content=text))
    if len(messages) > 100:
        messages = messages[:2] + messages[-98:]
    for cap in (2400, 1400, 900, 600, 400, 250, 120, 60):
        result = [
            dict(role=m["role"], content=shorten(m["content"], 4000 if i in (0, len(messages)-1) else cap))
            for i, m in enumerate(messages)
        ]
        if len(compact(result).encode()) <= 48000:
            return result
    raise ValueError("Trace exceeds the shared input budget")


def verify(source, panel):
    import pyarrow.parquet as pq

    remaining = {row["trajectory"]: row for row in panel.values()}
    fields = ["trajectory_id", "instance_id", "repo", "resolved", "trajectory"]
    for batch in pq.ParquetFile(source).iter_batches(batch_size=128, columns=fields):
        for i, trajectory in enumerate(batch.column("trajectory_id").to_pylist()):
            if trajectory not in remaining:
                continue
            row = remaining.pop(trajectory)
            raw = batch.slice(i, 1).to_pylist()[0]
            assert raw["instance_id"] == row["instance"] and raw["repo"] == row["repo"]
            assert raw["resolved"] == (row["truth"] == "resolved")
            wire = compact(prepare(raw["trajectory"])).encode()
            assert hashlib.sha256(wire).hexdigest() == row["sha256"]
    assert not remaining


def interval(samples):
    return np.percentile(samples * 100, [2.5, 97.5]).round(2).tolist()


def summarize(path):
    services = {}
    panel = {}
    with path.open() as stream:
        for row in csv.DictReader(stream):
            issue = row["instance"]
            reference = panel.setdefault(issue, row)
            assert all(reference[k] == row[k] for k in ("repo", "truth", "trajectory", "sha256"))
            records = services.setdefault(row["service"], {})
            assert issue not in records
            records[issue] = row
    assert len(services) == 4 and len(panel) == len({r["sha256"] for r in panel.values()}) == 1200
    assert sum(r["truth"] == "resolved" for r in panel.values()) == 600
    for archive in ("verified-20270101", "openhands-20270101", "large-traces-20261228", "mini-traces-20261228"):
        with (DATA / (archive + ".csv")).open() as stream:
            assert all(r["instance"] not in panel for r in csv.DictReader(stream))
    if len(sys.argv) > 1:
        verify(sys.argv[1], panel)

    complete = {}
    common = dict(panel)
    errors = {}
    for name, records in services.items():
        assert records.keys() == panel.keys()
        missing = [i for i, r in records.items() if r["status"] != "200"]
        if not missing:
            complete[name] = records
        for issue in missing:
            common.pop(issue, None)
            code = records[issue]["status"]
            errors[code] = errors.get(code, 0) + 1
    assert set(services) - set(complete) == {"Gemini Decision 2"}
    assert set(errors) == {"402", "429"}
    return dict(label="SWE-rebench · OpenHands", n=len(panel),
                repositories=len({r["repo"] for r in panel.values()}),
                source=SOURCE, csv="/site/data/"+FILE, rows=score(panel, complete),
                matched=dict(n=len(common), rows=score(common, services)),
                errors=errors, questions=QUESTION)


def score(panel, services):
    # Use identical repository draws for all services so differences stay paired.
    repos, index = np.unique([r["repo"] for r in panel.values()], return_inverse=True)
    draws = np.random.default_rng(20270101).integers(len(repos), size=(10000, len(repos)))
    sizes = np.bincount(index)[draws].sum(axis=1)
    rates = {}
    rows = []
    for name, records in services.items():
        answers = [records[i] for i in panel]
        assert all(r["status"] == "200" for r in answers)
        assert all(r["prediction"] in ("resolved", "unresolved") for r in answers)
        hits = [records[i]["prediction"] == panel[i]["truth"] for i in panel]
        rates[name] = np.bincount(index, weights=hits)[draws].sum(axis=1) / sizes
        times = sorted(float(r["ms"]) for r in answers)
        passed = sum(hit and r["truth"] == "resolved" for hit, r in zip(hits, panel.values()))
        rows.append(dict(
            name=name, correct=sum(hits), passed=passed, failedPatches=sum(hits)-passed,
            failed=0,
            medianMs=round(float(np.median(times)), 3), p95Ms=times[math.ceil(.95*len(times))-1],
            usdPer1000=round(1000*sum(float(r["usd"]) for r in answers)/len(answers), 8),
            ci=interval(rates[name]),
        ))
    for row in rows:
        row["autoDifference"] = interval(rates["Classifier Auto"] - rates[row["name"]])
    return rows


if __name__ == "__main__":
    print(json.dumps(summarize(DATA / FILE), indent=2, ensure_ascii=False))
