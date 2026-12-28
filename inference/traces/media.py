"""Decode one in-memory attachment. Nothing in a trace is opened as a path or URL."""

import base64
import io
import json
import math
import re
import resource
import subprocess
import sys
import wave
import zipfile
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path

MAX_INPUT = 32 << 20
MAX_OUTPUT = 24 << 20
MAX_ITEMS = 64
# Leave room for the data URL prefix and base64 expansion within Decision's 900k.
INLINE = 670_000
# One decision leaves room for the trace and questions alongside all media URLs.
MEDIA_CHARS = 800_000
AUDIO_SEGMENT = 18 * 32_000  # mono 16 kHz PCM16, plus room for the WAV header
AUDIO = {
    "wav": "wav",
    "mpeg": "mp3",
    "mp3": "mp3",
    "mp4": "mov",
    "m4a": "mov",
    "aac": "aac",
    "ogg": "ogg",
    "opus": "ogg",
    "flac": "flac",
    "webm": "matroska",
}
VIDEO = {"mp4": "mov", "webm": "matroska"}
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".tiff"}
TEXT_EXT = (
    {".py", ".js", ".jsx", ".ts", ".tsx", ".cpp", ".c", ".h", ".rb", ".rs", ".go", ".java"}
    | {".swift", ".kt", ".cs", ".scala", ".r", ".php", ".lua", ".tf", ".css", ".vue", ".svelte"}
    | {
        ".jsonl",
        ".sql",
        ".md",
        ".log",
        ".txt",
        ".toml",
        ".yml",
        ".yaml",
        ".sh",
        ".diff",
        ".patch",
        ".ini",
    }
)


def decode(mime: str, data: bytes, name: str) -> Iterator[dict]:
    if len(data) > MAX_INPUT:
        yield {"gap": "attachment_too_large", "part": "file"}
        return
    if not data:
        yield {"gap": "empty_attachment", "part": "file"}
        return
    kind = mime.partition(";")[0].strip().lower()
    ext = Path(name or "").suffix.lower()
    # PDFium isn't thread-safe. Bound each parser's CPU, memory and wall time
    # independently. The child gets no API keys, caller paths or inherited sockets.
    try:
        child = subprocess.run(
            [sys.executable, "-I", __file__, kind[:128], ext[:16]],
            input=data,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            env={},
            timeout=24,
            check=False,
        )
        for line in child.stdout.splitlines():
            yield json.loads(line)
        if child.returncode:
            yield {"gap": "invalid_attachment", "part": "file"}
    except (subprocess.SubprocessError, ValueError, OSError):
        yield {"gap": "invalid_attachment", "part": "file"}


def inline(kind, data, part):
    return {"part": part, "media": f"data:{kind};base64," + base64.b64encode(data).decode()}


