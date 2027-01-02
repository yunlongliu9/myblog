"""Classify links and read public pages. No user cookies or arbitrary redirects."""

import json
import re
import socket
from ipaddress import ip_address
from pathlib import Path
from urllib.parse import parse_qs, urljoin, urlsplit, urlunsplit

import requests
import urllib3
from bs4 import BeautifulSoup

from reader import (
    IMAGES,
    MAX_FILE,
    MEDIA,
    OFFICE,
    SUBS,
    TEXT,
    ReaderError,
    captions,
    read_file,
    result,
    transcribe,
)

PAGE_LIMIT = 6 * 1024 * 1024
HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; StudyShelf/1.0)",
    "Accept-Encoding": "identity",
    "Accept-Language": "zh-CN, en;q=0.8, de;q=0.7",
}
BLOCKED = "平台未返回可读内容，可能需要登录。可从浏览器插件带入选中文字，或在下方补充。"
NO_CAPTIONS = "未获取到公开字幕。可以在下方补充字幕或上传你有权使用的音视频。"


def domain(host, *names):
    return any(host == name or host.endswith("." + name) for name in names)


def checked_url(raw):
    try:
        parts = urlsplit(raw)
        host = (parts.hostname or "").rstrip(".").encode("idna").decode("ascii").lower()
        if (
            len(raw) > 8192
            or not re.fullmatch(r"[a-z0-9.-]+", host)
            or re.search(r"[\s\\\x00-\x1f\x7f]", raw)
            or parts.username is not None
            or parts.scheme not in ("https", "http")
            or parts.port is not None
            and parts.port != (443 if parts.scheme == "https" else 80)
            or "." not in host
            or domain(host, "local", "localhost", "internal", "home.arpa")
        ):
            raise ValueError
        if re.fullmatch("[0-9.]+", host) and not public_ip(host):
            raise ValueError
    except (ValueError, UnicodeError):
        raise ReaderError("请粘贴完整的公开 HTTP 或 HTTPS 链接。") from None
    return urlunsplit((parts.scheme, host, parts.path or "/", parts.query, parts.fragment))


def share_link(value):
    """Also accept mobile share sheets containing prose and a single URL."""
    matches = re.findall(r"https?://[^\s<>「」【】]+", value.strip(), re.IGNORECASE)
    if len(matches) != 1:
        raise ReaderError("每次请粘贴一个链接，可包含分享文案。")
    return checked_url(matches[0].rstrip("，。！、；”）】"))


def public_ip(value):
    ip = ip_address(value)
    return (
        ip.is_global
        and not ip.is_multicast
        and not ip.is_reserved
        and not getattr(ip, "ipv4_mapped", None)
        and not getattr(ip, "sixtofour", None)
    )


def pinned_get(url, limit):
    """Resolve once per hop, reject mixed answers and connect to the validated IP."""
    parsed = urlsplit(checked_url(url))
    host = parsed.hostname
    secure = parsed.scheme == "https"
    entries = socket.getaddrinfo(host, 443 if secure else 80, type=socket.SOCK_STREAM)
    addresses = sorted({entry[4][0] for entry in entries}, key=lambda addr: ":" in addr)
    if not addresses or not all(public_ip(ip) for ip in addresses):
        raise ReaderError("出于隐私保护，无法读取该网络地址。")
    pool = (
        urllib3.HTTPSConnectionPool(addresses[0], server_hostname=host, assert_hostname=host)
        if secure
        else urllib3.HTTPConnectionPool(addresses[0])
    )
    path = urlunsplit(("", "", parsed.path, parsed.query, ""))
    with pool:
        with pool.urlopen(
            "GET",
            path,
            redirect=False,
            retries=False,
            headers={**HEADERS, "Host": host},
            preload_content=False,
            timeout=urllib3.Timeout(connect=6, read=12),
        ) as response:
            if response.status in (301, 302, 303, 307, 308) and response.headers.get("Location"):
                return checked_url(urljoin(url, response.headers["Location"])), None, None
            if response.status != 200:
                raise ReaderError(BLOCKED)
            mime = response.headers.get("Content-Type", "").split(";")[0].lower()
            size = min(PAGE_LIMIT, limit) if "html" in mime else limit
            data = response.read(size + 1)
            if len(data) > size:
                raise ReaderError("远端内容过大，请改用本地文件。")
            return None, data, mime


def download(url, limit=PAGE_LIMIT):
    for _ in range(6):
        redirect, data, mime = pinned_get(url, limit)
        if not redirect:
            return url, data, mime
        url = redirect
    raise ReaderError("此链接的跳转次数过多，请粘贴最终网址。")


