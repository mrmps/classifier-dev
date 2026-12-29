"""Official Python client for classifier.dev.

    from classifier_dev import classify
    results = classify(["the app crashes", "love it"], ["bug", "praise"])
    results[0].label, results[0].confidence   # "bug", 0.99

Classify up to 1,000 texts per request, or iterate over media in a directory.
Standard library only. FFmpeg is optional for media conversion.
"""
from __future__ import annotations

import http.client
import json
import os
import socket
import math
import sys
import subprocess
from contextlib import closing
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from pathlib import Path
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from typing import Any, BinaryIO, Dict, Iterator, List, Optional, Sequence, Union

from . import _media

__all__ = ["classify", "classify_directory", "FileResult", "Client", "Result", "Response", "ClassifierError"]
__version__ = "0.4.0"

DEFAULT_BASE_URL = "https://classifier.dev"


def _probability(value: Any) -> bool:
    """Whether a decoded score is a finite probability, excluding bools."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    try:
        return math.isfinite(value) and 0 <= value <= 1
    except (OverflowError, ValueError):
        return False


class ClassifierError(Exception):
    """Anything that stopped a call from returning results.

    A non-2xx answer carries the API's message and stable ``code``, the HTTP
    ``status``, and ``retry_after`` seconds on 429. A request that never got an
    answer carries status 0 with code ``timeout`` or ``network``; a 2xx whose
    body is not one result per input is ``bad_response``.
    """

    def __init__(self, message: str, code: str, status: int, retry_after: Optional[int] = None):
        super().__init__(f"classifier.dev: {message} ({code}, HTTP {status})")
        self.message, self.code, self.status, self.retry_after = message, code, status, retry_after


@dataclass
class Result:
    label: Optional[str] = None            # single-label
    labels: List[str] = field(default_factory=list)  # multi-label
    confidence: Optional[float] = None     # calibrated 0-1; None when unavailable
    scores: Optional[Dict[str, float]] = None
    escalated: bool = False
    unscored: Optional[str] = None
    model: Optional[str] = None
    evidence: List[Dict[str, Any]] = field(default_factory=list)


@dataclass
class Response:
    tier: str
    model: str
    results: List[Result]
    usage: Dict[str, Any]
    models_used: List[str] = field(default_factory=list)
    classifier: Dict[str, Any] = field(default_factory=dict)


@dataclass
class FileResult:
    """One relative POSIX path, with either a classification or an error."""

    path: str
    label: Optional[str] = None
    confidence: Optional[float] = None
    usage: Dict[str, Any] = field(default_factory=dict)
    error: Optional[ClassifierError] = None
    converted: bool = False
    classifier: Dict[str, Any] = field(default_factory=dict)


class Client:
    """Fast text works without a key. Paid models require a funded workspace key."""

    def __init__(self, base_url: str = DEFAULT_BASE_URL, api_key: Optional[str] = None, timeout: float = 180.0):
        self.base_url, self.api_key, self.timeout = base_url.rstrip("/"), api_key, timeout

    def models(self) -> List[Dict[str, Any]]:
        """List classifier IDs, version pins, supported inputs, access and pricing."""
        rows = self._request("/v1/models").get("classifiers")
        if not isinstance(rows, list) or not all(isinstance(row, dict) and isinstance(row.get("id"), str) for row in rows):
            raise ClassifierError("Invalid model catalog", "bad_response", 200)
        return rows

    def trace(
        self, messages: Sequence[Dict[str, Any]], questions: Dict[str, Dict[str, Any]]
    ) -> Dict[str, Any]:
        """Ask named questions about one ordered agent session. Sharing is off."""
        if not self.api_key:
            raise ValueError("Traces require Client(api_key=...)")
        if not messages or isinstance(messages, (str, bytes, dict)):
            raise ValueError("Supply a nonempty sequence of trace messages")
        payload = self._request("/v1/systemone", {
            "model": "classifier-auto", "trace": list(messages), "questions": questions, "share_data": False,
        })
        answers = payload.get("answers")
        for key, question in questions.items():
            answer = answers.get(key) if isinstance(answers, dict) else None
            if (not isinstance(answer, dict) or answer.get("type") != question["type"]
                    or not isinstance(answer.get("evidence"), list)
                    or (question["type"] == "choice" and answer.get("choice") not in question["criteria"])):
                raise ClassifierError("Invalid trace answer", "bad_response", 200)
        return payload

    def classify(
        self,
        inputs: Optional[Sequence[str]] = None,
        labels: Sequence[str] = (),
        *,
        input: Optional[Union[str, BinaryIO]] = None,
        provider_model: Optional[str] = None,
        tier: Optional[str] = None,
        model: Optional[str] = None,
        processing: Optional[str] = None,
        instructions: Optional[str] = None,
        multi: bool = False,
        max_labels: Optional[int] = None,
    ) -> Response:
        """Classify a text batch, or pass input= for one text, data URL or open binary media file."""
        if input is not None:
            if inputs is not None:
                raise ValueError("Supply input or inputs, not both")
            if not isinstance(input, str):
                if not self.api_key:
                    raise ValueError("Media requires Client(api_key=...)")
                input = _media.file_url(input)
            inputs = [input]
        if isinstance(inputs, (str, bytes)) or isinstance(labels, (str, bytes)):
            raise ValueError("inputs and labels must be sequences, not strings")
        try:
            input_values, label_values = list(inputs), list(labels)
        except TypeError:
            raise ValueError("inputs and labels must be sequences") from None
        if not all(isinstance(text, str) for text in input_values):
            raise ValueError("inputs must be a sequence of strings")
        if not all(isinstance(label, str) for label in label_values):
            raise ValueError("labels must be a sequence of strings")
        if not 1 <= len(input_values) <= 1000:
            raise ValueError("inputs must hold 1 to 1,000 texts")
        if not 2 <= len(label_values) <= 100:
            raise ValueError("labels must hold 2 to 100 names")
        if max_labels is not None and (isinstance(max_labels, bool) or not isinstance(max_labels, int) or max_labels < 1):
            raise ValueError("max_labels must be a whole number above 0")
        multi = multi or max_labels is not None
        body: Dict[str, Any] = {"labels": label_values}
        if input is not None:
            body["input"] = input
        else:
            body["inputs"] = input_values
        if provider_model is not None:
            body["provider_model"] = provider_model
        if tier:
            body["tier"] = tier
        if model is not None:
            body["model"] = model
        if processing is not None:
            body["processing"] = processing
        if instructions:
            body["instructions"] = instructions
        if multi:
            body["multi"] = True
        if max_labels is not None:
            body["max_labels"] = max_labels
        payload = self._request("/v1/classify", body)
        results = payload.get("results")
        if not isinstance(results, list) or len(results) != len(input_values):
            raise ClassifierError(f"{len(results) if isinstance(results, list) else 0} results for {len(input_values)} inputs", "bad_response", 200)
        parsed: List[Result] = []
        for i, raw_result in enumerate(results):
            if not isinstance(raw_result, dict):
                raise ClassifierError(f"result {i} was not a JSON object", "bad_response", 200)
            if multi:
                if not isinstance(raw_result.get("labels"), list) or not all(isinstance(label, str) for label in raw_result["labels"]):
                    raise ClassifierError(f"result {i} has no multi-label answer", "bad_response", 200)
            elif not isinstance(raw_result.get("label"), str):
                raise ClassifierError(f"result {i} has no single-label answer", "bad_response", 200)
            elif "labels" in raw_result and (not isinstance(raw_result["labels"], list) or not all(isinstance(label, str) for label in raw_result["labels"])):
                raise ClassifierError(f"result {i} has invalid optional labels", "bad_response", 200)
            confidence = raw_result.get("confidence")
            if not _probability(confidence) and confidence is not None:
                raise ClassifierError(f"result {i} has invalid confidence", "bad_response", 200)
            scores = raw_result.get("scores")
            if scores is not None and (not isinstance(scores, dict) or not all(isinstance(label, str) and _probability(score) for label, score in scores.items())):
                raise ClassifierError(f"result {i} has invalid scores", "bad_response", 200)
            parsed.append(
                Result(
                    label=raw_result.get("label"), labels=raw_result.get("labels", []), confidence=confidence,
                    scores=None if scores is None else dict(scores), escalated=bool(raw_result.get("escalated")),
                    unscored=raw_result.get("unscored"), model=raw_result.get("model"),
                    evidence=raw_result.get("evidence", []),
                )
            )
        return Response(
            tier=payload.get("tier", ""),
            model=payload.get("model", ""),
            models_used=payload.get("modelsUsed", []),
            classifier=payload.get("classifier", {}),
            usage=payload.get("usage", {}),
            results=parsed,
        )

    def _request(self, endpoint: str, body: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        is_trace = endpoint == "/v1/systemone" and body is not None and "trace" in body
        encoded = json.dumps(body, ensure_ascii=not is_trace).encode() if body is not None else None
        if endpoint == "/v1/systemone" and encoded and not is_trace and len(encoded) > 1_000_000:
            raise ClassifierError("File and question exceed 1 MB", "payload_too_large", 0)
        headers = {"content-type": "application/json", "user-agent": f"classifier-dev-python/{__version__}"}
        req = urllib.request.Request(f"{self.base_url}{endpoint}", data=encoded, headers=headers)
        if self.api_key:
            req.add_unredirected_header("Authorization", f"Bearer {self.api_key}")
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as res:
                payload = json.load(res)
        except urllib.error.HTTPError as e:
            try:
                err = json.loads(e.read() or b"{}")
            except ValueError:
                err = {}
            if not isinstance(err, dict):
                err = {}
            retry = e.headers.get("Retry-After")
            raise ClassifierError(err.get("error", f"HTTP {e.code}"), err.get("code", f"http_{e.code}"), e.code, int(retry) if retry and retry.isdigit() else None) from None
        except (urllib.error.URLError, OSError) as e:
            # No answer at all: a refused connection, a DNS miss, a socket that
            # timed out. One exception type for the caller to catch, as promised.
            reason = getattr(e, "reason", e)
            timed_out = isinstance(reason, (socket.timeout, TimeoutError)) or "timed out" in str(reason).lower()
            raise ClassifierError(f"{'timed out' if timed_out else 'network error'}: {reason}", "timeout" if timed_out else "network", 0) from e
        except ValueError as e:
            raise ClassifierError(f"response was not JSON: {e}", "bad_response", 200) from None
        if not isinstance(payload, dict):
            raise ClassifierError("response was not a JSON object", "bad_response", 200)
        return payload

    def classify_directory(
        self,
        directory: Union[str, Path],
        labels: Sequence[str],
        *,
        instructions: str = "Which label best describes this file?",
        concurrency: int = 4,
        recursive: bool = True,
        model: Optional[str] = None,
        provider_model: Optional[str] = None,
    ) -> Iterator[FileResult]:
        """Stream independent media decisions in completion order. Inspect each row's error."""
        if isinstance(labels, (str, bytes)) or not 2 <= len(labels) <= 255 or not all(
            isinstance(v, str) and v.strip() for v in labels
        ) or len(set(labels)) != len(labels):
            raise ValueError("Supply 2 to 255 unique, nonempty labels")
        if not isinstance(instructions, str) or not instructions.strip():
            raise ValueError("Supply nonempty instructions")
        if type(concurrency) is not int or not 1 <= concurrency <= 32:
            raise ValueError("concurrency must be an integer between 1 and 32")
        if not self.api_key:
            raise ValueError("Set CLASSIFY_API_KEY or use Client(api_key=...) for media classification")
        if not directory:
            raise ValueError("Supply a directory")
        root = Path(directory).expanduser().absolute()
        if root.is_symlink() or not root.is_dir():
            raise ValueError("Supply a directory that is not a symbolic link")
        criteria = {v: v for v in labels}
        question = {"type": "choice", "instructions": instructions, "criteria": criteria}

        def classify_one(path: Path, source: Optional[BinaryIO]) -> FileResult:
            row = FileResult(path.relative_to(root).as_posix())
            try:
                if source is None:
                    raise ValueError("File changed or could not be opened")
                with source:
                    slot, uri, row.converted = _media.encode(path, source)
                body: Dict[str, Any] = {"state": "", slot: [uri], "questions": {"label": question}}
                if model is not None:
                    body["model"] = model
                if provider_model is not None:
                    body["provider_model"] = provider_model
                payload = self._request("/v1/systemone", body)
                answers, usage = payload.get("answers"), payload.get("usage")
                answer = answers.get("label") if isinstance(answers, dict) else None
                if (payload.get("model") not in ("gemini-decision-2", "d1.3") or not isinstance(answer, dict)
                        or answer.get("type") != "choice"
                        or not isinstance(answer.get("choice"), str) or answer["choice"] not in criteria
                        or not _probability(answer.get("confidence")) or not isinstance(usage, dict)):
                    raise ClassifierError("Invalid media decision", "bad_response", 200)
                row.label, row.confidence, row.usage = answer["choice"], answer["confidence"], usage
                row.classifier = payload.get("classifier", {})
            except ClassifierError as e:
                row.error = e.with_traceback(None)
            except http.client.HTTPException:
                row.error = ClassifierError("Incomplete HTTP response", "network", 0)
            except (OSError, ValueError, subprocess.SubprocessError) as e:
                message = str(e) if isinstance(e, ValueError) else "Could not read or convert file"
                row.error = ClassifierError(message, "media_error", 0)
            return row

        with closing(_media.files(root, recursive)) as paths, ThreadPoolExecutor(max_workers=concurrency) as pool:
            pending = set()
            while True:
                while len(pending) < concurrency:
                    try:
                        item = next(paths, None)
                    except OSError:
                        for future in pending:
                            yield future.result()
                        raise
                    if item is None:
                        break
                    try:
                        pending.add(pool.submit(classify_one, *item))
                    except BaseException:
                        if item[1] is not None:
                            item[1].close()
                        raise
                if not pending:
                    return
                done, pending = wait(pending, return_when=FIRST_COMPLETED)
                for future in done:
                    yield future.result()


