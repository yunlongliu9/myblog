"""Local readers. Only the transcription model is fetched, never the input file."""

import re
import subprocess
from collections import Counter
from html import unescape
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

MAX_FILE = 80 * 1024 * 1024
MAX_TEXT = 2_000_000
MEDIA = {".mp3", ".mp4", ".wav", ".m4a", ".webm", ".mkv", ".aac", ".flac", ".ogg", ".mov", ".opus"}
TEXT = {".txt", ".md", ".markdown", ".csv", ".log", ".json", ".tsv", ".srt", ".vtt"}
IMAGES = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".webp", ".bmp"}
OFFICE = {".docx", ".pptx", ".xlsx"}
SUBS = {".srt", ".vtt"}


class ReaderError(Exception):
    """Only these curated messages may be displayed to a user."""


def stamp(seconds):
    n = int(float(seconds))
    return f"[{n // 3600:02}:{n // 60 % 60:02}:{n % 60:02}]"


def captions(lines):
    out = []
    for seconds, text in lines:
        text = " ".join(unescape(text).split())
        if text:
            out.append(stamp(seconds) + " " + text)
    if not out:
        raise ReaderError("没有找到可读的字幕。可补充 SRT、VTT 或音视频。")
    return "\n".join(out)


def subtitles(text):
    blocks = re.split(r"\n[ \t]*\n+", text.replace("\r\n", "\n").replace("\r", "\n"))
    lines = []
    for block in blocks:
        match = re.search(r"(?m)^\s*(?:(\d+):)?(\d{1,2}):(\d{2})(?:[,.]\d+)?\s*-->[^\n]*\n", block)
        if match:
            h, m, s = match.groups()
            lines.append(
                (
                    3600 * int(h or 0) + 60 * int(m) + int(s),
                    re.sub(r"<[^>]*>", "", block[match.end() :]),
                )
            )
    return captions(lines)


def transcript_sentences(text):
    """Keep the first cue time when a sentence spans several subtitle lines."""
    buffer = ""
    for line in text.splitlines():
        match = re.match(r"(\[\d+:\d+:\d+\])\s*(.*)", line)
        if not match:
            continue
        at, content = match.groups()
        for piece in re.split(r"(?<=[。！？])|(?<=[.!?])\s+", content):
            if not piece.strip():
                continue
            if buffer and len(buffer) + len(piece) > 205:
                yield buffer + "…"
                buffer = ""
            buffer = (buffer or at) + " " + piece.strip()
            if re.search(r"[.!?。！？][”’\"]?$", buffer):
                yield buffer
                buffer = ""
    if buffer:
        yield buffer


def highlights(text, timed=False):
    """Choose representative sentences, in reading order. Never invent a summary."""
    sample = text[:250000]
    sentences = (
        transcript_sentences(sample)
        if timed
        else re.split(r"(?<=[。！？])|(?<=[.!?])\s+|\n+", sample)
    )
    sentences = list(dict.fromkeys(s.strip() for s in sentences if len(s.strip()) >= 8))[:4000]
    if not sentences:
        return [text[:220]]

    def terms(sentence):
        lower = re.sub(r"^\[\d+:\d+:\d+\]\s*", "", sentence.lower())
        words = re.findall(r"[a-zäöüß]{4,}", lower)
        for group in re.findall(r"[\u3400-\u9fff]+", lower):
            words.extend(group[i : i + 2] for i in range(len(group) - 1))
        return set(words)

    tokens = [terms(s) for s in sentences]
    counts = Counter(t for ts in tokens for t in ts)
    chosen, used = [], set()
    for _ in range(min(4, len(sentences))):

        def score(i):
            unseen = tokens[i] - used
            weight = sum(min(counts[t], 16) for t in unseen)
            return weight / (1 + len(tokens[i])) ** 0.65 + 1 / (1 + i)

        best = max((i for i in range(len(sentences)) if i not in chosen), key=score)
        chosen.append(best)
        used.update(tokens[best])
    return [sentences[i][:220] + ("…" if len(sentences[i]) > 220 else "") for i in sorted(chosen)]


def result(text, provider, *, title="", **details):
    text = text.replace("\x00", "").strip()
    if not text:
        raise ReaderError("没有读到有效内容，请补充正文或字幕。")
    if len(text) > MAX_TEXT:
        raise ReaderError("正文超过 200 万字，请分开导入，原件仍可下载。")
    return {
        "text": text,
        "highlights": highlights(text, details.get("timed", False)),
        "provider": provider,
        "title": " ".join(title.split())[:180],
        **details,
    }


