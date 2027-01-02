"""Public discovery sources. Only listed hosts may supply file bytes."""

import re
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from urllib.parse import urljoin, urlsplit

import requests
from bs4 import BeautifulSoup
from defusedxml.ElementTree import fromstring

AGENT, TRACE = "agent", "trace"
QUERIES = {
    AGENT: (
        '(all:"agentic payments" OR all:"agent payments" OR all:"agentic commerce" '
        'OR all:"x402" OR all:"agent governance" OR all:"agent identity" '
        'OR all:"agent authorization" OR all:"agent delegation" OR all:"agentic economy" '
        'OR all:"digital governance" OR all:"decentralized governance" '
        'OR all:"delegated authority" OR (ti:agent AND (ti:payment OR ti:governance '
        "OR ti:delegation OR ti:identity OR ti:authorization OR ti:accountability)))"
    ),
    TRACE: (
        '(all:"cognitive offloading" OR all:"cognitive augmentation" OR all:"learner modeling" '
        'OR all:"adaptive explanations" OR all:"cognitive autonomy" OR all:"cognitive forcing" '
        'OR all:"human cognitive" OR all:"critical thinking" OR all:"self-regulated learning" '
        'OR all:"metacognitive scaffolding" OR all:"AI tutoring" OR all:"knowledge tracing" '
        'OR all:"learning transfer" OR all:"overreliance on AI" OR all:"human-AI collaboration" OR all:"AI in education" OR all:"AI tutor" OR all:"misconception diagnosis" OR all:"cognitive scaffolding" OR all:"adaptive explanation")'
    ),
}
RULES = {
    AGENT: re.compile(
        r"\bx402\b|agent(ic|s)?[- ](payment|commerce|econom|governance|identity|authori[zs]ation|delegation)"
        r"|decentrali[sz]ed autonomous organi[sz]ation|LLM cooperation|\bDAO governance\b"
        r"|data sovereignty|digital identit|digital trust|digital wallet|gouvern(?:ement|ance).{0,30}\bIA\b|\bIA\b.{0,30}gouvernement"
        r"|(?:digital|decentrali[sz]ed|on.chain|blockchain) governance|payment agents?"
        r"|(?:\bagents?\b|agentic|multiagent).{0,80}(?:payment|commerce|governance|delegat|authori[sz]|accountability|identity|permission|wallet)"
        r"|(?:payment|commerce|governance|delegat|authori[sz]|identity|permission|wallet).{0,70}\bagent",
        re.I,
    ),
    TRACE: re.compile(
        r"cognitive (offload|augmentation|autonomy|forcing)|human cognitive (effort|augment|load)"
        r"|human.(?:AI|LLM) (?:collabora|interact)|augmenting human cognition|AI, help me think"
        r"|learner model|knowledge tracing|adaptive explanations?|metacogniti|critical thinking"
        r"|self.regulated learning|learning transfer\b|over.reliance on (?:AI|LLM)|overreliance on (?:AI|LLM)"
        r"|misconception diagnosis|cognitive scaffolding|mind wandering|AI tutor|intelligent tutoring|Socratic (?:dialog|tutor|AI)|AI (?:in education|literacy|writing feedback)"
        r"|(?:\bAI\b|LLMs?|ChatGPT|human.AI|language models?).{0,75}(?:student|learners?|misconception|scaffold|cognitive load|unaided|independent thinking|learning outcomes?|learning gains?|knowledge retention)"
        r"|(?:students?|learners?|misconception|scaffold|cognitive load|unaided|independent thinking|learning outcomes?|knowledge retention).{0,75}(?:\bAI\b|LLMs?|ChatGPT|language model)",
        re.I,
    ),
}


@dataclass(frozen=True)
class Source:
    key: str
    lab: str
    topic: str
    url: str
    kind: str = "news"


@dataclass
class Entry:
    title: str
    url: str
    detail: str = ""
    date: str = ""
    pdf: str = ""
    version: str = ""
    # Stable ID for a particular paper revision or a mutable news announcement.
    uid: str = ""


