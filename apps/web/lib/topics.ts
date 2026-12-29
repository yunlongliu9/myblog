import "server-only";
import { getTranslations } from "next-intl/server";
import { db } from "./db";
import type { Category, Topic } from "./knowledge";

const life = ["wellness", "immigration"] as const;

export function validTopic(category: Category, topic: string) {
  if (category === "travel") return topic === "tips";
  if (category !== "life") return false;
  if (life.some(key => key === topic)) return true;
  return /^custom-[1-9]\d{0,14}$/.test(topic) &&
    !!db().prepare("SELECT 1 FROM life_topics WHERE id=?").get(topic.slice(7));
}

export async function topicOptions(): Promise<Topic[]> {
  const t = await getTranslations("Knowledge");
  const custom = db().prepare("SELECT id, name FROM life_topics ORDER BY id").all();
  return [
    { category: "travel", value: "tips", label: t("tips") },
    ...life.map<Topic>(value => ({ category: "life", value, label: t(value) })),
    ...custom.map<Topic>(row => ({ category: "life", value: "custom-" + row.id, label: String(row.name) })),
  ];
}

export async function addTopic(name: string) {
  const normalized = name.toLowerCase();
  for (const locale of ["cn", "en", "de"]) {
    const { Knowledge } = (await import(`../messages/${locale}.json`)).default;
    if ([...life, "all"].some(key => Knowledge[key].toLowerCase() === normalized)) return null;
  }
  const insert = db().prepare("INSERT OR IGNORE INTO life_topics(name, normalized) VALUES (?,?)")
    .run(name, normalized);
  return insert.changes ? "custom-" + insert.lastInsertRowid : null;
}
