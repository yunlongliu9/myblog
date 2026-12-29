import "server-only";
import { db } from "./db";
import type { Article, ArticleBody, Category } from "./knowledge";

export function findPost(id: string): Article | null {
  if (!/^[1-9]\d{0,14}$/.test(id)) return null;
  const row = db().prepare("SELECT * FROM posts WHERE id = ?").get(id);
  if (!row) return null;
  const { content, ...meta } = row;
  return { ...meta, ...JSON.parse(String(content)) } as Article;
}

export function listPosts(category: Category | undefined, page: number) {
  const size = 12;
  const rows = db().prepare(`SELECT id, category, title, published,
    json_extract(content, '$.images[0].id') AS cover,
    (SELECT substr(value,1,220) FROM json_each(content,'$.paragraphs')
     WHERE trim(value) <> '' LIMIT 1) AS excerpt
    FROM posts ${category ? "WHERE category = ?" : ""} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...(category ? [category] : []), size + 1, (page - 1) * size);
  type Summary = Pick<Article, "id" | "category" | "title" | "published"> & {
    cover: number | null; excerpt: string | null;
  };
  return { entries: rows.slice(0, size) as Summary[], more: rows.length > size };
}

export type Change = {
  category: Category;
  title: string;
  paragraphs: string[];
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
      const images = change.images.map(({ source, caption }) => ({
        id: typeof source === "number" ? source : Number(sql.prepare(
          "INSERT INTO photos (slug,image) VALUES (?,?)").run(slug, source).lastInsertRowid),
        caption,
      }));
      const body: ArticleBody = { paragraphs: change.paragraphs, images };
      sql.prepare("UPDATE posts SET category=?, title=?, content=?, revision=? WHERE id=?")
        .run(change.category, change.title, JSON.stringify(body), (previous?.revision ?? 0) + 1, id);
      for (const old of previous?.images ?? []) {
        if (!images.some(image => image.id === old.id)) {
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
