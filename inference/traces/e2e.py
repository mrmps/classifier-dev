"""Local HTTP E2E. Fake only the billed provider, exercise real media and aggregation."""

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
        media = req.get("media")
        if "PROVIDER_DOWN" in text:
            self.send_error(503)
            return
        result = {}
        for key, q in req["questions"].items():
            marker = WITNESSES.get(key, "MIDDLE_WITNESS")
            pos = text.find(marker)
            choice = "yes" if media or pos >= 0 else "no"
            evidence = []
            if "none" in q["criteria"]:
                choice = "none"
            elif "__no_evidence__" in q["criteria"] and (key in WITNESSES or key == "declined"):
                # A local window cannot establish the final answer. Exercise recovery from the source.
                choice = "__no_evidence__"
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
            json.dumps({"answers": result, "usage": {"input_tokens": 99, "output_tokens": 0}}).encode()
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
            "instructions": "Is there a witness?",
            "criteria": {"yes": None, "no": None},
        }
    }

    def send(trace, attachments=None, status=200, questions=q):
        r = client.post(
            "/v1/traces",
            json={
                "trace": trace,
                "questions": questions,
                "attachments": attachments or [],
            },
        )
        assert r.status_code == status, (r.status_code, r.text[:200])
        return r.json()

    assert client.post("/v1/traces", headers={"authorization": ""}, json={}).status_code == 401
    send([], status=400)
    a = send(" start" * 15000 + " MIDDLE_WITNESS" + " end" * 15000)
    assert a["coverage"]["complete"] and a["answers"]["seen"]["choice"] == "yes"
    assert any("MIDDLE_WITNESS" in e.get("text", "") for e in a["answers"]["seen"]["evidence"])

    native_evidence(send)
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
        [sys.executable, "-m", "uvicorn", "server:app", "--port", str(port), "--no-access-log"], env=env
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
