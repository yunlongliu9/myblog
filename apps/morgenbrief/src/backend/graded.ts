import { categories, levels } from "../shared/edition.js";
import type { Edition, Level, Sentence } from "../shared/edition.js";

const limits: Record<Level, readonly [number, number]> = {
  A1: [5, 9], A2: [7, 12], B1: [9, 15], B2: [12, 19], C1: [16, 22]
};
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function text(value: unknown): value is string {
  return typeof value === "string" && !!value.trim() && value.length < 2000;
}
function isSentence(row: unknown): row is Sentence {
  return Array.isArray(row) && row.every(text) && (row.length === 3 ||
    (row.length === 6 && Object.hasOwn(categories, row[3]) && row[0].includes(row[4])));
}
function containsAnchor(body: string, anchor: string) {
  const pos = body.indexOf(anchor);
  if (pos < 0) return false;
  if (!/^\d+$/.test(anchor)) return true;
  return new RegExp("(?<![0-9])" + anchor + "(?![0-9])").test(body);
}
function validDate(value: unknown): value is string {
  return text(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toJSON()?.slice(0, 10) === value;
}
function validate(item: unknown): asserts item is Edition {
  if (!record(item) || !validDate(item.date) || !validDate(item.sourceDate) || item.sourceDate > item.date ||
      ![item.date + "-1", item.date + "-2"].includes(String(item.id)) || !text(item.id) ||
      !record(item.headlines) || !Array.isArray(item.sections) || item.sections.length < 2 ||
      !Array.isArray(item.sources) || item.sources.length < 2 ||
      !item.sources.every(s => record(s) && text(s.name) && text(s.url) &&
        URL.canParse(s.url) && new URL(s.url).protocol === "https:") ||
      new Set(item.sources.map(s => s.url)).size !== item.sources.length) {
    throw new Error("Invalid graded article or sources");
  }
  let previousWords = 0;
  const bodies = new Set<string>();
  const headlines = new Set<string>();
  for (const level of levels) {
    const where = item.id + " " + level;
    const headline = item.headlines[level];
    if (!Array.isArray(headline) || headline.length !== 2 || !headline.every(text) ||
        headlines.has(headline[0])) throw new Error(where + ": missing or repeated headline");
    headlines.add(headline[0]);
    const lines: Sentence[] = [];
    let anchorCount = 0;
    for (const section of item.sections) {
      if (!record(section) || !text(section.title) || !text(section.titleZh) ||
          !Array.isArray(section.anchors) || !section.anchors.every(text) || !record(section.text))
        throw new Error(where + ": invalid section");
      const rows = section.text[level];
      if (!Array.isArray(rows) || !rows.length || !rows.every(isSentence))
        throw new Error(where + ": incomplete translation or annotation in " + section.title);
      const para = rows.map(row => row[0]).join(" ");
      if (!section.anchors.every(a => containsAnchor(para, a)))
        throw new Error(where + ": missing shared fact in " + section.title);
      anchorCount += section.anchors.length;
      lines.push(...rows);
    }
    const [min, max] = limits[level];
    const originals = lines.map(row => row[0].trim().toLowerCase());
    const body = originals.join(" ");
    const words = body.split(/\s+/).length;
    if (!anchorCount || lines.length < min || lines.length > max ||
        new Set(originals).size !== lines.length || bodies.has(body) || words <= previousWords)
      throw new Error(where + ": check facts, sentence count and increasing word count");
    if (!Object.keys(categories).every(kind => lines.some(row => row[3] === kind)))
      throw new Error(where + ": missing study category");
    bodies.add(body);
    previousWords = words;
  }
}

export function parseDailyFeed(value: unknown): readonly Edition[] {
  if (!Array.isArray(value) || !value.length || value.length > 4)
    throw new Error("Expected one or two pairs of graded articles");
  const ids = new Set<string>();
  const articles: Edition[] = [];
  for (const item of value) {
    validate(item);
    if (ids.has(item.id)) throw new Error("Duplicate article id");
    ids.add(item.id);
    articles.push(item);
  }
  for (const item of articles) {
    const other = articles.find(s => s.date === item.date && s.id !== item.id);
    if (!other) throw new Error("A publication date needs two articles");
    for (const level of levels) {
      const first = new Set(item.sections.flatMap(s =>
        s.text[level].map(line => line[0].trim().toLowerCase())));
      if (other.sections.some(s =>
        s.text[level].some(line => first.has(line[0].trim().toLowerCase()))))
        throw new Error("Repeated German sentence across articles");
    }
  }
  return articles;
}
