"""Private container behind the authenticated Classifier Worker. Stateless per request."""

import asyncio
import base64
import binascii
import hashlib
import json
import os
import re
import ssl
from threading import Event

import httpx
import tiktoken
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse

import media
from events import wire
from grounding import citations, literal_quote, references, select

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, redirect_slashes=False)
endpoint = os.getenv("SYSTEMONE_URL", "https://classifier.dev/v1/systemone")
encoding = tiktoken.get_encoding("cl100k_base")
slots = asyncio.Semaphore(2)
MAX_BYTES = 100_000_000
MAX_TOKENS = 10_000_000
MAX_PARTS = 256
URN = re.compile(r"urn:sha256:([0-9a-f]{64})")
INLINE = re.compile(r"data:([\w.+-]+/[\w.+-]+);base64,([a-zA-Z0-9+/=]+)")


def fail(code, message):
    raise HTTPException(code, message)


def validate(body):
    if not isinstance(body, dict) or body.keys() - {"trace", "attachments", "questions"}:
        fail(400, "Send trace, questions and optional attachments.")
    trace, qs = body.get("trace"), body.get("questions")
    if (
        not isinstance(trace, (dict, list, str))
        or not trace
        or isinstance(trace, str)
        and not trace.strip()
    ):
        fail(400, "Supply a nonempty trace.")
    if not isinstance(qs, dict) or not 1 <= len(qs) <= 8:
        fail(400, "Supply 1 to 8 named choice questions.")
    for key, q in qs.items():
        if (
            not re.fullmatch(r"[\w-]{1,64}", key, re.ASCII)
            or not isinstance(q, dict)
            or q.get("type") != "choice"
        ):
            fail(400, "Use named choice questions.")
        c = q.get("criteria")
        if (
            set(q) != {"instructions", "type", "criteria"}
            or not isinstance(q["instructions"], str)
            or not q["instructions"].strip()
            or not isinstance(c, dict)
            or not 2 <= len(c) <= 31
            or any(
                not k.strip() or (v is not None and not isinstance(v, str)) for k, v in c.items()
            )
            or len(wire(q)) > 3800
        ):
            fail(
                400,
                "Each choice question needs instructions, 2-31 labels and at most 3800 characters.",
            )
    files = body.get("attachments", [])
    if not isinstance(files, list) or len(files) > MAX_PARTS:
        fail(400, "Provide up to 256 attachments.")
    return trace, qs, files