def catalog(year):
    api = "https://export.arxiv.org/api/query"
    hctl = "https://www.edu.sot.tum.de/en/hctl/"
    return [
        Source("ax-agent", "arXiv", AGENT, api, "papers"),
        Source("ax-trace", "arXiv", TRACE, api, "papers"),
        Source("tum", "TUM · HCTL", TRACE, hctl + "startseite/news/"),
        Source(
            "block",
            "TUM · Blockchain Research Cluster",
            AGENT,
            "https://blockchaincluster.net.cit.tum.de/news/",
        ),
        Source("mcml", "LMU / TUM · MCML", "", "https://mcml.ai/news/"),
        Source("fau", "FAU · FAUstairs", TRACE, "https://www.faustairs.fau.de/feed/"),
        Source("sri", "ETH Zürich · SRI", "", "https://www.sri.inf.ethz.ch/news/"),
        Source("c4dt", "EPFL · C4DT", AGENT, "https://c4dt.epfl.ch/feed/"),
        Source("epfl", "EPFL · ML4ED", TRACE, "https://www.epfl.ch/labs/ml4ed/92-2/news/"),
        *[
            Source(f"hctl-{y}", "TUM · HCTL", TRACE, hctl + f"publications/{y}/", "progress")
            for y in (year, year - 1)
        ],
        Source(
            "lmu",
            "LMU · Medieninformatik",
            TRACE,
            "https://www.medien.ifi.lmu.de/forschung/publikationen/",
            "progress",
        ),
        Source(
            "eth", "ETH Zürich · DISCO", AGENT, "https://disco.ethz.ch/publications", "progress"
        ),
        Source(
            "ml4ed",
            "EPFL · ML4ED",
            TRACE,
            "https://www.epfl.ch/labs/ml4ed/publications/",
            "progress",
        ),
        Source(
            "dedis",
            "EPFL · DEDIS",
            AGENT,
            "https://www.epfl.ch/labs/dedis/publications/",
            "progress",
        ),
    ]


PDF_HOSTS = {
    "arxiv.org",
    "www.medien.ifi.lmu.de",
    "tik-db.ee.ethz.ch",
    "infoscience.epfl.ch",
    "www.edu.sot.tum.de",
    "www.sri.inf.ethz.ch",
    "disco.ethz.ch",
}
ARXIV_ID = r"\d{4}\.\d{4,5}(?:v[1-9]\d*)?"
_last_arxiv = 0


def fetch(url, *, params=None, pdf=False):
    """Fixed endpoints and allowlisted HTTPS redirects, with bounded decompressed reads."""
    global _last_arxiv
    allowed = PDF_HOSTS if pdf else {urlsplit(url).hostname}
    if pdf and urlsplit(url).hostname == "infoscience.epfl.ch":
        allowed = allowed | {"cf002.cdn.4science.cloud"}
    limit = (64 if pdf else 8) * 1024**2
    for _ in range(4):
        u = urlsplit(url)
        if u.scheme != "https" or u.netloc not in allowed:
            raise ValueError("Unapproved source")
        if u.hostname in ("arxiv.org", "export.arxiv.org"):
            time.sleep(max(0, _last_arxiv + 3.2 - time.monotonic()))
            _last_arxiv = time.monotonic()
        with requests.get(
            url,
            params=params,
            timeout=(10, 40),
            stream=True,
            allow_redirects=False,
            headers={"User-Agent": "ResearchReader/1.0 (+https://yunlongliu.tech/research/)"},
        ) as r:
            if r.is_redirect:
                url, params = urljoin(r.url, r.headers["Location"]), None
                continue
            r.raise_for_status()
            body = bytearray()
            for chunk in r.iter_content(65536):
                if len(body) + len(chunk) > limit:
                    raise ValueError("Download too large")
                body.extend(chunk)
            return bytes(body)
    raise ValueError("Too many redirects")


