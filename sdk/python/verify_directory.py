"""Live E2E on public demo media. Run from sdk/python with ffmpeg and ffprobe installed."""
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

from classifier_dev import classify_directory

# Exercise local decode failures, nested inputs, filtering, larger-than-wire
# audio, real API responses and one row per file even if a sibling fails.
repo = Path(__file__).resolve().parents[2]
examples = repo / "public/site/assets/ex"
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    (root / "nested").mkdir()
    shutil.copy(examples / "photos/237.webp", root / "a.webp")
    shutil.copy(examples / "recordings/export-fails.mp4", root / "nested/b.mp4")
    subprocess.run([
        "ffmpeg", "-loglevel", "error", "-i", str(examples / "voicemails/vm-0412.m4a"),
        "-ar", "48000", "-ac", "2", str(root / "c.wav"),
    ], check=True)
    # An odd width cannot be encoded directly as yuv420p.
    subprocess.run([
        "ffmpeg", "-loglevel", "error", "-i", str(root / "nested/b.mp4"),
        "-vf", "scale=639:-2", "-pix_fmt", "yuv444p", "-c:v", "libx264", str(root / "odd.mov"),
    ], check=True)
    (root / "bad.jpg").touch()
    (root / ".ignore.jpg").touch()
    (root / "nested/ignore.txt").touch()
    (root / "link.webp").symlink_to(root / "a.webp")
    (root / "cycle").symlink_to(root, target_is_directory=True)
    labels = ["dog", "refund", "export failure"]
    rows = list(classify_directory(root, labels, concurrency=2))
    report = [{"path": r.path, "converted": r.converted, "label": r.label, "usage": r.usage,
               "confidence": r.confidence, "error": r.error.code if r.error else None} for r in rows]
    artifact = repo / "captures/python-directory.json"
    artifact.parent.mkdir(exist_ok=True)
    artifact.write_text(json.dumps(report, indent=2))
    print(artifact)
    assert len(rows) == 5
    assert {r.path: r.label for r in rows} == {
        "a.webp": "dog", "nested/b.mp4": "export failure", "c.wav": "refund", "odd.mov": "export failure", "bad.jpg": None,
    }, report
    for row in rows:
        if row.path == "bad.jpg":
            assert row.error and row.error.status == 0
        else:
            assert not row.error and row.usage["input_tokens"] > 0 and 0 <= row.confidence <= 1
            assert row.converted == (row.path in {"c.wav", "odd.mov"})
