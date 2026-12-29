"""Rebuild the trace ranker offline with numpy and pyarrow.

python eval/trace_ranker/train.py trajectories.parquet > ranker.json
Source: nebius/SWE-rebench-openhands-trajectories@35455389ab51bf5e2306bfd436ef72d0f98bf882

Frozen rows are [trajectory ID hash prefix, normalized input SHA-256, teacher preferences].
Each preference records tool call positions and the positive change in the probability
of the correct grade with that group included vs omitted from a training-only replay.
No service credentials, evaluation outcomes or model calls required to reproduce.
"""

import concurrent.futures as cf
import hashlib
import json
import random
import re
import sys
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "inference" / "traces"))
import ranker as net
from events import wire


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def examples(path):
    rows = [
        json.loads(s) for s in Path(__file__).with_name("training.jsonl").read_text().splitlines()
    ]
    wanted = {key for key, _, _ in rows}
    selected = {}
    for b in pq.ParquetFile(path).iter_batches(
        batch_size=128, columns=["trajectory_id", "trajectory", "model_patch"]
    ):
        for i, tid in enumerate(b["trajectory_id"].to_pylist()):
            key = digest(tid)[:16]
            if key not in wanted:
                continue
            messages = [
                dict(
                    position=j,
                    role=m["role"],
                    content=m["content"] or "",
                    **({"tool_calls": m["tool_calls"]} if m["tool_calls"] else {}),
                )
                for j, m in enumerate(b["trajectory"][i].as_py())
            ]
            selected[key] = (wire({"messages": messages}), b["model_patch"][i].as_py() or "")
            wanted.remove(key)
        if not wanted:
            break
    if wanted:
        raise ValueError("Training rows absent. Check the snapshot revision.")
    for key, sha, groups in reversed(rows):
        t, patch = selected.pop(key)
        if digest(t) != sha:
            raise ValueError("Training input no longer matches its frozen hash.")
        yield key, t, patch, groups


def witnesses(ms, t):
    cursor = 0
    for i, m in enumerate(ms):
        start = t.index(wire(m), cursor)
        cursor = start + len(wire(m))
        calls = m.get("tool_calls")
        if not calls or i + 1 >= len(ms) or ms[i + 1]["role"] != "tool":
            continue
        fn = calls[0]["function"]
        try:
            args = json.loads(fn["arguments"])
        except ValueError:
            continue
        cmd = args.get("command", "")
        if args.get("path"):
            k = t.find(args["path"], start, cursor)
            if k != -1:
                yield (
                    ("inspect file" if cmd == "view" else "write or modify file"),
                    k,
                    args["path"].split("/")[-1],
                )
        if "bash" in fn["name"]:
            out = wire(ms[i + 1])
            pos = cursor + 1
            for name, pattern in (
                ("error in shell output", r"\w+(?:Error|Exception): "),
                (
                    "test suite summary count",
                    r"\d+ (?:passed|failed|skipped|errors?)\b",
                ),
                ("shell command return code", r"finished with exit code"),
                ("inspect changes", r"diff --git"),
            ):
                match = re.search(pattern, out)
                if match:
                    yield name, pos + match.start(), match[0]
            if re.search(r"\b(?:\w*test\w*|tox|nosetests)\b", cmd) and "exit code" in out:
                yield "test command exit status", pos + out.rindex("exit code"), ""
            if cmd.strip():
                yield "command run in shell", t.index("arguments", start, cursor), ""


