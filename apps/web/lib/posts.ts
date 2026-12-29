import "server-only";
import { db } from "./db";
import type { Article, ArticleBody, Category, Classification } from "./knowledge";

export function findPost(id: string): Article | null {
  if (!/^[1-9]\d{0,14}$/.test(id)) return null;
  const row = db().prepare("SELECT * FROM posts WHERE id = ?").get(id);
  if (!row) return null;
  const { content, ...meta } = row;
  return { ...meta, ...JSON.parse(String(content)) } as Article;
}

export function listPosts(category: Category | undefined, page: number, { topic, destination }: Classification = {}) {
  const size = 12;
  const filters = [];
  const args = [];
  if (category) { filters.push("category = ?"); args.push(category); }
  if (topic) { filters.push("json_extract(content, '$.topic') = ?"); args.push(topic); }
  if (destination) { filters.push("json_extract(content, '$.destination') = ?"); args.push(destination); }
  const rows = db().prepare(`SELECT id, category, title, published,
    json_extract(content, '$.topic') AS topic,
    json_extract(content, '$.images[0].id') AS cover,
    (SELECT substr(value,1,220) FROM json_each(content,'$.paragraphs')
     WHERE trim(value) <> '' LIMIT 1) AS excerpt
    FROM posts ${filters.length ? "WHERE " + filters.join(" AND ") : ""} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...args, size + 1, (page - 1) * size);
  type Summary = Pick<Article, "id" | "category" | "title" | "published"> & {
    topic: string | null; cover: number | null; excerpt: string | null;
  };
  return { entries: rows.slice(0, size) as Summary[], more: rows.length > size };
}

export type Change = Classification & {
  category: Category;
  title: string;
  paragraphs: string[];
  background?: { source: number | Buffer; opacity: number };
  images: { source: number | Buffer; caption: string }[];
};

// Encode uploads first. No async work is allowed during the SQLite transaction.
export function savePost(previous: Article | null, change: Change | null) {
  const sql = db();
  sql.exec("BEGIN IMMEDIATE");
  try {
    let id: number;
    if (previous) {
      id = previous.id;
      const row = sql.prepare("SELECT revision FROM posts WHERE id = ?").get(id);
      if (row?.revision !== previous.revision) {
        sql.exec("ROLLBACK");
        return null;
      }
    } else {
      id = Number(sql.prepare(`INSERT INTO posts (category,title,published,content)
        VALUES ('','',?,'{}')`).run(Date.now()).lastInsertRowid);
    }

    // Travel slugs never contain a colon. Only reuse photos belonging to this post.
    const slug = "post:" + id;
    if (change) {
      const storePhoto = (source: number | Buffer) => typeof source === "number" ? source : Number(
        sql.prepare("INSERT INTO photos (slug,image) VALUES (?,?)").run(slug, source).lastInsertRowid
      );
      const images = change.images.map(({ source, caption }) => ({ id: storePhoto(source), caption }));
      const { paragraphs, topic, destination } = change;
      const background = change.background && {
        id: storePhoto(change.background.source), opacity: change.background.opacity,
      };
      const body: ArticleBody = { paragraphs, images, topic, destination, background };
      sql.prepare("UPDATE posts SET category=?, title=?, content=?, revision=? WHERE id=?")
        .run(change.category, change.title, JSON.stringify(body), (previous?.revision ?? 0) + 1, id);
      const oldPhotos: { id: number }[] = [...(previous?.images ?? [])];
      if (previous?.background) oldPhotos.push(previous.background);
      for (const old of oldPhotos) {
        if (old.id !== background?.id && !images.some(image => image.id === old.id)) {
          sql.prepare("DELETE FROM photos WHERE slug=? AND id=?").run(slug, old.id);
        }
      }
    } else {
      sql.prepare("DELETE FROM photos WHERE slug=?").run(slug);
      sql.prepare("DELETE FROM posts WHERE id=?").run(id);
    }
    sql.exec("COMMIT");
    return id;
  } catch (error) {
    sql.exec("ROLLBACK");
    throw error;
  }
}

export function adjacentPosts({ category, id }: Article) {
  return (["previous", "next"] as const).flatMap(direction => {
    const order = direction === "previous" ? "id < ? ORDER BY id DESC" : "id > ? ORDER BY id";
    const row = db().prepare("SELECT id,title FROM posts WHERE category=? AND " + order + " LIMIT 1")
      .get(category, id);
    return row ? [{ direction, id: Number(row.id), title: String(row.title) }] : [];
  });
}
