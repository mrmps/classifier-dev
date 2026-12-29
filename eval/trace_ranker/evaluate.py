"""Replay long-trace evidence selection without calling a decision service.

With the pinned snapshot in train.py and inference/{traces,long} requirements:
python eval/trace_ranker/evaluate.py trajectories.parquet
TRACE_RANKER=learned python eval/trace_ranker/evaluate.py trajectories.parquet

Use --export to write inputs, questions and labels as JSONL to stdout for a
separate classifier replay. That stream contains original public trace content.
Never send the gold, task id, group or proof offsets to a model.
"""

import json
import sys
from collections import Counter
from pathlib import Path

from train import digest, normalize, pq, wire


def cases(path):
    data = json.loads(Path(__file__).with_name("holdout.json").read_text())
    pending = {c["id"]: c for c in data["cases"]}
    train = {
        json.loads(line)[0]
        for line in Path(__file__).with_name("training.jsonl").read_text().splitlines()
    }
    if train & pending.keys() or len(pending) != len(data["cases"]):
        raise ValueError("Training overlap or duplicate case")
    for b in pq.ParquetFile(path).iter_batches(
        batch_size=128, columns=["trajectory_id", "trajectory"]
    ):
        for i, tid in enumerate(b["trajectory_id"].to_pylist()):
            c = pending.pop(digest(tid)[:16], None)
            if not c:
                continue
            trace = {"messages": normalize(b["trajectory"][i].as_py())}
            if digest(wire(trace)) != c["sha"]:
                raise ValueError("Input hash mismatch")
            qs = {k: data["questions"][k] for k in c["gold"]}
            for k, labels in c["options"].items():
                qs[k] = {**qs[k], "criteria": dict.fromkeys(labels)}
            yield c, {"trace": trace, "questions": qs}
        if not pending:
            return
    raise ValueError("Missing cases. Check the snapshot revision.")


def check(path):
    sys.path.append(str(Path(__file__).resolve().parents[2] / "inference" / "long"))
    import selector
    import server

    found, total = Counter(), Counter()
    for c, body in cases(path):
        if not c["proof"]:
            continue
        qs, state, spans, *_ = server.prepare(body)
        # Observe Long's actual final source ranges. Searching the packed text
        # for duplicates would credit earlier, identical runs incorrectly.
        chosen = []

        def capture(frame, event, value, chosen=chosen):
            if event == "return" and frame.f_code == selector.select.__code__:
                ctx = frame.f_locals
                for k, frag in ctx["selected"].items():
                    i = ctx["starts"][k]
                    chosen.append((i, i + len(frag)))

        previous = sys.getprofile()
        sys.setprofile(capture)
        try:
            selector.select(state, qs)
        finally:
            sys.setprofile(previous)
        intervals = [
            (p + max(a, i) - a, p + min(b, j) - a)
            for a, b, key, _, p in spans
            if key == "trace"
            for i, j in chosen
            if a < j and b > i
        ]
        for k, pairs in c["proof"].items():
            total[k] += 1
            found[k] += all(any(a <= x and b >= y for a, b in intervals) for x, y in pairs)
    print(
        json.dumps(
            {k: [found[k], n] for k, n in total.items()}
            | {"all": [sum(found.values()), sum(total.values())]}
        )
    )


if __name__ == "__main__":
    if "--export" in sys.argv:
        for c, body in cases(sys.argv[1]):
            print(wire({**c, **body}))
    else:
        check(sys.argv[1])