def sources(trace, files):
    assets, hashes, gaps = {}, {}, []

    def add(f):
        if not isinstance(f, dict) or set(f) - {"id", "name", "data", "mime_type"}:
            fail(400, "Invalid attachment.")
        key, mime, name, data = f.get("id"), f.get("mime_type"), f.get("name", ""), f.get("data")
        if (
            not isinstance(key, str)
            or not key.strip()
            or key in ("trace", "action_index")
            or len(key) > 256
            or key in assets
            or not isinstance(mime, str)
            or not re.fullmatch(r"[\w.+-]+/[\w.+-]+", mime)
            or not isinstance(name, str)
            or len(name) > 512
            or not isinstance(data, str)
        ):
            fail(400, "Use unique attachment ids, mime_type and base64 data.")
        try:
            raw = base64.b64decode(data, validate=True)
        except (ValueError, binascii.Error):
            fail(400, "Invalid attachment base64.")
        digest = hashlib.sha256(raw).hexdigest()
        assets[key] = (mime.lower(), raw, name)
        hashes[digest] = key
        if len(assets) > MAX_PARTS:
            fail(413, "Too many attachments.")

    for f in files:
        add(f)
    refs = set()

    def resolved(x):
        ref = x.get("attachment_id") or x.get("sha256") or x.get("file_id")
        if isinstance(ref, str):
            return (
                ref in assets
                or ref in hashes
                or bool((digest := URN.fullmatch(ref)) and digest[1] in hashes)
            )
        for value in (x.get("uri"), x.get("url")):
            if isinstance(value, str) and (digest := URN.fullmatch(value)):
                return digest[1] in hashes
        return any(resolved(v) for v in x.values() if isinstance(v, dict))

    # An inline file may occur after its reference. Resolve only once all bytes are known.
    work_records, truncated, attachments = [], [], []

    def work_sources(work, path, restored):
        # Only supplied bytes establish a match. An attachment ID can be arbitrary.
        def records(obj, key):
            rows = obj.get(key)
            return enumerate(rows) if isinstance(rows, list) else ()

        def available(item, source):
            digest = item.get("sha256")
            if isinstance(digest, str) and digest in hashes:
                return True
            gaps.append({"source": source, "reason": "missing_blob"})
            return False

        for key in ("fullResults", "attachments", "references"):
            for i, item in records(work, key):
                if not isinstance(item, dict) or not available(item, f"{path}/{key}/{i}"):
                    continue
                if key == "fullResults" and isinstance(item.get("toolUseId"), str):
                    restored.add(item["toolUseId"])
        for i, snapshot in records(work, "snapshots"):
            if isinstance(snapshot, dict):
                for j, item in records(snapshot, "files"):
                    if isinstance(item, dict) and item.get("state") == "present":
                        available(item, f"{path}/snapshots/{i}/files/{j}")
        for i, gap in records(work, "gaps"):
            if isinstance(gap, dict):
                gaps.append({"source": f"{path}/gaps/{i}", "reason": "source_gap"})

    def walk(x, path, restored=()):
        if isinstance(x, str):
            m = INLINE.fullmatch(x)
            if m:
                add({"id": path, "mime_type": m[1], "data": m[2]})
                return {"attachment_id": path}
            if "urn:sha256:" in x:
                refs.update(URN.findall(x))
            return x
        if isinstance(x, list):
            return [walk(t, f"{path}/{i}", restored) for i, t in enumerate(x)]
        if not isinstance(x, dict):
            return x
        work = x.get("work")
        if isinstance(work, dict) and work.get("version") == 1:
            restored = set()
            work_records.append((work, path + "/work", restored))
        mime = next(
            (x[k] for k in ("mime_type", "mimeType", "media_type", "mediaType") if x.get(k)), None
        )
        if mime:
            for k in ("data", "blob"):
                if isinstance(x.get(k), str):
                    add({"id": path, "mime_type": mime, "data": x.pop(k)})
                    x["attachment_id"] = path
        out = {
            k: walk(v, path + "/" + k.replace("~", "~0").replace("/", "~1"), restored)
            for k, v in x.items()
        }
        if x.get("truncated") is True or x.get("is_truncated") is True:
            call = x.get("toolUseId") if x.get("type") == "tool_result" else None
            truncated.append((path, x.get("attachment_id"), call, restored))
        attachment = "attachment_id" in out or x.get("type") in (
            "image",
            "image_url",
            "input_image",
            "video",
            "audio",
            "file",
            "file_ref",
            "document",
            "input_file",
        )
        if attachment:
            attachments.append((path, out))
        return out

    if isinstance(trace, str) and trace.lstrip().startswith(("{", "[")):
        try:
            parsed = json.loads(trace)
        except json.JSONDecodeError:
            # A broken last line must not hide screenshots in the preceding records.
            rows, damaged = [], []
            for line in trace.split("\n"):
                if not line.strip():
                    continue
                try:
                    row = json.loads(line)
                except json.JSONDecodeError:
                    row = line
                if not isinstance(row, dict):
                    damaged.append(len(rows))
                    row = line
                rows.append(row)
            if len(rows) > len(damaged):
                trace = rows
                gaps.extend(
                    {"source": f"/trace/{i}", "reason": "malformed_record"} for i in damaged
                )
        else:
            if isinstance(parsed, (dict, list)):
                trace = parsed
    clean = walk(trace, "/trace")
    for work, path, restored in work_records:
        work_sources(work, path, restored)
    for path, key, call, restored in truncated:
        if isinstance(key, str) and key in assets:
            continue
        if not isinstance(call, str) or call not in restored:
            gaps.append({"source": path, "reason": "truncated"})
    for path, item in attachments:
        if not resolved(item):
            gaps.append({"source": path, "reason": "missing_attachment"})
    for digest in sorted(refs - hashes.keys()):
        gaps.append({"source": "urn:sha256:" + digest, "reason": "missing_blob"})
    return clean, assets, gaps