def classify(url="", filename=""):
    if filename:
        ext = Path(filename).suffix.lower()
        if ext in MEDIA | SUBS:
            return "media", "音视频与字幕"
        return "file", ext[1:].upper()[:12] or "文件"
    u = urlsplit(url)
    h = u.hostname or ""
    if domain(h, "youtu.be", "youtube.com", "youtube-nocookie.com"):
        return "world", "YouTube"
    if domain(h, "bilibili.com", "b23.tv", "bili2233.cn"):
        return "china", "哔哩哔哩"
    if domain(h, "channels.weixin.qq.com", "channels.wechat.com") or (
        domain(h, "weixin.qq.com") and u.path.startswith("/sph/")
    ):
        return "china", "微信视频号"
    if domain(h, "xiaohongshu.com", "xhslink.com", "xhslink.cn", "rednote.com"):
        return "note", "小红书"
    if domain(h, "douyin.com", "kuaishou.com"):
        return "china", "抖音" if domain(h, "douyin.com") else "快手"
    if domain(h, "vimeo.com", "tiktok.com"):
        return "world", "Vimeo" if domain(h, "vimeo.com") else "TikTok"
    if domain(h, "x.com", "twitter.com"):
        return "article", "X"
    if domain(h, "zhihu.com"):
        return "article", "知乎"
    if h == "mp.weixin.qq.com":
        return "article", "微信公众号"
    ext = Path(u.path).suffix.lower()
    if ext in MEDIA | SUBS | OFFICE | TEXT | IMAGES | {".pdf"}:
        return classify(filename=u.path)
    return "article", h.removeprefix("www.")


def language_order(code):
    normal = code.lower().removeprefix("ai-")
    if normal in ("zh-cn", "zh-hans"):
        return -1
    base = normal.split("-")[0]
    return {"zh": 0, "en": 1, "de": 2}.get(base, 3)


class YouTubeSession(requests.Session):
    def send(self, request, **kwargs):
        url = urlsplit(request.url)
        if url.scheme != "https" or not domain(
            url.hostname or "", "youtube.com", "youtube-nocookie.com"
        ):
            raise ReaderError(NO_CAPTIONS)
        kwargs["timeout"] = (6, 15)
        return super().send(request, **kwargs)


def youtube(url, language=""):
    from youtube_transcript_api import (
        YouTubeTranscriptApi,
        YouTubeTranscriptApiException,
    )

    u = urlsplit(url)
    video = parse_qs(u.query).get("v", [""])[0]
    if domain(u.hostname, "youtu.be"):
        video = u.path.strip("/")
    elif match := re.match(r"/(?:shorts|embed|live)/([^/]+)", u.path):
        video = match[1]
    if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video):
        raise ReaderError("请使用 YouTube 单个视频、Shorts 或直播回放链接。")
    watch = "https://www.youtube.com/watch?v=" + video
    with YouTubeSession() as session:
        try:
            tracks = sorted(
                YouTubeTranscriptApi(http_client=session).list(video),
                key=lambda t: (
                    t.language_code != language,
                    language_order(t.language_code),
                    t.is_generated,
                ),
            )
            if not tracks or language and tracks[0].language_code != language:
                raise ReaderError(NO_CAPTIONS)
            track = tracks[0]
            text = captions((s.start, s.text) for s in track.fetch())
        except (YouTubeTranscriptApiException, requests.RequestException, ValueError):
            raise ReaderError(NO_CAPTIONS) from None
        title = ""
        try:
            title = (
                session.get(
                    "https://www.youtube.com/oembed", params={"url": watch, "format": "json"}
                )
                .json()
                .get("title", "")
            )
        except (ValueError, requests.RequestException, ReaderError):
            pass
    return result(
        text,
        "YouTube · " + ("自动字幕" if track.is_generated else "字幕"),
        title=title,
        timed=True,
        jump=watch,
        language=track.language_code,
        languages=list(dict.fromkeys(t.language_code for t in tracks)),
    )


def bili_json(endpoint, params):
    r = requests.get(
        "https://api.bilibili.com" + endpoint,
        params=params,
        headers={**HEADERS, "Referer": "https://www.bilibili.com/"},
        timeout=(5, 12),
        allow_redirects=False,
    )
    if r.status_code != 200:
        raise ReaderError(NO_CAPTIONS)
    return r.json().get("data") or {}