def clean(value):
    return " ".join(value.split())


def arxiv(src, since, until):
    start = 0
    while True:
        root = fromstring(
            fetch(
                src.url,
                params=dict(
                    search_query=QUERIES[src.topic],
                    sortBy="lastUpdatedDate",
                    sortOrder="descending",
                    start=start,
                    max_results=100,
                ),
            )
        )
        total = int(root.findtext("{*}totalResults"))
        rows = root.findall("{*}entry")
        if int(root.findtext("{*}startIndex")) != start or not rows and start < total:
            raise ValueError("Incomplete arXiv page")
        passed = False
        for row in rows:
            ref = row.findtext("{*}id").rsplit("/", 1)[-1]
            if not re.fullmatch(ARXIV_ID, ref):
                raise ValueError("Unexpected arXiv record")
            stamp = datetime.fromisoformat(row.findtext("{*}updated"))
            if stamp < since:
                passed = True
                continue
            title, summary = (clean(row.findtext("{*}" + field)) for field in ("title", "summary"))
            if (
                src.topic == AGENT
                and re.search(r"agent.based model", title, re.I)
                and not re.search(r"payment|blockchain|LLM", title, re.I)
            ):
                continue
            if stamp > until or not RULES[src.topic].search(title + " " + summary):
                continue
            comment = row.findtext("{*}comment", "")
            if re.search(
                r"\bwithdrawn\b|\bwithdraw this (?:paper|manuscript)\b|wrong draft uploaded",
                comment,
                re.I,
            ):
                yield Entry(
                    title,
                    "https://arxiv.org/abs/" + ref,
                    clean(comment)[:240],
                    stamp.isoformat(),
                    version=ref,
                    uid=ref,
                )
                continue
            authors = [clean(a.text) for a in row.findall("{*}author/{*}name")]
            by = ", ".join(authors[:4]) + (" et al." if len(authors) > 4 else "")
            yield Entry(
                title,
                "https://arxiv.org/abs/" + ref,
                by,
                stamp.isoformat(),
                "https://arxiv.org/pdf/" + ref,
                ref,
                ref,
            )
        start += len(rows)
        if passed or start >= total:
            return
        if start >= 30000:
            raise ValueError("arXiv pagination limit")


def link(base, href):
    value = urljoin(base, href or "")
    u = urlsplit(value)
    return value if u.scheme in ("http", "https") and u.hostname and not u.username else base


def paper_file(node, base):
    for a in node.select("a[href]"):
        url = link(base, a["href"])
        u = urlsplit(url)
        if u.hostname == "arxiv.org" and re.fullmatch(r"/(?:abs|pdf)/" + ARXIV_ID, u.path):
            return "https://arxiv.org/pdf/" + u.path.split("/")[-1]
        if (
            u.scheme == "https"
            and u.netloc in PDF_HOSTS
            and (
                u.path.endswith(".pdf")
                or u.hostname == "tik-db.ee.ethz.ch"
                and "/file/" in u.path
                or u.hostname == "infoscience.epfl.ch"
                and u.path.endswith("/download")
            )
            and "slides" not in a.get_text().lower()
        ):
            return url
    return ""


def txt(node):
    return clean(node.get_text(" ", strip=True)) if node else ""


def first_link(node, base):
    a = node.select_one("a[href]")
    return link(base, a["href"]) if a else base


