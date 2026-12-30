import { preparePhoto, maxSize } from "@/lib/photos";
import { db } from "@/lib/db";
import { currentUser, sameOrigin } from "@/lib/session";
import { destinations } from "@/lib/destinations";

export async function POST(request: Request, context: RouteContext<"/api/travel/[slug]">) {
  if (!sameOrigin(request) || await currentUser() !== "owner") {
    return new Response(null, { status: 403 });
  }
  const { slug } = await context.params;
  if (!destinations().some(place => place.slug === slug)) return new Response(null, { status: 404 });
  if (Number(request.headers.get("content-length")) > maxSize + 65536) {
    return new Response(null, { status: 413 });
  }
  const form = await request.formData().catch(() => null);
  const note = form?.get("note");
  const file = form?.get("photo");
  const remove = form?.get("remove");
  const feature = form?.get("feature");
  const caption = form?.get("caption") ?? "";
  const invalid = () => new Response(null, { status: 400 });

  if (typeof caption !== "string" || caption.length > 150) return invalid();
  const sql = db();
  if (typeof note === "string" && note.length <= 20000) {
    sql.prepare(`INSERT INTO notes VALUES (?, ?)
      ON CONFLICT(slug) DO UPDATE SET body = excluded.body`).run(slug, note.trim());
  } else if (file instanceof File && file.size > 0) {
    if (file.size > maxSize) return new Response(null, { status: 413 });
    const image = await preparePhoto(file);
    if (!image) return invalid();
    if (feature && feature !== "new") return invalid();
    sql.exec("BEGIN IMMEDIATE");
    try {
      const row = sql.prepare("INSERT INTO photos (slug, image) VALUES (?, ?)").run(slug, image);
      if (feature === "new") {
        sql.prepare("INSERT INTO portfolio(photo_id,caption) VALUES (?,?)").run(row.lastInsertRowid, caption.trim());
      }
      sql.exec("COMMIT");
    } catch (error) {
      sql.exec("ROLLBACK");
      throw error;
    }
  } else if (typeof feature === "string" && /^[1-9]\d{0,14}$/.test(feature)) {
    if (!sql.prepare("SELECT id FROM photos WHERE slug=? AND id=?").get(slug, feature)) return invalid();
    if (form?.get("hide") === "1") {
      sql.prepare("DELETE FROM portfolio WHERE photo_id=?").run(feature);
    } else {
      sql.prepare(`INSERT INTO portfolio(photo_id,caption) VALUES (?,?)
        ON CONFLICT(photo_id) DO UPDATE SET caption=excluded.caption`).run(feature, caption.trim());
    }
  } else if (typeof remove === "string" && /^\d+$/.test(remove)) {
    sql.prepare("DELETE FROM photos WHERE slug = ? AND id = ?").run(slug, remove);
  } else return invalid();
  return new Response(null, { status: 204 });
}
