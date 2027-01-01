"""Serve the Worker backend with python -m uvicorn server:app from this directory.

Set TYPESAFE_API_KEY and a private CLASSIFIER_LONG_KEY. Configure the Worker with
the same service key and CLASSIFIER_LONG_URL pointing to HTTPS /v1/systemone.
Each process loads one embedding table and serves LONG_CONCURRENCY requests.
"""
import hmac, json, os, re, time
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, HTTPException
from starlette.concurrency import run_in_threadpool
from starlette.responses import JSONResponse
import requests, tiktoken
from selector import conversation, select, weights, rubric
from threading import BoundedSemaphore

MAX_BYTES = 16 * 1024 * 1024
MODEL = "classifier-long"
slots = BoundedSemaphore(int(os.environ.get("LONG_CONCURRENCY", "2")))


@asynccontextmanager
async def lifespan(app):
    if not os.environ.get("CLASSIFIER_LONG_KEY") or not os.environ.get(
        "TYPESAFE_API_KEY"
    ):
        raise RuntimeError("Missing service credentials")
    weights()
    tiktoken.get_encoding("cl100k_base")
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, openapi_url=None, redoc_url=None)


def fail(status, code):
    raise HTTPException(status, code)


@app.exception_handler(HTTPException)
async def error(request, exc):
    return JSONResponse(
        {"error": {"code": exc.detail, "message": exc.detail}},
        status_code=exc.status_code,
    )


def valid(q):
    if (
        not isinstance(q, dict)
        or not isinstance(q.get("instructions"), str)
        or not q["instructions"].strip()
    ):
        return False
    t = q.get("type")
    c = q.get("criteria")
    if set(q) - {"type", "instructions", "criteria"}:
        return False
    if t == "noul":
        return c is None
    if t == "score":
        return (
            isinstance(c, list)
            and 2 <= len(c) <= 10
            and all(isinstance(s, str) and s.strip() for s in c)
        )
    return (
        t == "choice"
        and isinstance(c, dict)
        and 2 <= len(c) <= 32
        and all(k.strip() and (v is None or isinstance(v, str)) for k, v in c.items())
    )


def validate(body):
    if (
        not isinstance(body, dict)
        or body.get("model") != MODEL
        or set(body) - {"model", "state", "questions"}
    ):
        fail(400, "invalid_request")
    qs = body.get("questions")
    s = body.get("state")
    if not isinstance(qs, dict) or not 1 <= len(qs) <= 10:
        fail(400, "invalid_questions")
    for key, q in qs.items():
        if not key.strip() or len(key) > 128 or not valid(q) or len(rubric(q)) > 4096:
            fail(400, "invalid_question")
    if not isinstance(s, (str, dict, list)) or not s:
        fail(400, "invalid_state")
    return s, qs


def answer(text, qs, serialized):
    deadline = time.monotonic() + 22
    selected = conversation(text, qs)
    if selected is None:
        packed, options = select(serialized, qs)
    else:
        packed, options = selected
    ask = {}
    for i, (q, opt) in enumerate(zip(qs.values(), options)):
        instructions = q["instructions"]
        if selected and re.search(r"\b(patch|code changes|implementation|bug fix)\b", instructions, re.I):
            instructions += (
                " Review the submitted diff carefully for incomplete fixes, regressions,"
                " edge cases and missing changes. Require concrete evidence that the"
                " implementation satisfies the request."
            )
        ask[f"q{i}"] = {**q, "instructions": instructions}
        evidence_prompt = (
            "Which zero-based message index best supports the decision? "
            if selected else
            "Which passage best supports a decision on the following question? Select none if unsupported. "
        )
        ask[f"e{i}"] = dict(
            type="choice",
            instructions=evidence_prompt + q["instructions"],
            criteria={**{k: None for k in opt}, "none": "No support"},
        )
    payload = dict(model="jev-1.16.0", state=packed, questions=ask)
    # Include the evidence prompts and reserve space for provider framing.
    wire = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    if len(tiktoken.get_encoding("cl100k_base").encode_ordinary(wire)) > 48000:
        fail(400, "question_batch_too_large")
    remaining = deadline - time.monotonic()
    if remaining < 5:
        fail(503, "busy")
    res = requests.post(
        "https://api.typesafe.ai/v1/systemone",
        headers={"Authorization": "Bearer " + os.environ["TYPESAFE_API_KEY"]},
        json=payload,
        allow_redirects=False,
        timeout=(3, remaining - 3),
    )
    if res.status_code != 200:
        fail(429 if res.status_code == 429 else 502, "decision_unavailable")
    obj = res.json()
    if obj["model"] != "jev-1.16.0":
        fail(502, "invalid_upstream")
    answers = {}
    for i, ((key, q), opt) in enumerate(zip(qs.items(), options)):
        a = obj["answers"][f"q{i}"]
        ev = obj["answers"][f"e{i}"]
        if a["type"] != q["type"] or ev["type"] != "choice":
            fail(502, "invalid_upstream")
        if q["type"] == "choice" and a["choice"] not in q["criteria"]:
            fail(502, "invalid_upstream")
        if q["type"] == "noul" and not 0 <= a["noul"] <= 1:
            fail(502, "invalid_upstream")
        if q["type"] == "score" and not 0 <= a["score"] <= len(q["criteria"]) - 1:
            fail(502, "invalid_upstream")
        probs = ev["probabilities"]
        if ev["choice"] not in probs or set(probs) != set(opt) | {"none"} or not all(
            0 <= v <= 1 for v in probs.values()
        ):
            fail(502, "invalid_evidence")
        evidence = []
        if ev["choice"] != "none":
            for k in sorted(opt, key=lambda k: -probs[k])[:3]:
                start, frag = opt[k]
                evidence.append(
                    dict(start=start, end=start + len(frag), text=frag, score=probs[k])
                )
        answers[key] = {**a, "evidence": evidence}
    usage = {k: obj["usage"][k] for k in ["input_tokens", "output_tokens"]}
    if not 0 < usage["input_tokens"] <= 65536 or usage["output_tokens"] < 0:
        fail(502, "invalid_usage")
    return dict(model=MODEL, answers=answers, usage=usage)


@app.post("/v1/systemone")
async def run(request: Request):
    if not hmac.compare_digest(
        request.headers.get("authorization", "").encode(),
        b"Bearer " + os.environ["CLASSIFIER_LONG_KEY"].encode(),
    ):
        fail(401, "unauthorized")
    if not slots.acquire(False):
        fail(503, "busy")
    try:
        raw = bytearray()
        async for chunk in request.stream():
            if len(raw) + len(chunk) > MAX_BYTES:
                fail(413, "request_too_large")
            raw.extend(chunk)
        try:
            text, qs = validate(json.loads(raw))
            serialized = text if isinstance(text, str) else json.dumps(
                text, separators=(",", ":"), ensure_ascii=False, allow_nan=False
            )
            serialized.encode("utf8")
        except (ValueError, RecursionError):
            fail(400, "invalid_request")
        try:
            return await run_in_threadpool(answer, text, qs, serialized)
        except (requests.RequestException, KeyError, ValueError, TypeError, IndexError):
            fail(502, "decision_unavailable")
    finally:
        slots.release()
