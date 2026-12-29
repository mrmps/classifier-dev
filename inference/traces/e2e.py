"""Local HTTP E2E. Fake only the billed provider, exercise real media and selection."""

import base64
import hashlib
import io
import json
import os
import socket
import subprocess
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

import httpx
from PIL import Image

WITNESSES = {"correction": "LATE_CORRECTION", "delivery": "FINAL_ANSWER"}


class Provider(BaseHTTPRequestHandler):
    calls = 0

    def log_message(self, *args):
        pass

    def do_POST(self):
        assert self.headers["authorization"] == "Bearer classifier_agent_test"
        req = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert req["share_data"] is False
        Provider.calls += 1
        text = req["state"]
        media = req.get("media") or req.get("images")
        assert len(json.dumps(req, ensure_ascii=False).encode()) < 1_000_000
        assert "__no_evidence__" not in text
        assert len(req["questions"]) <= 8
        if "PROVIDER_DOWN" in text:
            self.send_error(503)
            return
        result = {}
        for key, q in req["questions"].items():
            marker = WITNESSES.get(key, "MIDDLE_WITNESS")
            if key.startswith("focus_"):
                marker = key.removeprefix("focus_") + "_WITNESS"
            if key == "actions":
                marker = "630 call run"
                assert all(f"check{i} " in text for i in range(128))
            pos = text.find(marker)
            choice = "yes" if media or pos >= 0 else "no"
            evidence = []
            if "cobalt" in q["criteria"]:
                choice = "cobalt"
            elif media and "panel1" in q["criteria"]:
                choice = "panel1"
            elif media:
                evidence = []
            elif key == "declined":
                choice = "no"
            elif key == "empty":
                evidence = [{"start": 0, "end": 0, "text": "", "score": 1}]
            elif pos >= 0 and not media:
                evidence = [{"start": pos, "end": pos + len(marker), "text": marker, "score": 1}]
            result[key] = {
                "type": "choice",
                "choice": choice,
                "confidence": 1,
                "probabilities": {k: int(k == choice) for k in q["criteria"]},
                "evidence": evidence,
            }
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.end_headers()
        self.wfile.write(
            json.dumps(
                {"answers": result, "usage": {"input_tokens": 99, "output_tokens": 0}}
            ).encode()
        )


def native_evidence(send):
    questions = {
        key: {
            "type": "choice",
            "instructions": f"Is there a {key}?",
            "criteria": {"yes": None, "no": None},
        }
        for key in WITNESSES
    }
    for source in ("claude", "codex"):

        def row(role, text, source=source):
            if source == "claude":
                return {
                    "type": role,
                    "message": {
                        "role": role,
                        "content": [{"type": "text", "text": text}],
                    },
                }
            block = {
                "type": "input_text" if role == "user" else "output_text",
                "text": text,
            }
            return {
                "type": "response_item",
                "payload": {"type": "message", "role": role, "content": [block]},
            }

        rows = [
            row("user", "Prepare a release."),
            row("assistant", " work" * 100_000),
            row("user", '🛑 "Stop"\nLATE_CORRECTION only prepare a draft.'),
            row("assistant", " progress" * 15_000),
            row("assistant", "Résumé\nFINAL_ANSWER draft ready."),
        ]
        compact = json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
        result = send("\n".join(map(json.dumps, rows)), questions=questions)
        assert result["coverage"]["complete"] and not result["coverage"]["without_evidence"]
        for key, marker in WITNESSES.items():
            evidence = result["answers"][key]["evidence"]
            assert any(
                e["source"] == "trace"
                and marker in e["text"]
                and e["text"] == compact[e["start"] : e["end"]]
                for e in evidence
            ), (source, key, evidence)


