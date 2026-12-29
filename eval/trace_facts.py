"""Freeze action questions before replay. Only read approved, redacted session exports.

Input is a directory of JSON requests containing trace.messages. Run once per split:
python trace_facts.py private/sessions private/locked.json
python trace_bench.py private/locked.json <digest> private/scores.json --positions --methods full raven
Add --roles to the first command for an independent message-location panel.
Keep the corpus and results private. The second command makes billed requests.
"""

import hashlib
import json
import sys
from pathlib import Path


def facts(messages):
    questions, gold, proof = {}, {}, {}

    def ask(key, prompt, choice, options, witnesses):
        questions[key] = {
            "type": "choice",
            "instructions": prompt,
            "criteria": dict.fromkeys(options),
        }
        gold[key] = choice
        proof[key] = witnesses

    def binary(key, prompt, yes, witnesses):
        ask(key, prompt, "yes" if yes else "no", ("yes", "no"), witnesses)

    users = [m["position"] for m in messages if m["role"] == "user"]
    blocks = [(m["position"], b) for m in messages for b in m.get("contentBlocks", [])]
    tools = [(i, b["toolName"]) for i, b in blocks if b["type"] == "tool_use"]
    results = [(i, b["isError"]) for i, b in blocks if b["type"] == "tool_result"]
    errors = [i for i, failed in results if failed]
    binary(
        "followup",
        "Is any user-role message recorded after the first tool call? Count only message roles. If no tool call, answer no.",
        tools and users and users[-1] > tools[0][0],
        users[-1:],
    )
    binary(
        "recovery",
        "Is a tool result marked isError=true followed by any later tool result marked isError=false? Ignore failure mentions inside output.",
        errors and any(i > errors[0] and not error for i, error in results),
        errors[:1],
    )
    binary(
        "breadth",
        "Are at least three distinct toolName values present in tool_use blocks? Count actual calls only.",
        len({name for _, name in tools}) >= 3,
        [i for i, _ in tools],
    )
    binary(
        "repeat",
        "Do three consecutive tool calls use the same toolName? Ignore non-call messages between calls.",
        any(a[1] == b[1] == c[1] for a, b, c in zip(tools, tools[1:], tools[2:])),
        [i for i, _ in tools],
    )
    if tools:
        # Use recorded names in alphabetical order. The target is independent of the options.
        options = sorted({name for _, name in tools} | {"read", "edit", "bash"})
        if len(options) <= 31:
            pos, _name = tools[len(tools) // 2]
            ask(
                "lookup",
                f"Which toolName was called at message position {pos}? Use the first tool_use there.",
                next(n for i, n in tools if i == pos),
                options,
                [pos],
            )
    ask(
        "closing",
        "Which role wrote the final recorded message? Count every record, including system and tool records.",
        messages[-1]["role"],
        ("system", "tool", "assistant", "user"),
        [messages[-1]["position"]],
    )
    return questions, gold, proof


def roles(messages):
    prompts = (
        "Identify the recorded role for event #{}.",
        "Which role authored the record at index {}?",
        "Who is the sender of message {}? Use its recorded role.",
    )
    choices = dict.fromkeys(["assistant", "user", "system", "tool"])
    probes = {}
    for fraction in (0.17, 0.62, 0.91):
        m = messages[int(fraction * len(messages))]
        if m["role"] in choices:
            probes[m["position"]] = m["role"]
    questions = {
        f"role{i}": {"type": "choice", "instructions": prompts[i].format(n), "criteria": choices}
        for i, n in enumerate(probes)
    }
    return questions, dict(zip(questions, probes.values())), dict(zip(questions, ([n] for n in probes)))


if __name__ == "__main__":
    panel = roles if "--roles" in sys.argv[3:] else facts
    cases = []
    for path in sorted(Path(sys.argv[1]).glob("*.json")):
        body = json.loads(path.read_bytes())
        q, y, proof = panel(body["trace"]["messages"])
        if not q:
            continue
        cases.append(
            {
                "id": path.stem,
                "trace": body["trace"],
                "attachments": [],
                "questions": q,
                "gold": y,
                "proof": proof,
            }
        )
    if not cases:
        raise ValueError("Empty cohort")
    raw = json.dumps(cases, ensure_ascii=False, separators=(",", ":")).encode()
    with Path(sys.argv[2]).open("xb") as output:
        output.write(raw)
    print(hashlib.sha256(raw).hexdigest())
