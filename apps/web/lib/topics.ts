import "server-only";
import { getTranslations } from "next-intl/server";
import { db } from "./db";
import type { Category, Topic } from "./knowledge";

const defaults = [
  { category: "travel", value: "tips" },
  { category: "life", value: "wellness" },
  { category: "life", value: "immigration" },
] as const;

export function validTopic(category: Category, topic: string) {
  if (defaults.some(item => item.category === category && item.value === topic)) return true;
  return /^custom-[1-9]\d{0,14}$/.test(topic) &&
    !!db().prepare("SELECT 1 FROM knowledge_topics WHERE id=? AND category=?").get(topic.slice(7), category);
}

export async function topicOptions(): Promise<Topic[]> {
  const t = await getTranslations("Knowledge");
  const custom = db().prepare("SELECT id, category, name FROM knowledge_topics ORDER BY id").all();
  return [
    ...defaults.map(item => ({ ...item, label: t(item.value) })),
    ...custom.map(row => ({
      category: row.category as Category, value: "custom-" + row.id, label: String(row.name),
    })),
  ];
}

export async function addTopic(category: Category, name: string) {
  const normalized = name.toLowerCase();
  const reserved = ["all", "general", ...defaults.filter(item => item.category === category).map(item => item.value)];
  for (const locale of ["cn", "en", "de"]) {
    const { Knowledge } = (await import(`../messages/${locale}.json`)).default;
    if (reserved.some(key => Knowledge[key].toLowerCase() === normalized)) return null;
  }
  const insert = db().prepare(`INSERT INTO knowledge_topics(category, name, normalized)
    VALUES (?,?,?) ON CONFLICT(category, normalized) DO NOTHING`).run(category, name, normalized);
  return insert.changes ? "custom-" + insert.lastInsertRowid : null;
}
