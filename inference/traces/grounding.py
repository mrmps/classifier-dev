"""Carry locations through the decision step instead of citing a generated summary."""

from collections import deque

from events import iter_events, wire


def excerpt(source, part, start, text):
    return {
        "source": source,
        "part": part,
        "start": start,
        "end": start + len(text),
        "text": text,
    }


def bookends(clean):
    """Keep the original intent, corrections, latest checks and final delivery in view."""
    first = None
    recent = {
        k: deque(maxlen=n)
        for k, n in (
            ("user", 6),
            ("assistant", 2),
            ("tool_call", 2),
            ("tool_result", 3),
        )
    }
    for role, text, start, _ in iter_events(clean):
        if role in recent:
            event = (start, role, text)
            if role == "user" and first is None:
                first = event
            recent[role].append(event)
    selected = {e[0]: e for queue in recent.values() for e in queue}
    if first:
        selected[first[0]] = first
    result = []
    for start, role, text in sorted(selected.values()):
        latest = recent[role][-1][0] == start
        width = 480
        if role == "user" and (latest or start == first[0]):
            width = 1800
        if role == "assistant" and latest:
            role = "last assistant reply"
            width = 3600
        if len(text) <= width:
            result.append((role, excerpt("trace", "text", start, text)))
        else:
            half = width // 2
            result.append((role, excerpt("trace", "text", start, text[:half])))
            result.append(
                (
                    role + " (end)",
                    excerpt("trace", "text", start + len(text) - half, text[-half:]),
                )
            )
    return result


def decision_state(group, context, index, intent):
    """Record the location of each verbatim quote inside the model's input."""
    lines, spans = [], []
    cursor = 0

    def add(label, ref):
        nonlocal cursor
        text = ref.get("text", "")
        prefix = label + " | "
        start = cursor + len(prefix)
        lines.append(prefix + text)
        spans.append((start, start + len(text), ref))
        cursor = start + len(text) + 1

    if index and not intent:
        spans.append((0, len(index), excerpt("action_index", "text", 0, index)))
        lines.append(index)
        cursor = len(index) + 1
    for answer in group:
        if intent and not answer["evidence"]:
            continue
        label = "Earlier excerpt" if intent else "Tentative observation: " + wire(answer["choice"])
        if answer["evidence"]:
            ref = answer["evidence"][0]
            if ref.get("kind") == "media":
                label = "Attachment observation: " + wire(answer["choice"]) + " in " + wire(ref)
            add(label, ref)
        else:
            lines.append(label)
            cursor += len(label) + 1
    for role, ref in context:
        add(f"{role} at {ref['start']}", ref)
    return "\n".join(lines), spans


def citations(answer, spans, group):
    # A new whole-session answer can differ from *every* local answer.
    # Only project a cited passage's intersection with the original source.
    refs, derived = [], []
    for e in answer["evidence"][:1]:
        for left, right, ref in spans:
            a, b = max(left, e["start"]), min(right, e["end"])
            if a >= b:
                continue
            text = ref["text"][a - left : b - left]
            if text.strip() and (len(text.strip()) >= 12 or (a == left and b == right)):
                target = derived if ref["source"] == "action_index" else refs
                target.append(excerpt(ref["source"], ref["part"], ref["start"] + a - left, text))
    for row in reversed(group):
        if row["choice"] == answer["choice"]:
            refs.extend(row["evidence"][:1])
    unique = {}
    for ref in refs or derived:
        unique.setdefault((ref["source"], ref["part"], ref.get("start")), ref)
    return list(unique.values())[:3]


async def recover_support(answers, questions, context, windows, decide):
    """Ask for a real source or an explicit abstention, never manufacture support."""
    missing = [k for k, a in answers.items() if a["choice"] is not None and not a["evidence"]]
    if not missing:
        return
    choices = []
    for role, ref in context:
        text = ref["text"]
        for i in range(0, len(text), 600):
            choices.append((role, excerpt("trace", "text", ref["start"] + i, text[i : i + 600])))
    # Keep one shared, bounded selection request for all unsupported answers.
    choices = choices[:4] + choices[4:][-18:]
    for source, part, offset, text in reversed(windows):
        if len(choices) >= 30:
            break
        if context and source == "trace":
            continue
        for i in (0, max(0, len(text) - 600)):
            ref = excerpt(source, part, offset + i, text[i : i + 600])
            if (source, ref) not in choices and len(choices) < 30:
                choices.append((source, ref))
    if not choices:
        return
    options = {f"s{i}": ref for i, (_, ref) in enumerate(choices)}
    state = "\n".join(f"s{i} ({role}): {ref['text']}" for i, (role, ref) in enumerate(choices))
    qs = {}
    for k in missing:
        choice = answers[k]["choice"]
        question = questions[k]
        qs[k] = {
            "type": "choice",
            "instructions": (
                "Which source directly supports the proposed answer? Choose none if unsupported, "
                "ambiguous or contradicted. A plan does not establish completion. "
                f"Answer: {choice} {question['criteria'][choice] or ''}. Question: {question['instructions']}"
            )[:3400],
            "criteria": {**dict.fromkeys(options), "none": "No direct support."},
        }
    picked = await decide(state, qs)
    for k in missing:
        ref = options.get(picked[k]["choice"])
        if ref and ref["text"].strip() and picked[k]["confidence"] >= 0.5:
            answers[k]["evidence"] = [ref]