def parse_lab(src, raw):
    base, key = src.url, src.key
    if key in ("fau", "c4dt"):
        for item in fromstring(raw).findall("./channel/item"):
            date = (
                parsedate_to_datetime(item.findtext("pubDate")).astimezone(UTC).date().isoformat()
            )
            yield Entry(clean(item.findtext("title")), link(base, item.findtext("link")), date=date)
        return
    soup = BeautifulSoup(raw, "html.parser")
    if key == "tum":
        for h in soup.select("#content h3"):
            card = h.find_parent("div", class_="frame")
            if card and card.get("id") and "c-card" in card.get("class", []):
                title = txt(h)
                yield Entry(
                    title,
                    base + "#" + card["id"],
                    txt(card).removeprefix(title).strip()[:320],
                    date=txt(card.find_previous("h2"))[:4],
                    uid=card["id"],
                )
    elif key == "block":
        for row in soup.select("table tr"):
            cells = row.find_all("td")
            if len(cells) == 2 and re.fullmatch(r"\d{4}-\d\d-\d\d", txt(cells[0])):
                yield Entry(txt(cells[1]), first_link(cells[1], base), date=txt(cells[0]))
    elif key == "mcml":
        for h in soup.select(".card-title"):
            card = h.find_parent(class_="card")
            date = datetime.strptime(txt(card.select_one("p.gray")), "%d.%m.%Y").date()
            yield Entry(
                txt(h), first_link(card, base), txt(card.select_one(".bold")), date.isoformat()
            )
    elif key == "sri":
        for row in soup.select(".newspost-list > li"):
            content = row.select_one(".newspost-content")
            date = datetime.strptime(txt(row.select_one(".newspost-meta")), "%d.%m.%y").date()
            yield Entry(txt(content), first_link(content, base), date=date.isoformat())
    elif key == "epfl":
        for a in soup.select(".entry-content a.list-group-item[href]"):
            if a.time:
                yield Entry(
                    txt(a.select_one(".h5")), link(base, a["href"]), date=a.time["datetime"][:10]
                )
    elif key.startswith("hctl-"):
        for p in soup.select("#content p"):
            if p.strong:
                title = txt(p.strong)
                yield Entry(
                    title,
                    first_link(p, base),
                    txt(p).removeprefix(title).strip()[:220],
                    key[-4:],
                    paper_file(p, base),
                )
    elif key == "lmu":
        for a in soup.select('td b a[href*="detail?pub="]'):
            row = a.find_parent("tr")
            year = re.search(r"20\d\d", a["href"]) or re.search(r"20\d\d", txt(row.i))
            yield Entry(
                txt(a),
                link(base, a["href"]),
                txt(row.i)[:180],
                year[0] if year else "",
                paper_file(row, base),
            )
    elif key == "eth":
        for row in soup.select("ul.publications > li"):
            title = (
                clean(
                    "".join(
                        str(n.get_text() if hasattr(n, "get_text") else n)
                        for n in reversed(list(row.br.previous_siblings))
                    )
                )
                if row.br
                else ""
            )
            year = re.search(r"\b20\d\d\b", txt(row))
            if title:
                url = first_link(row, base)
                yield Entry(
                    title,
                    base if url.endswith("/bibtex") else url,
                    date=year[0] if year else "",
                    pdf=paper_file(row, base),
                )
    elif key in ("ml4ed", "dedis"):
        for row in soup.select(".list-group-item-publication"):
            rec = row.select_one(".infoscience_detailed_record_link")
            yield Entry(
                txt(row.select_one(".infoscience_title")),
                first_link(rec, base) if rec else base,
                txt(row.select_one(".infoscience_authors"))[:180],
                (
                    txt(row.select_one(".infoscience_publication_date"))
                    or txt(row.find_previous("h1"))
                )[:4],
                paper_file(row, base),
            )


def epfl_file(url):
    if not re.fullmatch(r"https://infoscience\.epfl\.ch/items/[0-9a-f-]{36}", url):
        raise ValueError("Invalid record URL")
    page = BeautifulSoup(fetch(url), "html.parser")
    if not page.select_one("meta[name=citation_title]"):
        raise ValueError("No EPFL metadata")
    tag = page.select_one("meta[name=citation_pdf_url]")
    if tag:
        pdf = tag["content"]
        if not re.fullmatch(
            r"https://infoscience\.epfl\.ch/bitstreams/[0-9a-f-]{36}/download", pdf
        ):
            raise ValueError("Unexpected EPFL file URL")
        return pdf
    return ""