def timeline(trace):
    """An extra chronological view, never a replacement for the source windows."""
    if isinstance(trace, dict) and isinstance(trace.get("parts"), list):
        messages = [
            m
            for p in trace["parts"]
            if isinstance(p, dict) and isinstance(p.get("messages"), list)
            for m in p["messages"]
        ]
    else:
        messages = trace.get("messages") if isinstance(trace, dict) else trace
    if not isinstance(messages, list):
        return ""
    lines, previews = [], {}
    last = None
    for n, m in enumerate(messages):
        if not isinstance(m, dict):
            continue
        step = m.get("step") if isinstance(m.get("step"), dict) else m
        if type(m.get("position")) is int:
            n = m["position"]
        role = step.get("role", step.get("source"))
        content = step.get("content")
        if isinstance(role, str):
            last = (n, role[:64])
        if role == "user":
            lines.append(f"{n} user")
        if isinstance(step.get("contentBlocks"), list):
            for block in step["contentBlocks"]:
                if isinstance(block, dict) and block.get("type") == "tool_result":
                    result = {
                        k: block[k] for k in ("isError", "exitCode") if block.get(k) is not None
                    }
                    if result:
                        lines.append(f"{n} result {wire(result)}")
        if role == "tool" and isinstance(content, str):
            status = re.findall(
                r"(?:exit(?:ed with)? code|exit_code|status code)[:= ]+(-?[0-9]+)",
                content,
                re.IGNORECASE,
            )
            if status:
                lines.append(f"{n} reported exit {status[-1]}")
        calls = []
        for field in ("actions", "tool_calls", "contentBlocks", "content"):
            blocks = step.get(field)
            if isinstance(blocks, list):
                calls.extend(
                    x
                    for x in blocks
                    if isinstance(x, dict)
                    and (
                        field in ("actions", "tool_calls")
                        or x.get("type") in ("tool_use", "tool_call", "function_call")
                    )
                )
        if not calls and role == "assistant" and isinstance(content, str):
            for hit in re.finditer(r"(?m)^\[tool_use ([^:\]\n]+): ", content):
                try:
                    args, _ = json.JSONDecoder().raw_decode(content, hit.end())
                except ValueError:
                    continue
                calls.append({"name": hit[1], "arguments": args})
        for call in calls:
            fn = call.get("function") if isinstance(call.get("function"), dict) else call
            name = fn.get("name", fn.get("toolName"))
            args = fn.get("arguments", fn.get("input", fn.get("args", fn.get("toolInput"))))
            if isinstance(args, str) and args.lstrip().startswith("{"):
                try:
                    args = json.loads(args)
                except (ValueError, RecursionError):
                    pass
            if isinstance(args, dict):
                fields = {
                    k: args[k]
                    for k in ("command", "cmd", "path", "file_path", "url", "operation")
                    if k in args
                }
                args = fields or args
            if args is not None:
                previews[len(lines)] = wire(args)[:120]
            lines.append(f"{n} call {str(name)[:96]}")
    if not lines:
        return ""
    if last:
        lines.append(f"Last message {last[0]} role {last[1]}")
    # Share space across calls. Dropping all arguments loses the difference
    # between e.g. a file read and a file deletion through the same shell.
    width = (9800 - sum(len(line) + 2 for line in lines)) // max(1, len(previews))
    if width > 0:
        for i, preview in previews.items():
            lines[i] += " " + preview[:width]
    return "Action index (message position, previews only):\n" + "\n".join(lines)


def prepare(body, cancelled=None):
    trace, questions, attachments = validate(body)
    clean, assets, gaps = sources(trace, attachments)
    text = clean if isinstance(clean, str) else wire(clean)
    sources_text, visuals = [], []
    tokens = 0

    def include(source, part, text):
        nonlocal tokens
        tokens += len(encoding.encode_ordinary(text))
        if tokens > MAX_TOKENS:
            fail(413, "Trace exceeds 10 million text tokens.")
        if text.strip():
            sources_text.append((source, part, text))

    include("trace", "text", text)
    media_bytes = 0
    for key, (mime, raw, name) in assets.items():
        if cancelled is not None and cancelled.is_set():
            fail(499, "Preparation cancelled.")
        for item in media.decode(mime, raw, name):
            part = item["part"]
            if "gap" in item:
                gaps.append({"source": key, "part": part, "reason": item["gap"]})
            if item.get("text"):
                include(key, part, item["text"])
            if item.get("media"):
                media_bytes += len(item["media"])
                if media_bytes > MAX_BYTES or len(visuals) >= MAX_PARTS:
                    fail(413, "Decoded media exceeds the request budget.")
                visuals.append((key, part, item["media"]))
    if not sources_text and not visuals:
        fail(422, "No readable content.")
    packed, groups = media.pack_visuals(visuals, gaps)
    panels = {
        f"panel{i + 1}": pair for i, pair in enumerate(pair for group in groups for pair in group)
    }
    index = timeline(clean) if tokens > 7200 else ""
    if len(index) > 10000:
        index = index[:5000] + "\n…\n" + index[-5000:]
    names = {k: v[2] for k, v in assets.items()}
    state, spans, selection = select(clean, sources_text, questions, index, names, panels)
    coverage = {
        "complete": not gaps,
        "gaps": gaps,
        "attachments": len(assets),
        "text_windows": len(spans) - bool(index),
        "media_parts": len(visuals),
        "text_tokens": tokens,
        "selection": selection,
    }
    refs = references(clean, sources_text, questions, names)
    return questions, state, spans, coverage, packed, panels, refs