def _sheet(rows, first, budget):
    """Only open PNG/JPEG pixels emitted by the isolated decoders, never uploaded files."""
    from PIL import Image, ImageDraw

    sheet = Image.new("RGB", (1600, 1600), "white")
    draw = ImageDraw.Draw(sheet)
    cols = math.ceil(math.sqrt(len(rows)))
    bottom = 0
    for i, (_, _, uri) in enumerate(rows):
        buf = io.BytesIO(base64.b64decode(uri.split(",")[1]))
        with Image.open(buf, formats=["PNG", "JPEG"]) as im:
            if i == 0 and len(rows) == 2 and im.width > im.height:
                cols = 1
            width, height = sheet.width // cols, sheet.height // math.ceil(len(rows) / cols)
            x, y = i % cols * width, i // cols * height
            draw.rectangle((x, y, x + width - 1, y + 33), fill="#222222")
            draw.text((x + 10, y + 4), str(first + i), fill="white", font_size=24)
            im.thumbnail((width, height - 34))
            pos = (x + (width - im.width) // 2, y + 34)
            sheet.paste(im, pos, im if im.mode == "RGBA" else None)
            bottom = max(bottom, pos[1] + im.height)

    # Preserve full colour when possible. A 480px indexed PNG always fits half the budget.
    sheet = sheet.crop((0, 0, sheet.width, bottom))
    for size in (None, 1600, 1200, 900, 640, 480):
        if size:
            sheet.thumbnail((size, size))
        image = sheet.quantize(method=Image.Quantize.FASTOCTREE) if size else sheet
        buf = io.BytesIO()
        image.save(buf, "PNG")
        uri = inline("image/png", buf.getvalue(), "")["media"]
        if len(uri) <= budget:
            return uri
    raise ValueError("Image budget too small")


def pack_visuals(visuals, gaps):
    """One media decision accepts one clip or at most two images."""
    if not visuals:
        return {}, []
    images = [i for i, (_, _, uri) in enumerate(visuals) if uri.startswith("data:image/")]
    selected = images or [0]
    if len(selected) > 16:
        selected = [images[round(i * (len(images) - 1) / 15)] for i in range(16)]
    for i, (source, part, _) in enumerate(visuals):
        if i not in selected:
            gaps.append({"source": source, "part": part, "reason": "media_omitted"})

    if not images:
        return {"media": visuals[0][2]}, [[visuals[0][:2]]]
    rows = [visuals[i] for i in selected]
    if len(rows) <= 2 and sum(len(row[2]) for row in rows) <= MEDIA_CHARS:
        return {"images": [r[2] for r in rows]}, [[r[:2]] for r in rows]

    for source, part, _ in rows:
        gaps.append({"source": source, "part": part, "reason": "image_preview"})
    n = (len(rows) + 1) // 2
    groups = [rows[i : i + n] for i in range(0, len(rows), n)]
    sheets = [_sheet(g, i * n + 1, MEDIA_CHARS // len(groups)) for i, g in enumerate(groups)]
    return {"images": sheets}, [[r[:2] for r in g] for g in groups]


def tiles(image, part, x=None, y=0):
    """Lossless, overlapping source-resolution tiles keep small UI labels readable."""
    output = io.BytesIO()
    image.save(output, format="PNG", compress_level=2)
    if output.tell() <= INLINE:
        yield inline("image/png", output.getvalue(), part if x is None else f"{part} x={x} y={y}")
        return
    w, h = image.size
    if max(w, h) < 64:
        raise ValueError("oversized image metadata")
    if x is None:
        x = 0
        overview = image.copy()
        overview.thumbnail((400, 400))
        yield from tiles(overview, part + " overview")
    if w >= h:
        yield from tiles(image.crop((0, 0, w // 2 + 12, h)), part, x, y)
        yield from tiles(image.crop((w // 2 - 12, 0, w, h)), part, x + w // 2 - 12, y)
    else:
        yield from tiles(image.crop((0, 0, w, h // 2 + 12)), part, x, y)
        yield from tiles(image.crop((0, h // 2 - 12, w, h)), part, x, y + h // 2 - 12)


def pictures(data, part):
    from PIL import Image, ImageOps

    with Image.open(io.BytesIO(data), formats=["PNG", "JPEG", "WEBP", "GIF", "TIFF", "BMP"]) as img:
        if img.width * img.height > 25_000_000:
            yield {"gap": "image_dimensions", "part": part}
            return
        if getattr(img, "is_animated", False):
            yield {"gap": "first_frame_only", "part": part}
        im = ImageOps.exif_transpose(img).convert("RGBA")
        im.info.clear()
        yield from tiles(im, part)


def pdf(data):
    import pypdfium2 as pdfium

    with pdfium.PdfDocument(data) as doc:
        if doc.count_attachments():
            yield {"gap": "embedded_pdf_files", "part": "file"}
        if doc.get_formtype():
            yield {"gap": "pdf_form_fields", "part": "file"}
        for n, page in enumerate(doc, 1):
            part = f"page {n}"
            try:
                with closing(page.get_textpage()) as layer:
                    text = layer.get_text_bounded()
                    if text.strip():
                        yield {"part": part, "text": text}
                scale = min(2, 3000 / max(page.get_size()))
                with closing(page.render(scale=scale)) as bitmap:
                    yield from tiles(bitmap.to_pil(), part)
            except (pdfium.PdfiumError, ValueError):
                yield {"gap": "pdf_page_error", "part": part}
            finally:
                page.close()


def local(tag):
    return tag.rsplit("}", 1)[-1]


def office(data):
    from defusedxml.ElementTree import fromstring

    with zipfile.ZipFile(io.BytesIO(data)) as z:
        files = z.infolist()
        if len(files) > 2048 or sum(f.file_size for f in files) > MAX_INPUT:
            yield {"part": "file", "gap": "office_size_limit"}
            return
        if any(f.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) for f in files):
            raise ValueError("unknown compression")
        if len(set(z.namelist())) != len(files):
            raise ValueError("ambiguous package")
        if "xl/workbook.xml" in z.namelist():
            sheet_names = [
                sheet.get("name", "")
                for sheet in fromstring(z.read("xl/workbook.xml")).iter()
                if local(sheet.tag) == "sheet"
            ]
            if sheet_names:
                yield {"part": "xl/workbook.xml", "text": "Sheets: " + ", ".join(sheet_names)}
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            shared = ["".join(si.itertext()) for si in fromstring(z.read("xl/sharedStrings.xml"))]
        found = False
        for path in sorted(z.namelist(), key=lambda p: re.sub(r"\d+", lambda m: m[0].zfill(8), p)):
            if re.fullmatch(r"(word|ppt|xl)/media/[^/]+", path):
                try:
                    yield from pictures(z.read(path), path)
                except (OSError, ValueError):
                    yield {"gap": "unsupported_office_media", "part": path}
            elif re.fullmatch(r"xl/worksheets/sheet\d+.xml", path):
                cells = []
                size = 0
                for c in fromstring(z.read(path)).iter():
                    if local(c.tag) != "c":
                        continue
                    props = {local(v.tag): "".join(v.itertext()) for v in c}
                    value = props.get("v", props.get("is", ""))
                    if c.get("t") == "s":
                        value = shared[int(value)]
                    if "f" in props:
                        value = "=" + props["f"] + (" (cached: " + value + ")" if value else "")
                    size += len(value) + len(c.get("r", "")) + 2
                    if size > MAX_OUTPUT:
                        yield {"part": path, "gap": "attachment_output_limit"}
                        return
                    cells.append(f"{c.get('r', '')}: {value}")
                if cells:
                    found = True
                    yield {"text": "\n".join(cells), "part": path}
            elif re.fullmatch(
                r"word/(document|header\d+|footer\d+|footnotes|endnotes|comments)\.xml|ppt/(slides/slide|notesSlides/notesSlide)\d+\.xml",
                path,
            ):
                text = "\n".join(
                    "".join(p.itertext()).strip()
                    for p in fromstring(z.read(path)).iter()
                    if local(p.tag) == "p"
                )
                if text.strip():
                    found = True
                    yield {"text": text, "part": path}
            elif "/embeddings/" in path or "/charts/" in path or path.endswith("vbaProject.bin"):
                yield {"gap": "embedded_office_object", "part": path}
        if not found:
            yield {"gap": "no_office_text", "part": "file"}


def clip(data, kind, fmt):
    import av

    # Only allow the given container over the supplied BytesIO. Disallow
    # secondary protocols (e.g. external MOV references) and playlists.
    with av.open(io.BytesIO(data), format=fmt, options={"protocol_whitelist": "none"}) as src:
        if not src.streams.video and not src.streams.audio:
            raise ValueError("no media")
        if len(data) <= (MEDIA_CHARS - 64) * 3 // 4:
            yield inline(kind, data, "file")
            return
        resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
        audio = bytearray()
        start = 0
        next_frame = 0
        # Spread the available previews across the recording instead of
        # exhausting the attachment budget on the first few full-resolution frames.
        interval = max(1, (src.duration or 0) / av.time_base / 40)
        if src.streams.video:
            yield {"gap": "sampled_video", "part": "file"}
        if src.streams.audio:
            audio_stream = src.streams.audio[0]
            if audio_stream.rate != 16000 or audio_stream.channels != 1:
                yield {"gap": "resampled_audio", "part": "file"}
        if len(src.streams.audio) > 1 or len(src.streams.video) > 1 or src.streams.subtitles:
            yield {"gap": "secondary_streams", "part": "file"}

        def segments(frame):
            nonlocal start
            for chunk in resampler.resample(frame):
                audio.extend(bytes(chunk.planes[0])[: chunk.samples * 2])
            while len(audio) >= AUDIO_SEGMENT or (frame is None and audio):
                pcm = audio[:AUDIO_SEGMENT]
                del audio[:AUDIO_SEGMENT]
                buf = io.BytesIO()
                with wave.open(buf, "wb") as w:
                    w.setparams((1, 2, 16000, 0, "NONE", ""))
                    w.writeframes(pcm)
                yield inline("audio/wav", buf.getvalue(), f"audio {start}s")
                start += len(pcm) / 32000

        for frame in src.decode(*src.streams.audio[:1], *src.streams.video[:1]):
            if isinstance(frame, av.VideoFrame):
                if frame.time is None or frame.time >= next_frame:
                    image = frame.to_image()
                    for limit in (1440, 960, 640, 320):
                        image.thumbnail((limit, limit))
                        buf = io.BytesIO()
                        image.save(buf, format="JPEG", quality=90)
                        if buf.tell() <= 250000:
                            break
                    yield inline("image/jpeg", buf.getvalue(), f"frame {frame.time}s")
                    next_frame = (frame.time or next_frame) + interval
            else:
                yield from segments(frame)
        yield from segments(None)


def parts(kind, ext, data):
    if kind in ("", "application/octet-stream"):
        import mimetypes

        kind = mimetypes.guess_type("file" + ext, strict=False)[0] or kind
        if data.startswith((b"\x89PNG", b"\xff\xd8\xff", b"GIF8")):
            kind = "image/unknown"
    if kind in ("audio/x-wav", "audio/x-m4a"):
        kind = kind.replace("/x-", "/")
    major, _, subtype = kind.partition("/")
    if kind == "application/pdf" or ext == ".pdf" or data.startswith(b"%PDF-"):
        yield from pdf(data)
    elif (major == "image" and subtype != "svg+xml") or ext in IMAGE_EXT:
        yield from pictures(data, "image")
    elif ext in {".docx", ".xlsx", ".pptx"} or "officedocument" in subtype:
        yield {"part": "file", "gap": "office_layout_not_rendered"}
        yield from office(data)
    elif major in ("video", "audio") and (
        fmt := (VIDEO if major == "video" else AUDIO).get(subtype)
    ):
        yield from clip(data, kind, fmt)
    elif (
        major == "text"
        or subtype.endswith(("+json", "+xml"))
        or subtype in {"json", "xml", "javascript", "sql", "x-ndjson", "yaml", "toml"}
        or ext in TEXT_EXT
    ):
        if major == "image":
            yield {"part": "file", "gap": "source_without_render"}
        try:
            encoding = "utf-16" if data.startswith((b"\xfe\xff", b"\xff\xfe")) else "utf-8-sig"
            text = data.decode(encoding)
            if text.strip() and "\x00" not in text:
                yield {"part": "file", "text": text}
                return
        except UnicodeError:
            pass
        yield {"part": "file", "gap": "invalid_text"}
    else:
        yield {"part": "file", "gap": "unsupported_attachment"}


if __name__ == "__main__":
    resource.setrlimit(resource.RLIMIT_CPU, (16, 16))
    if sys.platform == "linux":
        resource.setrlimit(resource.RLIMIT_AS, (768 << 20, 768 << 20))
    count = size = 0
    for item in parts(*sys.argv[1:], sys.stdin.buffer.read(MAX_INPUT + 1)):
        line = json.dumps(item, ensure_ascii=False).encode("utf-8")
        size += len(line)
        count += 1
        if size > MAX_OUTPUT or count > MAX_ITEMS:
            print('{"part":"file","gap":"attachment_output_limit"}')
            break
        sys.stdout.buffer.write(line + b"\n")
    if not count:
        print('{"part":"file","gap":"no_content"}')