def office(data, suffix):
    from defusedxml.ElementTree import fromstring

    with ZipFile(BytesIO(data)) as archive:
        if sum(i.file_size for i in archive.infolist()) > MAX_FILE:
            raise ReaderError("文档展开后超过 80 MiB，请分开导入。")

        def xml(path):
            return fromstring(archive.read(path))

        def paragraph(el):
            return "".join(n.text or "" for n in el.iterfind(".//{*}t"))

        if suffix == ".docx":
            return "\n".join(paragraph(p) for p in xml("word/document.xml").iterfind(".//{*}p"))
        out = []
        if suffix == ".pptx":
            pattern = r"ppt/slides/slide(\d+)\.xml"
            label = "幻灯片"
        else:
            pattern = r"xl/worksheets/sheet(\d+)\.xml"
            label = "工作表"
            shared = (
                [paragraph(x) for x in xml("xl/sharedStrings.xml")]
                if "xl/sharedStrings.xml" in archive.namelist()
                else []
            )
        parts = [(int(m[1]), k) for k in archive.namelist() if (m := re.fullmatch(pattern, k))]
        for n, path in sorted(parts):
            out.append(f"〔{label} {n}〕")
            doc = xml(path)
            if suffix == ".pptx":
                out.extend(paragraph(p) for p in doc.iterfind(".//{*}p"))
            else:
                for row in doc.iterfind(".//{*}row"):
                    values = []
                    for cell in row:
                        value = cell.findtext("{*}v") or paragraph(cell)
                        values.append(
                            shared[int(value)] if cell.get("t") == "s" and value else value
                        )
                    out.append("\t".join(values))
        return "\n".join(out)


def ocr(data):
    proc = subprocess.run(
        ["tesseract", "stdin", "stdout", "-l", "chi_sim+eng+deu"],
        input=data,
        capture_output=True,
        timeout=50,
        check=False,
    )
    if proc.returncode:
        raise ReaderError("图片文字识别失败，请使用清晰的截图或粘贴文字。")
    return proc.stdout.decode("utf-8").strip()


def pdf(data):
    from pypdf import PdfReader

    reader = PdfReader(BytesIO(data))
    if reader.is_encrypted:
        raise ReaderError("PDF 已加密，请提供可读取的版本。")
    pages, scans, missed = [], 0, []
    for i, page in enumerate(reader.pages, 1):
        content = (page.extract_text() or "").strip()
        # Render at most 25 scanned pages per job. Always disclose gaps.
        if scans < 25 and len(content) < 10 and "/XObject" in page.get("/Resources", {}):
            scans += 1
            img = subprocess.run(
                [
                    "pdftoppm",
                    "-scale-to",
                    "1800",
                    "-png",
                    "-f",
                    str(i),
                    "-l",
                    str(i),
                    "-singlefile",
                    "-",
                ],
                input=data,
                capture_output=True,
                timeout=25,
                check=False,
            )
            if img.stdout:
                content = ocr(img.stdout) or content
        if not content:
            missed.append(str(i))
        else:
            pages.append(f"〔第 {i} 页〕\n{content}")
    if not pages:
        raise ReaderError("PDF 里没有读到文字，请补充清晰截图或粘贴正文。")
    note = "未提取到文字的页码为 " + "、".join(missed) if missed else ""
    return result("\n\n".join(pages), "pypdf" + (" + Tesseract" if scans else ""), notice=note)


def transcribe(data):
    import av
    import numpy as np
    from faster_whisper import WhisperModel

    # File-like input only. Reject playlists and external media references.
    options = {
        "protocol_whitelist": "pipe",
        "format_whitelist": "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,wav,flac,ogg,mp3,aac",
    }
    pcm = BytesIO()
    resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
    with av.open(BytesIO(data), options=options) as stream:
        if not stream.streams.audio:
            raise ReaderError("这个文件没有音轨，请补充字幕。")
        for frame in stream.decode(audio=0):
            for part in resampler.resample(frame):
                pcm.write(part.to_ndarray().tobytes())
            if pcm.tell() > 2 * 3600 * 32000:
                raise ReaderError("音频超过 2 小时，请分段后上传。")
        for part in resampler.resample(None):
            pcm.write(part.to_ndarray().tobytes())
    audio = np.frombuffer(pcm.getbuffer(), dtype=np.int16).astype(np.float32) / 32768
    if not len(audio):
        raise ReaderError("没有可转写的音频。")
    model = WhisperModel("base", device="cpu", compute_type="int8", cpu_threads=2)
    segments, info = model.transcribe(audio, beam_size=3, vad_filter=True)
    text = captions((s.start, s.text) for s in segments)
    return result(text, "faster-whisper · " + info.language, timed=True)


def read_file(name, data):
    suffix = Path(name).suffix.lower()
    if suffix in MEDIA:
        return transcribe(data)
    if suffix in IMAGES:
        return result(ocr(data), "Tesseract · 图片文字")
    if suffix in OFFICE:
        return result(office(data, suffix), suffix[1:].upper() + " · 正文")
    if suffix == ".pdf" or data.startswith(b"%PDF-"):
        return pdf(data)
    if suffix in TEXT:
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = data.decode("gb18030")
        if suffix in SUBS:
            return result(subtitles(text), suffix[1:].upper() + " · 字幕", timed=True)
        return result(text, "原文")
    raise ReaderError("已保存原件。此格式可下载后在 ChatGPT 中添加，也可在此补充正文。")