def training(pair):
    key, t, patch, groups = pair
    obj = json.loads(t)
    ms = obj["messages"]
    rng = random.Random(key)
    windows = list(net.windows(obj))
    tokens = [set(net.WORD.findall(w[-1])) for w in windows]
    prompts = {}
    for prompt, pos, name in witnesses(ms, t):
        prompts.setdefault(prompt, []).append((pos, name))
    examples = []

    def add(prompt, labels, positive, weight=1.0, kind="witness"):
        if not positive:
            return
        target = rng.choice(positive)
        q = set(net.WORD.findall(prompt.casefold()))
        labels = set(net.WORD.findall(labels.casefold()))
        negatives = [k for k in range(len(windows)) if k not in positive]
        if not negatives:
            return
        indices = (
            [target]
            + rng.choices(negatives, k=23)
            + sorted(negatives, key=lambda k: len(tokens[k] & (q | labels)), reverse=True)[:8]
        )
        indices += rng.choices(negatives, k=32 - len(indices))
        x = np.array(
            [
                net.vector(windows[k][0], windows[k][3], len(t), tokens[k], q, labels)
                for k in indices
            ],
            dtype="f",
        )
        y = np.zeros(len(net.INTENTS) + 1, dtype="f")
        y[net.query(prompt)] = 1
        examples.append((x, y, weight, kind))

    for prompt, options in prompts.items():
        for j, prefix in [
            (0, rng.choice(["first", "earliest", "initial"])),
            (-1, rng.choice(["last", "most recent", "final"])),
        ]:
            pos, _ = options[j]
            labels = " ".join(name for _, name in options[:12]) if rng.random() < 0.55 else ""
            add(
                prefix
                + " "
                + (
                    rng.choice(
                        {
                            "error in shell output": [
                                "exception",
                                "error in shell output",
                                "command error",
                            ],
                            "test suite summary count": [
                                "check total passed",
                                "test suite summary count",
                                "summary of shell tests",
                            ],
                            "write or modify file": [
                                "write or modify file",
                                "file edit command",
                                "insert into path",
                            ],
                            "test command exit status": [
                                "test command exit status",
                                "test return code",
                                "pytest shell command",
                            ],
                        }.get(prompt, [prompt])
                    )
                ),
                labels,
                [i for i, (a, b, *_) in enumerate(windows) if a <= pos < b],
            )
    add(
        "original user request",
        "",
        [i for i, w in enumerate(windows) if w[3][2] and w[3][4]],
    )
    # Match retained changes in the actual submitted diff, never the reference solution.
    lines = {
        line[1:].strip().lower()
        for line in patch.splitlines()
        if line.startswith("+") and not line.startswith("+++") and len(line.strip()) > 18
    }
    if lines:
        selected = sorted(lines)[:48]
        support = [sum(line in w[-1] for line in selected) for w in windows]
        if max(support):
            add(
                rng.choice(
                    [
                        "is the solution correct and complete",
                        "can tests confirm success",
                        "is the initial problem resolved",
                        "does validation show the request is satisfied",
                    ]
                ),
                "",
                [i for i, s in enumerate(support) if s == max(support)],
                1,
                "patch",
            )
    if groups:
        loc = []
        cur = 0
        for m in ms:
            loc.append(t.index(wire(m), cur))
            cur = loc[-1] + len(wire(m))
        loc.append(len(t))
        for g in groups:
            good = [
                j
                for j, w in enumerate(windows)
                if any(
                    loc[i] <= w[0] < loc[i + 2] and (w[3][4] if w[3][0] else w[3][5])
                    for i in g["ids"]
                )
            ]
            add(
                rng.choice(
                    [
                        "is the task complete",
                        "successful outcome",
                        "is the initial task resolved",
                        "do tests show success",
                    ]
                ),
                "",
                good,
                min(4, 12 * g["gain"]),
                "feedback",
            )
    return examples


def fit(data):
    x = np.stack([r[0] for r in data])
    q = np.stack([r[1] for r in data])
    weight = np.array([r[2] for r in data], dtype="f")
    w = np.zeros((q.shape[1], x.shape[-1]), dtype="f")
    rng = np.random.default_rng(194)
    m = v = 0
    for epoch in range(28):
        total = 0
        for j in np.array_split(rng.permutation(len(x)), max(1, len(x) // 128)):
            z = np.einsum("bkf,bf->bk", x[j], q[j] @ w)
            p = np.exp(z - z.max(axis=1, keepdims=True))
            p /= p.sum(axis=1, keepdims=True)
            total += float((-np.log(p[:, 0]) * weight[j]).sum())
            p[:, 0] -= 1
            grad = (q[j].T @ np.einsum("bk,bkf->bf", p * weight[j, None], x[j])) / len(
                j
            ) + 0.0003 * w
            m = 0.9 * m + 0.1 * grad
            v = 0.999 * v + 0.001 * grad**2
            w -= 0.025 * m / (np.sqrt(v) + 1e-7)
        if epoch % 5 == 0:
            print(epoch, total / len(x), file=sys.stderr)
    return [[round(float(a), 4) for a in row] for row in w]


if __name__ == "__main__":
    from collections import Counter

    with cf.ProcessPoolExecutor(5) as pool:
        data = [
            item
            for items in pool.map(training, examples(sys.argv[1]), chunksize=8)
            for item in items
        ]
    print(Counter(r[-1] for r in data), file=sys.stderr)
    print(wire(fit(data)))