def bilibili(url, language=""):
    u = urlsplit(url)
    if domain(u.hostname, "b23.tv", "bili2233.cn"):
        url, _, _ = download(url)
        u = urlsplit(url)
    match = re.search(r"/(BV[0-9A-Za-z]{10}|av\d+)(?:/|$)", u.path)
    if not match or not domain(u.hostname, "bilibili.com"):
        raise ReaderError("请使用 B 站单个视频的 BV、av 或 b23.tv 分享链接。")
    video = match[1]
    identity = {"bvid": video} if video.startswith("BV") else {"aid": video[2:]}
    p = int(parse_qs(u.query).get("p", ["1"])[0])
    info = bili_json("/x/web-interface/view", identity)
    if p < 1 or p > len(info.get("pages", [])):
        raise ReaderError(NO_CAPTIONS)
    page = info["pages"][p - 1]
    player = bili_json("/x/player/v2", {**identity, "cid": page["cid"]})
    tracks = player.get("subtitle", {}).get("subtitles") or []
    if not tracks and p == 1:
        tracks = info.get("subtitle", {}).get("list") or []
    tracks = sorted(
        (s for s in tracks if s.get("subtitle_url") and s.get("lan")),
        key=lambda s: (s["lan"] != language, language_order(s["lan"]), s["lan"].startswith("ai-")),
    )
    if not tracks or language and language != tracks[0]["lan"]:
        raise ReaderError(NO_CAPTIONS)
    sub = checked_url(urljoin("https://www.bilibili.com/", tracks[0]["subtitle_url"]))
    if not domain(urlsplit(sub).hostname, "hdslb.com", "bilibili.com", "bilivideo.com"):
        raise ReaderError(NO_CAPTIONS)
    _, data, _ = download(sub)
    text = captions((row["from"], row["content"]) for row in json.loads(data)["body"])
    return result(
        text,
        "哔哩哔哩 · CC 字幕",
        title=info.get("title", ""),
        jump=f"https://www.bilibili.com/video/{video}/?p={p}",
        timed=True,
        language=tracks[0]["lan"],
        languages=[s["lan"] for s in tracks],
    )


def x_post(url):
    m = re.search(r"/status(?:es)?/(\d+)", urlsplit(url).path)
    if not m:
        raise ReaderError("请粘贴单篇 X 帖子的链接，或带入选中的正文。")
    post = "https://twitter.com/i/status/" + m[1]
    r = requests.get(
        "https://publish.x.com/oembed?url=" + post, allow_redirects=False, timeout=(6, 12)
    )
    body = r.json() if r.status_code == 200 else {}
    p = BeautifulSoup(body.get("html", ""), "html.parser").select_one("blockquote p")
    if not p:
        raise ReaderError(BLOCKED)
    text = p.get_text(" ", strip=True)
    return result(
        text,
        "X · oEmbed",
        title=body.get("author_name", "X") + " · " + text[:54],
        notice="仅含公开嵌入内容。长帖或串文可用选中正文补全。",
    )


def webpage(url, data, site, group):
    import trafilatura

    soup = BeautifulSoup(data, "html.parser")
    title = soup.title.get_text(strip=True) if soup.title else ""

    def meta(key):
        node = soup.find("meta", property=key) or soup.find("meta", attrs={"name": key})
        return (node.get("content") or "").strip() if node else ""

    title = meta("og:title") or title
    if re.search(
        r"安全验证|请先登录|访问验证|验证码|登录 - 知乎|Just a moment|访问受限|登录后查看",
        title,
        re.IGNORECASE,
    ):
        raise ReaderError(BLOCKED)
    video = soup.select_one("video[src], video source[src]")
    media = (
        meta("og:video:secure_url")
        or meta("og:video:url")
        or meta("og:video")
        or (video.get("src") if video else "")
    )
    if group in {"china", "world", "note"}:
        if media:
            target = checked_url(urljoin(url, media))
            _, blob, mime = download(target, MAX_FILE)
            if mime.startswith(("audio/", "video/")):
                return {**transcribe(blob), "title": title, "video": True}
        if group != "note" or soup.video or "video" in meta("og:type"):
            raise ReaderError(NO_CAPTIONS)
    selector = {
        "知乎": ".Post-RichText, .RichContent-inner, .RichText",
        "小红书": "#detail-desc, .note-content, .desc",
        "微信公众号": "#js_content",
    }.get(site)
    node = soup.select_one(selector) if selector else None
    text = node.get_text("\n", strip=True) if node else ""
    if text:
        return result(text, site + " · 正文", title=title)
    if site == "小红书":
        desc = meta("og:description") or meta("description")
        if not desc or "小红书是一个" in desc:
            raise ReaderError(BLOCKED)
        return result(
            desc,
            "小红书 · 公开简介",
            title=title,
            notice="网页仅提供简介，可能不完整。可补充笔记正文、截图或音视频。",
        )
    text = trafilatura.extract(data, include_comments=False, include_tables=True) or ""
    if len(text) < 35 or re.search(
        r"请登录后查看|登录后继续|请完成安全验证|enable javascript", text[:240], re.IGNORECASE
    ):
        raise ReaderError(BLOCKED)
    return result(text, "Trafilatura · 网页正文", title=title)


def read_url(url, language=""):
    url = checked_url(url)
    group, site = classify(url)
    if site == "YouTube":
        return youtube(url, language)
    if site == "哔哩哔哩":
        return bilibili(url, language)
    if site == "X":
        return x_post(url)
    final, data, mime = download(url, MAX_FILE)
    if mime == "application/pdf" or data.startswith(b"%PDF-"):
        return read_file("source.pdf", data)
    if mime.startswith(("audio/", "video/")):
        return transcribe(data)
    if group in {"file", "media"} and "html" not in mime:
        return read_file(urlsplit(url).path, data)
    if mime == "text/plain":
        return read_file("source.txt", data)
    return webpage(final, data, site, group)
