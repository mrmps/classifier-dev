"""Directory discovery and size-limited media inputs."""
from __future__ import annotations

import base64
import io
import math
import os
import shutil
import stat
import subprocess
import tempfile
from pathlib import Path
from typing import BinaryIO, Generator, Optional

# Leave room for the data URL header, base64 expansion, question and labels.
_MAX_BYTES = 665_000
_MIME = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
    ".png": "image/png", ".gif": "image/gif", ".bmp": "image/bmp",
    ".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4",
    ".aac": "audio/aac", ".ogg": "audio/ogg", ".opus": "audio/opus",
    ".flac": "audio/flac", ".aif": "audio/aiff", ".aiff": "audio/aiff",
    ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
    ".mkv": "video/x-matroska", ".avi": "video/x-msvideo",
}
_CONVERT = {".mov", ".mkv", ".avi", ".aif", ".aiff", ".bmp"}
# Reject playlists, redirects and network sources even if disguised as media.
_INPUT = ["-v", "error", "-protocol_whitelist", "file", "-format_whitelist",
          "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mp3,wav,aac,aiff,flac,ogg,"
          "png_pipe,jpeg_pipe,bmp_pipe,webp_pipe,gif,apng"]


def _plain_directory(path: Path) -> bool:
    info = path.lstat()
    return stat.S_ISDIR(info.st_mode) and not (
        getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
    )


def _check_parents(root: Path, parent: Path, original: os.stat_result) -> None:
    if not os.path.samestat(root.lstat(), original):
        raise OSError("Directory changed")
    while True:
        if not _plain_directory(parent):
            raise OSError("Directory replaced with link")
        if parent == root:
            return
        parent = parent.parent


def _raise_walk_error(error: OSError) -> None:
    raise error


def files(root: Path, recursive: bool) -> Generator[tuple[Path, Optional[BinaryIO]], None, None]:
    """Pin each file at discovery. The receiving worker owns the open stream."""
    original = root.lstat()
    if hasattr(os, "fwalk"):
        walk = os.fwalk(root, follow_symlinks=False, onerror=_raise_walk_error)
    else:
        # Windows has no dir_fd. Check for junctions and revalidate after opening.
        walk = ((base, dirs, names, None) for base, dirs, names in os.walk(root, onerror=_raise_walk_error))
    for base, dirs, names, fd in walk:
        parent = Path(base)
        if fd is None:
            _check_parents(root, parent, original)
        elif parent == root and not os.path.samestat(os.fstat(fd), original):
            raise OSError("Directory changed")
        dirs[:] = [d for d in dirs if recursive and not d.startswith(".")
                   and (fd is not None or _plain_directory(parent / d))]
        for name in names:
            path = parent / name
            if name.startswith(".") or path.suffix.lower() not in _MIME:
                continue
            source = None
            try:
                candidate = path if fd is None else name
                info = os.stat(candidate, dir_fd=fd, follow_symlinks=False)
                if (not stat.S_ISREG(info.st_mode)
                        or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
                    continue
                if fd is None:
                    _check_parents(root, parent, original)
                    source = path.open("rb")
                    _check_parents(root, parent, original)
                else:
                    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
                    source = os.fdopen(os.open(name, flags, dir_fd=fd), "rb")
                if not os.path.samestat(info, os.fstat(source.fileno())):
                    raise OSError("File changed")
            except OSError:
                if source is not None:
                    source.close()
                source = None
            yield path, source


def _duration(path: Path) -> float:
    raw = subprocess.check_output(
        ["ffprobe", *_INPUT, "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        stderr=subprocess.DEVNULL, timeout=30,
    )
    value = float(raw)
    if not math.isfinite(value) or value <= 0:
        raise ValueError("Unknown duration")
    return value


def _convert(path: Path, kind: str, out: Path) -> Path:
    duration = None
    if kind == "image":
        # Decode a second frame to avoid silently flattening an animation.
        target = out / "%d.jpg"
        options = ["-frames:v", "2", "-vf", "scale=w='min(iw,1280)':h='min(ih,1280)':force_original_aspect_ratio=decrease", "-q:v", "4"]
        if path.suffix.lower() == ".gif":
            options += ["-fps_mode", "passthrough"]
    else:
        duration = _duration(path)
        kbps = int(4_600 / duration)
        if kind == "audio":
            if kbps < 24:
                raise ValueError("Audio too long")
            target = out / "clip.mp3"
            options = ["-map", "0:a:0", "-ac", "1", "-c:a", "libmp3lame", "-b:a", f"{min(96, kbps)}k"]
        else:
            if kbps < 112:
                raise ValueError("Video too long")
            target = out / "clip.mp4"
            options = [
                "-map", "0:v:0", "-map", "0:a:0?", "-vf", "fps=4,scale='trunc(min(iw,640)/2)*2':-2",
                "-pix_fmt", "yuv420p", "-c:v", "libx264", "-b:v", f"{min(1200, kbps - 32)}k",
                "-ac", "1", "-c:a", "aac", "-b:a", "32k",
            ]
    # Some FFmpeg versions detect JPEGs as image sequences.
    demuxer = ["-f", "jpeg_pipe"] if path.suffix.lower() in {".jpeg", ".jpg"} else []
    subprocess.run(
        ["ffmpeg", "-nostdin", "-xerror", *_INPUT, *demuxer, "-i", str(path), "-threads", "1",
         "-map_metadata", "-1", *options, str(target)],
        stderr=subprocess.DEVNULL, check=True, timeout=120,
    )
    if kind == "image":
        if (out / "2.jpg").exists():
            raise ValueError("Animated image exceeds the size limit")
        return out / "1.jpg"
    if duration and _duration(target) < duration - 0.5:
        raise ValueError("Incomplete conversion")
    return target


def file_url(source: BinaryIO) -> str:
    """Read an open media file without reopening its path or taking ownership."""
    name = getattr(source, "name", None)
    if not isinstance(name, (str, Path)) or Path(name).suffix.lower() not in _MIME:
        raise ValueError("Supply an open binary media file with a supported extension")
    if isinstance(source, io.TextIOBase) or not source.readable() or not stat.S_ISREG(os.fstat(source.fileno()).st_mode):
        raise ValueError("Open a regular media file in binary mode")
    return encode(Path(name), source)[1]


def encode(path: Path, source: BinaryIO) -> tuple[str, str, bool]:
    suffix = path.suffix.lower()
    kind = _MIME[suffix].split("/")[0]
    converted = suffix in _CONVERT or os.fstat(source.fileno()).st_size > _MAX_BYTES
    if converted and suffix == ".pdf":
        raise ValueError("Split the PDF into smaller files before uploading")
    if converted:
        with tempfile.TemporaryDirectory() as tmp:
            # Never give ffprobe or ffmpeg a path from the mutable input tree.
            path = Path(tmp) / ("source" + suffix)
            with path.open("xb") as copy:
                shutil.copyfileobj(source, copy)
            try:
                path = _convert(path, kind, Path(tmp))
            except FileNotFoundError:
                raise ValueError("Install ffmpeg and ffprobe to convert this file") from None
            with path.open("rb") as f:
                data = f.read(_MAX_BYTES + 1)
    else:
        data = source.read(_MAX_BYTES + 1)
    if not data or len(data) > _MAX_BYTES:
        raise ValueError("File is empty or too large; split large inputs before classification")
    return ("images" if kind == "image" else "media",
            f"data:{_MIME[path.suffix.lower()]};base64," + base64.b64encode(data).decode("ascii"),
            converted)
