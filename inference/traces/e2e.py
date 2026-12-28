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
        found = bool(media) or "MIDDLE_WITNESS" in text
        if "PROVIDER_DOWN" in text:
            self.send_error(503)
            return
        pos = max(0, text.find("MIDDLE_WITNESS"))
        evidence = (
            []
            if not found or media
            else [{"start": pos, "end": pos + 14, "text": text[pos : pos + 14], "score": 1}]
        )
        result = {}
        for key, q in req["questions"].items():
            choice = "yes" if found else "no"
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


def run(client):
    q = {
        "seen": {
            "type": "choice",
            "instructions": "Is there a witness?",
            "criteria": {"yes": None, "no": None},
        }
    }

    def send(trace, attachments=None, status=200):
        r = client.post(
            "/v1/traces", json={"trace": trace, "questions": q, "attachments": attachments or []}
        )
        assert r.status_code == status, (r.status_code, r.text[:200])
        return r.json()

    assert client.post("/v1/traces", headers={"authorization": ""}, json={}).status_code == 401
    send([], status=400)
    a = send(" start" * 15000 + " MIDDLE_WITNESS" + " end" * 15000)
    assert a["coverage"]["complete"] and a["answers"]["seen"]["choice"] == "yes"
    assert any("MIDDLE_WITNESS" in e.get("text", "") for e in a["answers"]["seen"]["evidence"])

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
