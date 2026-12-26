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
    for j in range(0, len(text), 480):
        start = max(j - 80, 0)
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
    budget = 13500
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