async def classify(client, prepared):
    questions, state, spans, coverage, packed, panels, refs = prepared
    # Long returns quotes itself. Decision accepts eight questions and has no
    # built-in citations, so use spare slots to ask which panel supplied the answer.
    ask = dict(questions)
    support = {}
    if panels:
        free = (f"cite{i}" for i in range(8) if f"cite{i}" not in questions)
        for key, question in questions.items():
            if len(ask) == 8:
                break
            slot = next(free)
            support[key] = slot
            ask[slot] = {
                "type": "choice",
                "instructions": "Which panel directly supports this question? Choose none for text-only or insufficient evidence. "
                + question["instructions"][:800],
                "criteria": {**dict.fromkeys(panels), "none": None},
            }
    payload = {
        "state": state,
        "questions": ask,
        "share_data": False,
        "model": "gemini-decision-2" if packed else "classifier-long",
        **packed,
    }
    try:
        res = await client.post(endpoint, json=payload)
    except (httpx.TransportError, ssl.SSLError):
        fail(502, "Could not reach decision service.")
    if res.status_code != 200:
        fail(
            res.status_code if 400 <= res.status_code < 600 else 502,
            "Decision service rejected the trace.",
        )
    try:
        result = res.json()
        if set(result["answers"]) != set(ask):
            raise ValueError()
        answers = {k: result["answers"][k] for k in questions}
        for k, answer in answers.items():
            if answer["choice"] not in questions[k]["criteria"]:
                raise ValueError()
            if packed:
                pick = result["answers"].get(support.get(k), {}).get("choice")
                ref = panels.get(pick)
                answer["evidence"] = (
                    [{"source": ref[0], "part": ref[1], "kind": "media"}] if ref else []
                )
            else:
                answer["evidence"] = citations(answer["evidence"], state, spans)
            if k in refs:
                quote = literal_quote(refs[k], answer["choice"])
                if quote:
                    answer["evidence"] = [quote, *answer["evidence"][:2]]
        usage = {k: result["usage"][k] for k in ("input_tokens", "output_tokens")}
    except (ValueError, TypeError, KeyError):
        fail(502, "Invalid trace decision or evidence.")
    coverage["without_evidence"] = [k for k, v in answers.items() if not v["evidence"]]
    return {
        "model": "classifier-trace",
        "answers": answers,
        "coverage": coverage,
        "usage": {**usage, "calls": 1},
    }


@app.post("/v1/traces")
async def run(request: Request):
    auth = request.headers.get("authorization", "")
    if not re.fullmatch(r"Bearer classifier_agent_[a-zA-Z0-9_-]+", auth):
        fail(401, "Use a workspace key.")
    if slots.locked():
        fail(429, "Trace service busy.")
    await slots.acquire()
    preparation = None
    try:
        buf = bytearray()
        async for chunk in request.stream():
            if len(buf) + len(chunk) > MAX_BYTES:
                fail(413, "Trace exceeds 100 MB.")
            buf.extend(chunk)

        async def connected(task):
            while not task.done():
                await asyncio.wait({task}, timeout=1)
                if await request.is_disconnected():
                    fail(499, "Client disconnected.")
            return task.result()

        cancelled = Event()
        preparation = asyncio.get_running_loop().run_in_executor(
            None, lambda: prepare(json.loads(buf), cancelled)
        )
        try:
            async with asyncio.timeout(120):
                prepared = await connected(preparation)
        except TimeoutError:
            fail(408, "Trace preparation timed out.")
        except (ValueError, RecursionError, UnicodeError, OverflowError):
            fail(400, "Malformed trace or attachment.")
        buf.clear()
        async with httpx.AsyncClient(
            headers={"authorization": auth}, timeout=60, trust_env=False
        ) as client:
            task = asyncio.create_task(classify(client, prepared))
            try:
                result = await connected(task)
                return JSONResponse(result, headers={"Cache-Control": "private, no-store"})
            finally:
                task.cancel()
    finally:
        if preparation is None or preparation.done():
            slots.release()
        else:
            # A disconnect or timeout cannot stop a running parser thread.
            cancelled.set()

            def release(done):
                slots.release()
                if not done.cancelled():
                    done.exception()

            preparation.add_done_callback(release)
