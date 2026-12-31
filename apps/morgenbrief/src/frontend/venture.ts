import type { Language, Signal, VentureResponse } from "../shared/venture.js";

const labels = {
  DE: {
    lang: "de", language: "Sprache", edition: "Ausgabe", archive: "Archiv", event: "Termin", undated: "o. D.", today: "Abendausgabe",
    subtitle: "KI und Lernen, Entwicklertools und SaaS. Was ist neu, wer würde dafür zahlen?",
    schedule: "Täglich ab 18 Uhr · Berlin", evidence: "Belege", analysis: "Einordnung",
    watch: "Was sich testen lässt", sources: "Originalquellen",
    loading: "Laden …", error: "Ausgaben konnten nicht geladen werden.", retry: "Erneut versuchen",
    fallback: "Für diesen Tag liegt noch keine Meldung mit aktueller Quelle vor.",
    stale: "Aktualisierung fehlgeschlagen. Bitte später erneut versuchen."
  },
  CN: {
    lang: "zh-CN", language: "语言", edition: "期次", archive: "往期", event: "事件日", undated: "未标日期", today: "晚报",
    subtitle: "AI 学习工具、工程与 SaaS。今天有什么新进展？谁愿意付费？",
    schedule: "每天 18:00 起 · 柏林时间", evidence: "来源与事实", analysis: "解读",
    watch: "如何验证", sources: "原始来源",
    loading: "加载中…", error: "暂时无法加载内容。", retry: "重试",
    fallback: "本期暂无可核实的当日新消息。",
    stale: "本次刷新失败，请稍后重试。"
  },
  EN: {
    lang: "en", language: "Language", edition: "Issue", archive: "Archive", event: "Event", undated: "Undated", today: "Evening edition",
    subtitle: "AI for learning, developer tools and SaaS. What changed and who might pay?",
    schedule: "Daily from 18:00 · Berlin", evidence: "Evidence", analysis: "Analysis",
    watch: "What to test", sources: "Original sources",
    loading: "Loading …", error: "Unable to load issues.", retry: "Retry",
    fallback: "No verified news for this date yet.",
    stale: "Refresh failed. Please try again later."
  }
};

const byId = (id: string) => document.getElementById(id)!;
const selector = document.querySelector<HTMLSelectElement>("#edition")!;
const languages = document.querySelectorAll<HTMLButtonElement>("#languages button");
let language: Language = "DE";
let data: VentureResponse | undefined;
let archiveDate = "";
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
  for (const [i, source] of signal.sources.entries()) {
    const link = el("a", source.name);
    link.href = source.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const period = source.period === "undated" ? t.undated : source.period;
    link.append(el("small", source.event ? t.event + " · " + period : period));
    if (i === 0) link.className = "primary";
    side.append(link);
  }
  row.append(story, side);
  return row;
}

function status() {
  const t = labels[language];
  const error = failed || data?.unavailable;
  byId("retry").hidden = !error;
  byId("retry").textContent = t.retry;
  const available = data?.issues.some(i => i.date === (archiveDate || data?.publicationDate));
  byId("status").textContent = error ? (data ? t.stale : t.error) :
    !data ? t.loading : available ? "" : t.fallback;
}

function render() {
  const t = labels[language];
  document.documentElement.lang = t.lang;
  byId("languages").setAttribute("aria-label", t.language);
  languages.forEach(button => button.setAttribute("aria-pressed", String(button.textContent === language)));
  byId("subtitle").textContent = t.subtitle;
  byId("editionLabel").textContent = t.edition;
  byId("schedule").textContent = t.schedule;
  if (!data) return status();
  const current = data.publicationDate;
  const past = data.issues.filter(item => item.date < current);
  if (!past.some(item => item.date === archiveDate)) archiveDate = "";
  selector.replaceChildren(new Option(t.today + " · " + current, ""),
    ...past.map(item => new Option(t.archive + " · " + item.date, item.date)));
  selector.disabled = !past.length;
  selector.value = archiveDate;
  const issue = data.issues.find(item => item.date === (archiveDate || current));
  byId("signals").replaceChildren(...(issue?.signals ?? []).map(article));
  status();
}

languages.forEach(button => button.addEventListener("click", () => {
  language = button.textContent as Language;
  render();
}));
selector.addEventListener("change", () => {
  archiveDate = selector.value;
  render();
});

async function refresh() {
  if (pending || document.hidden) return;
  pending = true;
  try {
    const response = await fetch("/news/api/venture", { cache: "no-store", signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw new Error("HTTP " + response.status);
    let next: VentureResponse = await response.json();
    if (!Array.isArray(next.issues) || !next.publicationDate) throw new Error("Invalid response");
    failed = false;
    if (next.unavailable && data && !next.issues.length) {
      next = { ...next, issues: data.issues };
    }
    if (!data || JSON.stringify(data) !== JSON.stringify(next)) {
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