def classify_directory(directory: Union[str, Path], labels: Sequence[str], **kwargs: Any) -> Iterator[FileResult]:
    """Classify media using CLASSIFY_API_KEY or CLASSIFIER_API_KEY."""
    api_key = os.getenv("CLASSIFY_API_KEY") or os.getenv("CLASSIFIER_API_KEY")
    return Client(api_key=api_key).classify_directory(directory, labels, **kwargs)


def classify(inputs: Sequence[str], labels: Sequence[str], **kwargs: Any) -> List[Result]:
    """One label per text, fast tier, default client. Keyword arguments as in :meth:`Client.classify`."""
    return Client().classify(inputs, labels, **kwargs).results


def _cli() -> None:
    """classify-py <labels> < lines  — a tiny CLI; the full one is `npm i -g classifier-dev`.

    One ``label<TAB>confidence<TAB>text`` line per input line, in input order,
    a thousand lines per request. Errors go to stderr with exit 1; an empty
    stdin is an empty answer. ``CLASSIFIER_ENDPOINT`` points it elsewhere.
    """
    if len(sys.argv) < 2 or sys.argv[1] in ("-h", "--help"):
        print("usage: classify-py label1,label2[,...] < texts.txt", file=sys.stderr)
        sys.exit(2)
    labels = [l.strip() for l in sys.argv[1].split(",") if l.strip()]
    if len(labels) < 2:
        print("classify-py: give at least two labels, comma-separated", file=sys.stderr)
        sys.exit(2)
    texts = [l.strip() for l in sys.stdin if l.strip()]
    client = Client(base_url=os.environ.get("CLASSIFIER_ENDPOINT", DEFAULT_BASE_URL))
    try:
        for start in range(0, len(texts), 1000):
            chunk = texts[start : start + 1000]
            for text, r in zip(chunk, client.classify(chunk, labels).results):
                print(f"{r.label}\t{'-' if r.confidence is None else f'{r.confidence:.2f}'}\t{text}")
    except ClassifierError as e:
        print(f"classify-py: {e.message}", file=sys.stderr)
        sys.exit(1)
