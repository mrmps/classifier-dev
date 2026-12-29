"""Chronological views of known trace formats with offsets into the compact source."""

import json


def wire(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


_ROLES = {
    "user": "user",
    "human": "user",
    "user_message": "user",
    "assistant": "assistant",
    "agent": "assistant",
    "ai": "assistant",
    "model": "assistant",
    "agent_message": "assistant",
    "task_complete": "assistant",
    "developer": "system",
    "system": "system",
}
_CALLS = (
    "tool_use",
    "tool_call",
    "function_call",
    "custom_tool_call",
    "local_shell_call",
    "web_search_call",
    "tool_search_call",
    "dynamic_tool_call_request",
    "exec_command_begin",
    "view_image_tool_call",
    "mcp_tool_call_begin",
    "patch_apply_begin",
)
_RESULTS = (
    "tool_result",
    "function_call_output",
    "custom_tool_call_output",
    "local_shell_call_output",
    "tool_search_output",
    "dynamic_tool_call_response",
    "exec_command_end",
    "web_search_end",
    "mcp_tool_call_end",
    "patch_apply_end",
)


def _record_fields(row):
    kind = row.get("type")
    if kind in ("response_item", "event_msg"):  # Codex JSONL
        return {"payload": "row"}
    if kind == "step" and isinstance(row.get("step"), dict):  # ATIF rows
        return {"step": "row"}

    raw_role = row.get("role") or row.get("source") or kind
    role = _ROLES.get(raw_role) if isinstance(raw_role, str) else None
    fields = {
        "messages": "row",
        "steps": "row",
        "parts": role or "row",
        "content": role or "block",
    }
    if role:
        fields.update(message=role, text=role)
    if isinstance(row.get("message"), dict):  # Claude Code
        fields["message"] = "row"
    if kind == "task_complete":
        fields["last_agent_message"] = "assistant"
    if role == "assistant" or kind == "step" or "step_id" in row:
        fields.update(
            tool_calls="tool_call",
            actions="tool_call",
            function_call="tool_call",
            observation="tool_result",
            observations="tool_result",
        )
    blocks = row.get("contentBlocks")
    if isinstance(blocks, list) and blocks:
        fields["contentBlocks"] = role or "block"
        # SellTraces flattens tool results into a user turn too. Do not treat
        # that copy as a new request or count the same text twice.
        content = row.get("content")
        if isinstance(content, str) and (
            content.startswith(("[tool_use ", "[tool_result", "[thinking]"))
            or any(isinstance(b, dict) and b.get("text") == content for b in blocks)
        ):
            fields.pop("content", None)
    return fields


def _walk(value, start, channel):
    """Yield disjoint spans, returning the cursor after the value to the enclosing container."""
    if isinstance(value, list):
        cursor = start + 1
        for i, item in enumerate(value):
            cursor = yield from _walk(item, cursor + bool(i), channel)
        return cursor + 1

    if isinstance(value, dict):
        kind = value.get("type")
        if kind in _CALLS or isinstance(value.get("functionCall"), dict):
            channel = "tool_call"
        elif (
            kind in _RESULTS
            or value.get("role") in ("tool", "function")
            or isinstance(value.get("functionResponse"), dict)
        ):
            channel = "tool_result"
        if channel in ("tool_call", "tool_result"):
            # Keep name, arguments and status fields together, regardless of key order.
            text = wire(value)
            if value:
                yield channel, text, start, start + len(text)
            return start + len(text)

        if channel == "row":
            fields = _record_fields(value)
        elif kind in ("text", "input_text", "output_text", None):
            fields = {"text": channel}
        else:
            fields = {}
        cursor = start + 1
        for i, (key, child) in enumerate(value.items()):
            cursor += bool(i) + len(json.encoder.encode_basestring(key)) + 1
            if key in fields:
                cursor = yield from _walk(child, cursor, fields[key])
            else:
                cursor += len(wire(child))
        return cursor + 1

    encoded = wire(value)
    if isinstance(value, str) and value.strip() and channel not in ("row", "block"):
        yield channel, encoded[1:-1], start + 1, start + len(encoded) - 1
    return start + len(encoded)


def iter_events(clean):
    """Yield (role, text, start, end) with text == wire(clean)[start:end] after attachment extraction."""
    if isinstance(clean, (dict, list)):
        yield from _walk(clean, 0, "row")


def located_records(clean, wanted):
    """Resolve explicit positions into the same compact JSON used for trace offsets."""
    found = {}

    def visit(value, start):
        if isinstance(value, list):
            cursor = start + 1
            for i, row in enumerate(value):
                cursor += bool(i)
                size = len(wire(row))
                if isinstance(row, dict):
                    position = row.get("position", row.get("step_id", i))
                    if type(position) is int and position in wanted:
                        # Parts of a session can restart the numbering.
                        found[position] = (
                            None if position in found else (row, cursor, cursor + size)
                        )
                cursor += size
        elif isinstance(value, dict):
            cursor = start + 1
            for i, (key, child) in enumerate(value.items()):
                cursor += bool(i) + len(wire(key)) + 1
                if key in ("messages", "steps") and isinstance(child, list):
                    visit(child, cursor)
                elif key == "parts" and isinstance(child, list):
                    pos = cursor + 1
                    for j, part in enumerate(child):
                        pos += bool(j)
                        if isinstance(part, dict):
                            visit(part, pos)
                        pos += len(wire(part))
                cursor += len(wire(child))

    if wanted:
        visit(clean, 0)
    return found
