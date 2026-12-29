"""Choose source excerpts locally and translate the model's quotes back to the upload."""

import heapq
import math
import re
from collections import Counter, deque

from events import iter_events, located_records, wire

# Raw excerpt budget. The action index and attachment names are added separately.
BUDGET = 30000
WIDTH = 720
WORD = re.compile(r"[^\W_]{2,}|\d+")


def terms(text):
    return set(WORD.findall(text.casefold()))


def ranked(sources, questions):
    """Round-robin across questions so a verbose rubric cannot take the entire budget."""
    queries = [terms(q["instructions"] + " " + wire(q["criteria"])) for q in questions.values()]
    wanted = set.union(*queries)
    hits = []
    counts = Counter()
    for i, (_, _, text) in enumerate(sources):
        for start in range(0, len(text), WIDTH - 100):
            words = terms(text[start : start + WIDTH]) & wanted
            hits.append((i, start, words))
            counts.update(words)
    weight = {w: math.log((1 + len(hits)) / n) for w, n in counts.items()}
    ranks = []
    for query in queries:
        scored = (
            (sum(weight[w] for w in sorted(words & query)), i, start) for i, start, words in hits
        )
        ranks.append(heapq.nlargest(48, scored))
    for batch in zip(*ranks):
        for score, i, start in batch:
            if score:
                yield i, start


def select(clean, sources, questions, index, names, panels):
    total = sum(len(text) for _, _, text in sources)
    remaining = BUDGET
    ranges = {}

    def take(i, start, end, role=""):
        nonlocal remaining
        text = sources[i][2]
        start, end = max(0, start), min(end, len(text))
        if start >= end or end - start > remaining:
            return
        if any(a <= start and b >= end for j, a, b in ranges if i == j):
            return
        ranges[i, start, end] = role
        remaining -= end - start

    if total <= BUDGET and len(sources) <= 48:
        for i, (_, _, text) in enumerate(sources):
            take(i, 0, len(text))
    else:
        first = None
        recent = {"user": deque(maxlen=8), "assistant": deque(maxlen=1)}
        for role, _, start, end in iter_events(clean):
            if role in recent:
                recent[role].append((start, end))
                if role == "user" and first is None:
                    first = (start, end)

        def excerpt(span, width, role):
            if span:
                a, b = span
                take(0, a, min(b, a + width), role)
                if b - a > width:
                    take(0, max(a + width, b - width // 2), b, role)

        excerpt(first, 1800, "Original request")
        for span in recent["user"]:
            excerpt(span, 650, "User request")
        if recent["assistant"]:
            excerpt(recent["assistant"][-1], 3200, "Closing assistant reply")
        for i, (_, _, text) in enumerate(sources):
            if remaining < BUDGET // 2 or i >= 16:
                break
            take(i, 0, WIDTH)
            take(i, len(text) - WIDTH, len(text))
        for i, start in ranked(sources, questions):
            if remaining < WIDTH:
                break
            take(i, start, start + WIDTH)

        # Plain logs without query matches still need context away from their edges.
        if remaining >= WIDTH:
            count = remaining // WIDTH
            for j in range(1, count + 1):
                pos = len(sources[0][2]) * j // (count + 1)
                take(0, pos - WIDTH // 2, pos + WIDTH // 2)

    lines, spans = [], []
    cursor = 0

    def line(s):
        nonlocal cursor
        lines.append(s)
        cursor += len(s) + 1

    if panels:
        line("Media panels in order (source, part): " + wire(panels))
    if index:
        spans.append((cursor, cursor + len(index), "action_index", "text", 0))
        line(index)
    unique = 0
    previous, stop = -1, 0
    for (i, start, end), role in sorted(ranges.items()):
        if previous != i:
            previous, stop = i, 0
        unique += max(0, end - max(start, stop))
        stop = max(stop, end)
        key, part, text = sources[i]
        if key != "trace":
            line(wire([key, part, names[key][:96]]))
        elif role:
            line(role + ":")
        elif len(ranges) > 1:
            line(f"Trace at {start}:")
        spans.append((cursor, cursor + end - start, key, part, start))
        line(text[start:end])
    return "\n".join(lines), spans, {"original_chars": total, "selected_chars": unique}


def citations(evidence, state, spans):
    refs = []
    for e in evidence:
        start, end = e["start"], e["end"]
        if not 0 <= start <= end <= len(state) or state[start:end] != e["text"]:
            raise ValueError("Invalid evidence offsets")
        for left, right, key, part, offset in spans:
            a, b = max(left, start), min(right, end)
            if a < b and state[a:b].strip():
                refs.append(
                    {
                        "source": key,
                        "part": part,
                        "start": offset + a - left,
                        "end": offset + b - left,
                        "text": state[a:b],
                    }
                )
    return refs[:3]


# The action index is lossy. For questions that address a particular record or
# file, retain a pointer to the original so a literal answer can be verified.
ADDRESS = re.compile(
    r"\b(?:message|record|event|step|position|index)\s*(?:position|index|number|id)?\s*[:#=]?\s*(\d{1,10})\b",
    re.IGNORECASE,
)


def references(clean, sources, questions, names):
    targets = {}
    for key, q in questions.items():
        prompt = q["instructions"]
        positions = {int(m) for m in ADDRESS.findall(prompt)}
        if len(positions) == 1:
            targets[key] = positions.pop()
    records = located_records(clean, set(targets.values()))
    refs = {}
    for key, question in questions.items():
        if key in targets:
            record = records.get(targets[key])
            if record:
                row, start, end = record
                # Prefer structured tool data over a flattened copy in the same message.
                refs[key] = [
                    (*sources[0], start + a, start + b)
                    for role, _, a, b in iter_events(row)
                    if role in ("tool_call", "tool_result") and b - a < end - start
                ]
                refs[key].append((*sources[0], start, end))
            continue
        prompt = question["instructions"]
        ids = {
            source
            for source, name in names.items()
            if any(
                label
                and re.search(r"(?<!\w)" + re.escape(label) + r"(?!\w)", prompt, re.IGNORECASE)
                for label in (source, name)
            )
        }
        if len(ids) == 1:
            refs[key] = [
                (src, part, text, 0, len(text)) for src, part, text in sources if src in ids
            ]
    return refs


def literal_quote(sources, choice):
    """Quote a matching value only inside a uniquely addressed source."""
    # A field name or the position number itself is not an answer value.
    pattern = re.compile(r"(?<!\w)" + re.escape(choice) + r'(?!\w)(?!"\s*:)')
    for source, part, text, start, end in sources:
        for hit in pattern.finditer(text, start, end):
            if source == "trace" and text[max(start, hit.start() - 11) : hit.start()].endswith(
                ('"position":', '"step_id":')
            ):
                continue
            a, b = max(start, hit.start() - 180), min(end, hit.end() + 180)
            return {
                "source": source,
                "part": part,
                "start": a,
                "end": b,
                "text": text[a:b],
                "match": "literal",
            }
