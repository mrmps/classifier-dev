"""A sparse, question-conditioned linear ranker over event windows. No model RPCs."""

import heapq
import json
import re
from functools import lru_cache
from pathlib import Path

from events import iter_events, wire

# These are inputs to the learned interaction matrix, not rules for picking a label.
INTENTS = (
    r"first|earliest|initial|original|start",
    r"last|latest|final|recent|end\b",
    r"edit|insert|creat|replace|modif|writ|chang|delet",
    r"file|path|document|directory",
    r"error|exception|traceback|crash|fault",
    r"test|pytest|unittest|suite|spec|check|validat",
    r"exit|return code|status|command|shell",
    r"summary|count|many|number|total|passed",
    r"request|user|intent|ask|task|purpose",
    r"outcome|resolv|solv|complet|correct|success|achiev|satisf|deliver",
    r"read|inspect|view|open",
)
SIGNALS = (
    r"\b(?:create|insert|str_replace|write|remove|delete|edit|update|apply_patch)\b",
    r"\b(?:read|view|list|search|find|grep|cat|ls)\b",
    r"\b(?:bash|shell|command|cmd|exec|run)\b",
    r"\b(?:\w*test\w*|spec|check|verify|lint)\b",
    r"\b(?:diff|patch|commit|changes?)\b|@@ |\+\+\+ ",
    r"(?:exit|status|return)(?:ed with)?[ _]*(?:code)?[ :=]+-?\d",
    r"\d+ (?:passed|failed|errors?|skipped|successful)",
    r"\b(?:error|failed?|failure|exception|denied|timeout)\b",
    r"\b\w+(?:error|exception):|traceback \(",
    r"\b(?:passed|success\w*|complete\w*|ok|done)\b",
    r"\w+\.\w{1,5}\b",
    r"\b(?:think|plan|todo|intend|will)\b",
)
PATTERNS = [re.compile(s) for s in SIGNALS]
WORD = re.compile(r"[^\W_]{2,}|\d+")


def query(text):
    # Use the requested action for the intent features. Keep the full text
    # for lexical comparison, including negative constraints and alternatives.
    clause = re.split(r"[?!]|\.\s", text.casefold(), maxsplit=1)[0]
    return [0] + [i for i, p in enumerate(INTENTS, 1) if re.search(r"\b(?:" + p + ")", clause)]


def windows(clean):
    """Keep an adjacent call as context. Never synthesize a status or an answer."""
    prev = None
    for role, text, a, b in iter_events(clean):
        other = prev if role == "tool_result" else None
        prev = (a, min(a + 400, b), text[:400]) if role == "tool_call" else None
        if role == "system":
            continue
        context = (
            [bool(p.search(other[2].casefold())) for p in PATTERNS]
            if other
            else [False] * len(PATTERNS)
        )
        for j in range(0, b - a, 460):
            end = min(j + 560, b - a)
            start = max(0, end - 560)
            frag = text[start:end].casefold()
            fields = [
                role == "tool_call",
                role == "tool_result",
                role == "user",
                role == "assistant",
                start == 0,
                end == b - a,
            ]
            fields.extend(bool(p.search(frag)) for p in PATTERNS)
            fields.extend(context)
            yield a + start, a + end, other and other[:2], fields, frag
            if end == b - a:
                break


def vector(a, fields, size, words, prompt, labels):
    return fields + [
        a / size,
        (a / size) ** 4,
        (1 - a / size) ** 4,
        min(len(prompt & words), 8) / 4,
        min(len(labels & words), 8) / 4,
    ]


@lru_cache(maxsize=1)
def weights():
    return json.loads(Path(__file__).with_name("ranker.json").read_bytes())


def rank(clean, size, questions):
    # Keep only the top windows per question, independent of the trace length.
    buckets = []
    for q in questions.values():
        prompt = q["instructions"]
        labels = wire(q["criteria"])
        rows = [weights()[i] for i in query(prompt)]
        buckets.append(
            (
                set(WORD.findall(prompt.casefold())),
                set(WORD.findall(labels.casefold())),
                list(map(sum, zip(*rows))),
                [],
            )
        )
    for a, b, other, fields, frag in windows(clean):
        words = set(WORD.findall(frag))
        for prompt, labels, w, heap in buckets:
            x = vector(a, fields, size, words, prompt, labels)
            score = sum(v * t for v, t in zip(w, x, strict=True))
            item = (score, a, b, other)
            if len(heap) < 16:
                heapq.heappush(heap, item)
            elif score > heap[0][0]:
                heapq.heapreplace(heap, item)
    for group in zip(*(sorted(heap, reverse=True) for *_, heap in buckets)):
        for _, a, b, other in group:
            yield a, b, other