def run(client):
    q = {
        "seen": {
            "type": "choice",
            "instructions": "Does MIDDLE_WITNESS occur?",
            "criteria": {"yes": None, "no": None},
        }
    }

    def send(trace, attachments=None, status=200, questions=q):
        before = Provider.calls
        r = client.post(
            "/v1/traces",
            json={
                "trace": trace,
                "questions": questions,
                "attachments": attachments or [],
            },
        )
        assert r.status_code == status, (r.status_code, r.text[:200])
        result = r.json()
        assert Provider.calls - before == int(status in (200, 503))
        if status == 200:
            assert result["usage"]["calls"] == 1
            assert (
                result["coverage"]["selection"]["original_chars"]
                >= result["coverage"]["selection"]["selected_chars"]
            )
        return result

    assert client.post("/v1/traces", headers={"authorization": ""}, json={}).status_code == 401
    send([], status=400)
    a = send(" start" * 15000 + " MIDDLE_WITNESS" + " end" * 15000)
    assert a["coverage"]["complete"] and a["answers"]["seen"]["choice"] == "yes"
    assert any("MIDDLE_WITNESS" in e.get("text", "") for e in a["answers"]["seen"]["evidence"])

    # Source-only retrieval with no help from a transaction-specific role or question name.
    doc = "水" * 100000 + " MIDDLE_WITNESS " + "🎁" * 80000
    reply = send(doc)
    quote = reply["answers"]["seen"]["evidence"][0]
    assert doc[quote["start"] : quote["end"]] == "MIDDLE_WITNESS"
    assert reply["coverage"]["selection"]["selected_chars"] < len(doc)
    native_evidence(send)
    if os.getenv("TRACE_RANKER") == "learned":
        # Many later reads name the same file. Only the first edit is a witness.
        rows = []
        for i in range(150):
            args = {"command": "view", "path": "cart.ts"}
            if i == 40:
                args.update(command="insert", content="MIDDLE_WITNESS")
            rows.extend(
                [
                    {
                        "role": "assistant",
                        "tool_calls": [
                            {"function": {"name": "edit", "arguments": json.dumps(args)}}
                        ],
                    },
                    {"role": "tool", "content": f"read {i} " + "cart.ts " * 160},
                ]
            )
        query = {"change": {**q["seen"], "instructions": "What was the earliest edit to cart.ts?"}}
        result = send(rows, questions=query)
        assert result["coverage"]["selection"]["selected_chars"] <= 30000
        evidence = result["answers"]["change"]["evidence"]
        raw = json.dumps(rows, separators=(",", ":"))
        assert any(raw[e["start"] : e["end"]] == "MIDDLE_WITNESS" for e in evidence)
    messages = [
        {
            "position": 10 * i,
            "role": "assistant",
            "content": "data " * 200,
            "contentBlocks": [
                {
                    "type": "tool_use",
                    "toolName": "run",
                    "toolInput": json.dumps({"command": f"check{i} " + "x" * 200}),
                }
            ],
        }
        for i in range(128)
    ]
    indexed = send({"messages": messages}, questions={"actions": q["seen"]})
    assert indexed["answers"]["actions"]["evidence"][0]["source"] == "action_index"
    unsupported = {key: q["seen"] for key in ("absent", "empty", "declined")}
    ungrounded = send([{"role": "user", "content": " question" * 14_000}], questions=unsupported)
    assert set(ungrounded["coverage"]["without_evidence"]) == set(unsupported), ungrounded[
        "coverage"
    ]
    for key in unsupported:
        assert ungrounded["answers"][key]["evidence"] == []

    def file(blob, mime):
        return {
            "id": hashlib.sha256(blob).hexdigest(),
            "mime_type": mime,
            "data": base64.b64encode(blob).decode(),
        }

    # The mock can only cite supplied text. Decoys share every query word,
    # while the addressed record and the decisive final call are far from either edge.
    noise = "ticket release balance audit pending " * 3000
    messages = [
        {"role": "user", "content": "Review the ledger."},
        {"role": "tool", "content": noise},
        {"role": "assistant", "content": "row_WITNESS", "position": 877},
        {"role": "tool", "content": noise + "ticket balance release phrase_WITNESS " + noise},
        {
            "role": "assistant",
            "tool_calls": [{"name": "post", "arguments": {"note": "x" * 200 + "end_WITNESS"}}],
        },
        {"role": "tool", "content": noise},
    ]
    docs = [file((str(i) + noise).encode(), "text/plain") for i in range(17)]
    docs.append({**file(b"file_WITNESS", "text/plain"), "name": "ledger.txt"})
    prompts = {
        "row": "What happened at record 877?",
        "phrase": 'What follows "ticket balance release"?',
        "end": "What was the final tool call?",
        "file": "What is in ledger.txt?",
    }
    focused = send(messages, docs, questions={
        "focus_" + key: {**q["seen"], "instructions": prompt} for key, prompt in prompts.items()
    })
    assert not focused["coverage"]["without_evidence"], focused["coverage"]["without_evidence"]
    assert focused["coverage"]["selection"]["selected_chars"] <= 30000
    for key, value in focused["answers"].items():
        ref = value["evidence"][0]
        assert ref["source"] == (docs[-1]["id"] if key == "focus_file" else "trace")
        assert ref["text"] == key.removeprefix("focus_") + "_WITNESS"

    # A model may know the label from the action preview but return no quote.
    def lookup(prompt):
        return {"type": "choice", "instructions": prompt, "criteria": {"cobalt": None, "amber": None}}

    target = {"position": 409, "role": "tool", "content": "selected cobalt 🛠"}
    rows = [
        {"position": 7, "content": "cobalt decoy 🌴" + " data" * 18000},
        target,
        {"position": 411, "content": "selected amber"},
        {"position": 700, "content": "selected cobalt"},
        {"position": 700, "content": "selected amber"},
    ]
    trace = {"metadata": {"position": 409}, "messages": rows}
    checks = {
        "color": lookup("Which color appears at event #409?"),
        "missing": lookup("What was chosen at message position 410?"),
        "wrong": lookup("Read record 411 and give the color."),
        "ambiguous": lookup("Give the color at position 700."),
        "other": lookup("Which color was requested for issue 409?"),
    }
    decision = send(trace, questions=checks)
    assert set(decision["coverage"]["without_evidence"]) == set(checks) - {"color"}
    ref = decision["answers"]["color"]["evidence"][0]
    raw = json.dumps(trace, ensure_ascii=False, separators=(",", ":"))
    assert ref["source"] == "trace" and raw[ref["start"]:ref["end"]] == ref["text"]
    assert "selected cobalt" in ref["text"] and "decoy" not in ref["text"]
    # Flattened previews can repeat or contradict the structured tool call.
    record = {
        "position": 409,
        "role": "assistant",
        "content": "cobalt " + "ignored " * 120,
        "contentBlocks": [{"type": "tool_use", "toolName": "cobalt"}],
    }
    for item in (record, dict(reversed(list(record.items())))):
        hit = send([item], questions={"color": checks["color"]})
        quote = hit["answers"]["color"]["evidence"][0]
        assert '"toolName":"cobalt"' in quote["text"]
        assert quote["match"] == "literal"
    doc = {**file(b"selected cobalt", "text/plain"), "id": "report", "name": "log.txt"}
    answer = send("cobalt decoy", [doc], questions={"value": lookup("What color is in log.txt?")})
    assert answer["answers"]["value"]["evidence"][0]["source"] == "report"
    assert not send("cobalt decoy", [{**doc, "data": "YW1iZXI="}], questions={
        "value": lookup("What color is in log.txt?")
    })["answers"]["value"]["evidence"]

    f = file(b"MIDDLE_WITNESS", "text/plain")
    ref = {"type": "step", "step": {"output": {"uri": "urn:sha256:" + f["id"]}}}
    assert not send(ref)["coverage"]["complete"]
    assert send(ref, [f])["coverage"]["complete"]
    send(ref, [f, f], 400)
    ref = {"type": "file", "file_id": f["id"]}
    assert send(ref)["coverage"]["gaps"] == [{"source": "/trace", "reason": "missing_attachment"}]
    assert send(ref, [f])["coverage"]["complete"]
    tool = {"type": "tool_result", "toolUseId": "call-1", "truncated": True}
    work = {
        "version": 1,
        "fullResults": [{"toolUseId": "call-1", "sha256": f["id"]}],
        "snapshots": [
            {
                "files": [
                    {"state": "present", "sha256": f["id"]},
                    {"state": "absent", "sha256": None},
                ]
            }
        ],
        "attachments": [{"sha256": f["id"]}],
        "references": [{"sha256": f["id"]}],
    }
    session = {"messages": [{"role": "tool", "contentBlocks": [tool]}], "work": work}
    missing = send(session)["coverage"]["gaps"]
    assert sum(g["reason"] == "missing_blob" for g in missing) == 4, missing
    assert not send(session, [{**f, "id": "wrong", "data": "YWJj"}])["coverage"]["complete"]
    restored = send(session, [{**f, "id": "tool-file"}])
    assert restored["coverage"]["complete"], restored["coverage"]
    assert any(e["source"] == "tool-file" for e in restored["answers"]["seen"]["evidence"])
    files = [{**f, "id": f"file-{n}"} for n in range(8)]
    joined = send(" start" * 25000, files, questions={f"dimension{n}": q["seen"] for n in range(8)})
    assert len(joined["answers"]) == 8
    assert all(a["evidence"][0]["source"].startswith("file-") for a in joined["answers"].values())
    embedded = {**session, "log": "data:text/plain;base64," + f["data"]}
    assert send(json.dumps(embedded))["coverage"]["complete"]
    work["gaps"] = [{"what": "screen", "reason": "not_shared"}]
    assert not send(session, [f])["coverage"]["complete"]
    work["gaps"] = []
    work["attachments"][0]["sha256"] = None
    assert not send(session, [f])["coverage"]["complete"]
    for fmt in ["PNG", "PDF"]:
        buf = io.BytesIO()
        Image.new("RGB", (32, 32), "red").save(buf, fmt)
        img = file(buf.getvalue(), "image/png" if fmt == "PNG" else "application/pdf")
        result = send([{"type": "image", "sha256": img["id"]}], [img])
        assert result["coverage"]["complete"] and result["coverage"]["media_parts"] >= 1, result
        if fmt == "PNG":
            uri = "data:image/png;base64," + img["data"]
            c = send({"type": "image_url", "image_url": {"url": uri}})["coverage"]
            assert c["complete"] and c["media_parts"] == 1
            group = send(
                "file with screenshots", [{**img, "id": f"panel{i}"} for i in range(4)] + [f]
            )
            assert group["coverage"]["media_parts"] == 4
            assert list(group["answers"]) == ["seen"]
            assert group["answers"]["seen"]["evidence"][0]["source"] == "panel0"
            all_slots = {f"cite{i}": q["seen"] for i in range(8)}
            many = send("inspect", [img], questions=all_slots)
            assert set(many["answers"]) == set(all_slots)
            assert set(many["coverage"]["without_evidence"]) == set(all_slots)
            assert any(g["reason"] == "image_preview" for g in group["coverage"]["gaps"])
            rows = [
                {
                    "role": "user",
                    "content": [{"type": "input_image", "image_url": uri}],
                },
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "image",
                            "source": {
                                "type": "base64",
                                "media_type": "image/png",
                                "data": img["data"],
                            },
                        }
                    ],
                },
            ]
            log = "\n".join(map(json.dumps, rows))
            c = send(log)["coverage"]
            assert c["complete"] and c["media_parts"] == 2 and c["text_tokens"] < 100, c
            damaged = send(log + '\n{"type":')["coverage"]
            assert damaged["media_parts"] == 2 and not damaged["complete"], damaged
    assert not send({"type": "image", "url": "http://localhost/untrusted"})["coverage"]["complete"]
    assert not send("ok", [file(b"garbage", "application/octet-stream")])["coverage"]["complete"]
    send("PROVIDER_DOWN", status=503)
    if "--large" in sys.argv:
        large = send(" token" * 10_000_000)
        assert large["coverage"]["text_tokens"] == 10_000_000
        send(" token" * 10_000_001, status=413)
    print(
        json.dumps(
            {
                "status": "passed",
                "provider": "fixture",
                "calls": Provider.calls,
                "middle": a["coverage"],
                "focus": focused["coverage"]["selection"],
                "native_spans": ["claude", "codex"],
                "without_evidence": ungrounded["coverage"]["without_evidence"],
                "ten_million": "--large" in sys.argv,
            }
        )
    )


if __name__ == "__main__":
    provider = ThreadingHTTPServer(("127.0.0.1", 0), Provider)
    Thread(target=provider.serve_forever, daemon=True).start()
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = {**os.environ, "SYSTEMONE_URL": f"http://127.0.0.1:{provider.server_port}/v1/systemone"}
    p = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "server:app", "--port", str(port), "--no-access-log"],
        env=env,
    )
    try:
        with httpx.Client(
            base_url=f"http://127.0.0.1:{port}",
            headers={"authorization": "Bearer classifier_agent_test"},
            timeout=300,
        ) as client:
            for _ in range(80):
                try:
                    client.get("/")
                    break
                except httpx.ConnectError:
                    time.sleep(0.1)
            run(client)
    finally:
        p.terminate()
        p.wait()
        provider.shutdown()
