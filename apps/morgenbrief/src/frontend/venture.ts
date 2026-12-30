import type { Language, Signal, VentureResponse } from "../shared/venture.js";

const labels = {
  DE: {
    lang: "de", language: "Sprache", edition: "Ausgabe", review: "Rückblick",
    subtitle: "Was Investoren sehen und was Entwickler selbst testen können.",
    schedule: "Täglich ab 18 Uhr · Berlin", evidence: "Belege", analysis: "Einordnung",
    watch: "Was sich testen lässt", sources: "Originalquellen",
    loading: "Laden …", error: "Ausgaben konnten nicht geladen werden.", retry: "Erneut versuchen",
    fallback: "Derzeit ist keine Tagesausgabe verfügbar. Hier lesen Sie den Rückblick.",
    stale: "Aktualisierung fehlgeschlagen. Die geladene Ausgabe bleibt verfügbar."
  },
  CN: {
    lang: "zh-CN", language: "语言", edition: "期次", review: "专题回顾",
    subtitle: "风投关注什么？哪些判断可以动手验证？",
    schedule: "每天 18:00 起 · 柏林时间", evidence: "来源与事实", analysis: "解读",
    watch: "如何验证", sources: "原始来源",
    loading: "加载中…", error: "暂时无法加载内容。", retry: "重试",
    fallback: "暂无可用的每日版，当前展示专题回顾。",
    stale: "本次刷新失败，仍可阅读已加载的内容。"
  },
  EN: {
    lang: "en", language: "Language", edition: "Issue", review: "Retrospective",
    subtitle: "What investors see and what developers can test for themselves.",
    schedule: "Daily from 18:00 · Berlin", evidence: "Evidence", analysis: "Analysis",
    watch: "What to test", sources: "Original sources",
    loading: "Loading …", error: "Unable to load issues.", retry: "Retry",
    fallback: "No daily issue is available yet. Showing the retrospective.",
    stale: "Refresh failed. You can still read the loaded issue."
  }
};

const byId = (id: string) => document.getElementById(id)!;
const selector = document.querySelector<HTMLSelectElement>("#edition")!;
const languages = document.querySelectorAll<HTMLButtonElement>("#languages button");
let language: Language = "DE";
let data: VentureResponse | undefined;
let selected = "";
let pending = false;
let failed = false;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, content = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = content;
  node.className = className;
  return node;
}

function article(signal: Signal, index: number) {
  const t = labels[language];
  const copy = signal.copy[language];
  const row = el("article");
  const story = el("div");
  const topic = el("div", copy.topic, "topic");
  topic.prepend(el("span", String(index + 1).padStart(2, "0")));
  story.append(topic, el("h2", copy.title), el("h3", t.evidence), el("p", copy.evidence),
    el("h3", t.analysis), el("p", copy.analysis));
  const side = el("aside");
  const watch = el("div", "", "watch");
  watch.append(el("h3", t.watch), el("p", copy.watch));
  side.append(watch, el("h3", t.sources));
  for (const source of signal.sources) {
    const link = el("a", source.name);
    link.href = source.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.append(el("small", source.period));
    side.append(link);
  }
  row.append(story, side);
  return row;
}

function status() {
  const t = labels[language];
  byId("retry").hidden = !failed;
  byId("retry").textContent = t.retry;
  byId("status").textContent = failed ? (data ? t.stale : t.error) :
    !data ? t.loading : !data.issues.length ? t.fallback : "";
}

function render() {
  const t = labels[language];
  document.documentElement.lang = t.lang;
  byId("languages").setAttribute("aria-label", t.language);
  languages.forEach(button => button.setAttribute("aria-pressed", String(button.textContent === language)));
  byId("subtitle").textContent = t.subtitle;
  byId("editionLabel").textContent = t.edition;
  byId("schedule").textContent = t.schedule;
  status();
  if (!data) return;
  const dates = data.issues.map(issue => new Option(issue.date, issue.date));
  selector.replaceChildren(...dates, new Option(t.review, "review"));
  selector.disabled = !dates.length;
  const issue = data.issues.find(item => item.date === selected);
  selector.value = issue?.date ?? "review";
  byId("signals").replaceChildren(...(issue?.signals ?? data.review).map(article));
}

languages.forEach(button => button.addEventListener("click", () => {
  language = button.textContent as Language;
  render();
}));
selector.addEventListener("change", () => {
  selected = selector.value;
  render();
});

async function refresh() {
  if (pending || document.hidden) return;
  pending = true;
  try {
    const response = await fetch("/news/api/venture", { cache: "no-store", signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const next: VentureResponse = await response.json();
    if (!Array.isArray(next.issues) || !next.review?.length) throw new Error("Invalid response");
    const latest = next.issues[0]?.date;
    const previous = data?.issues[0]?.date;
    if (previous && (!latest || latest < previous)) throw new Error("Older response");
    failed = false;
    if (!data || JSON.stringify(data) !== JSON.stringify(next)) {
      if (!selected || selected === previous) selected = latest ?? "";
      data = next;
      render();
    }
  } catch {
    failed = true;
  } finally {
    pending = false;
    status();
  }
}

render();
void refresh();
byId("retry").addEventListener("click", refresh);
document.addEventListener("visibilitychange", refresh);
window.setInterval(refresh, 20_000);
