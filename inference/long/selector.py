"""Question-conditioned selection. All offsets refer to the supplied Unicode string."""

from collections import Counter
from functools import lru_cache
from pathlib import Path
import math, os, re
import numpy as np
from huggingface_hub import snapshot_download
from safetensors.numpy import load_file
import json
import tiktoken


REPO = "minishlab/potion-base-8M"
REVISION = "bf8b056651a2c21b8d2565580b8569da283cab23"


@lru_cache(maxsize=1)
def weights():
    path = Path(
        os.environ.get("POTION_DIR") or snapshot_download(
            REPO,
            revision=REVISION,
            allow_patterns=["tokenizer.json", "model.safetensors"],
        )
    )
    matrix = load_file(path / "model.safetensors")["embeddings"].astype("f")
    vocab = json.loads((path / "tokenizer.json").read_bytes())["model"]["vocab"]
    return matrix, vocab


WORD = re.compile(r"[^\W_]{2,}")
STOP = set(
    "the was are did has have does were from that for what when why would could with this into their its they then and how which can had about there after before than any his her".split()
)


def terms(text):
    return set(WORD.findall(text.casefold())) - STOP


def rubric(q):
    c = q.get("criteria") or []
    parts = [k + " " + (v or "") for k, v in c.items()] if isinstance(c, dict) else c
    return q["instructions"] + " " + " ".join(parts)


def select(text, questions):
    # Stable rank tie-breaking and original order make citations replayable.
    matrix, vocab = weights()

    def embed(words):
        ids = [vocab[w] for w in sorted(words) if w in vocab]
        return matrix[ids].sum(axis=0)

    queries = [terms(rubric(q)) for q in questions.values()]
    union = set.union(*queries)
    starts = []
    seen = set()
    freq = Counter()
    matches = []
    vec = []
    for start in range(0, len(text), 640):
        chunk = text[start : start + 640]
        if not chunk.strip() or chunk in seen:
            continue
        seen.add(chunk)
        starts.append(start)
        words = terms(chunk)
        vec.append(embed(words))
        hits = words & union
        freq.update(hits)
        matches.append(hits)
    n = len(starts)
    if not n:
        raise ValueError("Empty state")
    mat = np.stack(vec + [embed(q) for q in queries])
    mat /= np.maximum(1e-6, np.linalg.norm(mat, axis=1, keepdims=True))
    sim = mat[:n] @ mat[n:].T
    idf = {w: math.log((n + 1) / (v + 0.5)) for w, v in freq.items()}
    ranks = []
    for i, q in enumerate(queries):
        lexical = np.array([sum(idf[w] for w in sorted(h & q)) for h in matches])
        scores = 0.55 * lexical / max(1.0, lexical.max()) + 0.45 * sim[:, i]
        ranks.append(np.argsort(-scores, kind="stable"))
    enc = tiktoken.get_encoding("cl100k_base")
    selected = {}
    budget = 8000
    for row in zip(*ranks):
        for k in row:
            if k in selected:
                continue
            start = starts[k]
            frag = text[start : start + 640]
            cost = len(enc.encode_ordinary(frag)) + 10
            if cost <= budget:
                selected[k] = frag
                budget -= cost
        if budget < 200 or len(selected) >= 96:
            break
    if not selected:
        raise ValueError("No eligible passages")
    ids = {k: f"p{i}" for i, k in enumerate(sorted(selected))}
    state = "\n".join(f"[{ids[k]}] {selected[k]}" for k in ids)
    options = []
    for rank in ranks:
        top = [k for k in rank if k in selected][:12]
        options.append({ids[k]: (starts[k], selected[k]) for k in top})
    return state, options


def conversation(messages, questions):
    """Keep short actions in order and cite exact spans of the original JSON."""
    if not isinstance(messages, list) or not 2 <= len(messages) <= 128:
        return None
    if not all(
        isinstance(m, dict) and m.keys() == {"role", "content"}
        and isinstance(m["role"], str) and isinstance(m["content"], str)
        for m in messages
    ):
        return None

    if not all(re.search(
        r"\b(outcome|completed?|finish(ed)?|succeed(ed)?|success(ful)?|resolve[ds]?|fail(ed|ure)?)\b",
        q["instructions"], re.I,
    ) for q in questions.values()):
        return None

    packed = []
    spans = {}
    offset = 1
    for i, message in enumerate(messages):
        role = message["role"]
        content = message["content"]
        limit = {"user": 2000, "assistant": 640, "tool": 160}.get(role, 640)
        if i == len(messages) - 1:
            limit = 3500
        if len(content) > limit:
            if role == "assistant":
                content = content[-limit:]
            elif role == "tool":
                head = limit // 3
                content = content[:head] + " … " + content[-(limit - head):]
            else:
                content = content[:limit]
        packed.append({"role": role, "content": content})
        original = json.dumps(message, ensure_ascii=False, separators=(",", ":"))
        # Cite only visible source characters, never the omitted middle of a tool result.
        excerpt = content
        if role == "tool" and len(message["content"]) > limit:
            excerpt = content.split(" … ", 1)[0]
        encoded = json.dumps(excerpt, ensure_ascii=False)[1:-1]
        start = original.index('"content":"') + len('"content":"')
        if role == "assistant" and len(message["content"]) > limit:
            start += len(json.dumps(message["content"], ensure_ascii=False)) - 2 - len(encoded)
        if encoded:
            spans[str(i)] = (offset + start, encoded)
        offset += len(original) + 1

    wire = json.dumps(packed, ensure_ascii=False, separators=(",", ":"))
    if len(tiktoken.get_encoding("cl100k_base").encode_ordinary(wire)) > 8000:
        return None
    if not spans:
        return None
    options = []
    for question in questions.values():
        query = terms(rubric(question))
        ranked = sorted(map(int, spans), key=lambda i: (
            len(query & terms(packed[i]["content"])), i
        ), reverse=True)
        options.append({str(i): spans[str(i)] for i in sorted(ranked[:12])})
    return packed, options
