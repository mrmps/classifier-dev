"""Paired choice recall on a frozen, authorized private corpus. Never commit inputs or quotes.

python trace_bench.py cases.json <sha256> output.json [--endpoint http://127.0.0.1:8727/v1/traces]
Requires httpx, pypdfium2 and tesseract. Input rows have id, trace.messages (role/content),
compact, attachments, questions, gold and short reviewed proof per field.
"""

import argparse
import base64
import hashlib
import json
import os
import re
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx
import pypdfium2 as pdf


def wire(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def raven(case, extract, positions=False):
    messages = []
    for m in case["trace"]["messages"]:
        role = {"assistant": "ai", "user": "human"}.get(m["role"], m["role"])
        content = m["content"]
        if not isinstance(content, str):
            content = wire(content)
        if positions:
            content = f"position {m['position']}\n" + content
        for field in ("contentBlocks", "tool_calls"):
            if m.get(field):
                content += "\n" + wire(m[field])
        messages.append({"role": role, "content": content})
    for f in case["attachments"]:
        kind = f["mime_type"]
        raw = base64.b64decode(f["data"])
        title = f"{f['id']}: {f.get('name', '')}"
        if extract:
            if kind.startswith("image/"):
                text = subprocess.run(
                    ["tesseract", "stdin", "stdout"], input=raw, capture_output=True, check=True
                ).stdout.decode()
            elif kind == "application/pdf":
                with pdf.PdfDocument(raw) as doc:
                    text = "\n".join(page.get_textpage().get_text_bounded() for page in doc)
            else:
                text = raw.decode()
            content = title + "\n" + text
        else:
            content = [
                {"type": "text", "text": title},
                {
                    "type": "image" if kind.startswith("image/") else "file",
                    "source_type": "base64",
                    "mime_type": kind,
                    "data": f["data"],
                },
            ]
        messages.append({"role": "human", "content": content})
    return messages


def location_hits(case, answers):
    """Score direct support within the reference message, never the derived index."""
    trace = wire(case["trace"])
    offsets = {}
    cursor = 0
    for message in case["trace"]["messages"]:
        row = wire(message)
        start = trace.index(row, cursor)
        cursor = start + len(row)
        offsets[message["position"]] = (start, cursor)
    hits = {}
    for k, gold in case["gold"].items():
        if k != "lookup" and not k.startswith(("role", "arg")):
            continue
        left, right = offsets[case["proof"][k][0]]
        hits[k] = False
        for ref in answers[k]["evidence"]:
            if ref["source"] != "trace":
                continue
            a, b = ref["start"], ref["end"]
            if not (0 <= a < b <= len(trace)) or trace[a:b] != ref["text"]:
                raise ValueError("Invalid trace offsets")
            overlap = trace[max(left, a):min(right, b)]
            if answers[k]["choice"] == gold and re.search(
                r"(?<!\w)" + re.escape(gold) + r"(?!\w)", overlap, re.IGNORECASE
            ):
                hits[k] = True
    return hits


def predict(method, case, endpoint, positions):
    qs = case["questions"]
    data = {"questions": qs}
    if method == "compact":
        url = "https://api.typesafe.ai/v1/systemone"
        key = os.environ["TYPESAFE_API_KEY"]
        data.update(model="jev-latest", state=case["compact"])
    elif method.startswith("raven"):
        url = "https://openrouter.ai/api/v1/decisions"
        key = os.environ["OPENROUTER_API_KEY"]
        data.update(
            model="langchain/raven-1",
            state=raven(case, method == "raven_text", positions),
            provider={"data_collection": "deny", "only": ["langchain"]},
        )
    else:
        url = endpoint
        key = os.environ["CLASSIFIER_AGENT_KEY"]
        data.update(trace=case["trace"], attachments=case["attachments"])
    start = time.monotonic()
    for delay in [0, 2, 5]:
        if delay:
            time.sleep(delay)
        try:
            r = httpx.post(url, json=data, headers={"Authorization": "Bearer " + key}, timeout=420)
            status = r.status_code
        except httpx.TransportError:
            status = 0
        if status not in (0, 429, 502, 503, 504):
            break
    record = {"status": status, "seconds": round(time.monotonic() - start, 2)}
    if status == 200:
        result = r.json()
        if method == "full" and positions:
            record["located"] = location_hits(case, result["answers"])
        record.update(
            model=result["model"],
            usage=result["usage"],
            coverage=result.get("coverage"),
            answers={
                k: {
                    "choice": a.get("choice"),
                    "confidence": a.get("confidence"),
                    "evidence": [
                        {t: v for t, v in e.items() if t in ("source", "start", "end", "part", "kind", "match")}
                        for e in a.get("evidence", [])
                    ],
                }
                for k, a in result["answers"].items()
            },
        )
    return record


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cases", type=Path)
    parser.add_argument("digest")
    parser.add_argument("out", type=Path)
    parser.add_argument("--endpoint", default="https://classifier.dev/v1/traces")
    parser.add_argument("--methods", nargs="+", default=["compact", "raven", "raven_text", "full"])
    parser.add_argument("--positions", action="store_true", help="Retain message positions in Raven's content")
    args = parser.parse_args()
    if args.endpoint != "https://classifier.dev/v1/traces" and not args.endpoint.startswith(
        "http://127.0.0.1:"
    ):
        parser.error("Use the public endpoint or a local server")
    raw = args.cases.read_bytes()
    if hashlib.sha256(raw).hexdigest() != args.digest:
        parser.error("Corpus changed since labels were frozen")
    cases = json.loads(raw)
    if any(set(x["questions"]) != set(x["gold"]) for x in cases):
        parser.error("Missing labels")
    if "compact" in args.methods and any("compact" not in x for x in cases):
        parser.error("These cases have no compact input. Use --methods full raven")
    report = {"sha256": args.digest, "positions": args.positions, "runs": {}}
    with ThreadPoolExecutor(max_workers=4) as pool:

        def evaluate(method):
            for case in cases:
                r = predict(method, case, args.endpoint, args.positions)
                print(method, case["id"], r["status"], r["seconds"], flush=True)
                report["runs"].setdefault(case["id"], {})[method] = r

        list(pool.map(evaluate, args.methods))
    report["rows"] = [
        {
            "case": c["id"],
            "field": k,
            "expected": v,
            "proof": c["proof"][k],
            "predictions": {
                m: r.get("answers", {}).get(k, {}).get("choice")
                for m, r in report["runs"][c["id"]].items()
            },
        }
        for c in cases
        for k, v in c["gold"].items()
    ]
    for method in args.methods:
        print(
            method,
            sum(x["predictions"][method] == x["expected"] for x in report["rows"]),
            "/",
            len(report["rows"]),
        )
    if args.positions and "full" in args.methods:
        hits = [
            report["runs"][row["case"]]["full"].get("located", {}).get(row["field"], False)
            for row in report["rows"]
            if row["field"] == "lookup" or row["field"].startswith(("role", "arg"))
        ]
        print("Correct with a direct source", sum(hits), "/", len(hits))
    args.out.write_text(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
