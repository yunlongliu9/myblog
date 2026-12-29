import sharp from "sharp";
import { db } from "@/lib/db";
import { currentUser, sameOrigin } from "@/lib/session";
import { maxAttachment } from "@/lib/notebook";

async function scoreFormat(bytes: Buffer) {
  if (bytes.subarray(0, 5).toString() === "%PDF-" && bytes.subarray(-1024).includes("%%EOF")) {
    return "pdf";
  }
  try {
    const input = sharp(bytes, { limitInputPixels: 52_000_000 });
    const { format } = await input.metadata();
    if (!["png", "jpeg", "webp"].includes(format)) return null;
    await input.resize(1, 1).toBuffer();
    return format;
  } catch {
    return null;
  }
}

const reply = (status: number) => new Response(null, { status });
const validId = (value: string) => /^[1-9]\d{0,14}$/.test(value);

export async function POST(request: Request) {
  if (!sameOrigin(request) || await currentUser() !== "owner") return reply(403);
  if (Number(request.headers.get("content-length")) > maxAttachment + 256 * 1024) return reply(413);
  const form = await request.formData().catch(() => null);
  if (!form) return reply(400);
  const read = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" ? value.trim() : "";
  };
  const kind = read("kind");
  if (kind !== "score" && kind !== "swim" && kind !== "tip") return reply(400);
  const action = read("action");
  const sql = db();
  const id = read("id"), revision = read("revision");
  if (action === "delete" || action === "update") {
    if (!validId(id) || !validId(revision)) return reply(400);
    if (action === "delete") {
      const row = sql.prepare("DELETE FROM notebook WHERE id=? AND kind=? AND revision=?").run(id, kind, revision);
      return reply(row.changes ? 204 : 409);
    }
  } else if (action !== "create" || form.has("id")) return reply(400);

  const day = read("day"), title = read("title"), tag = read("tag"), body = read("body");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day || !title || title.length > 150 ||
      tag.length > 80 || body.length > 20000) return reply(400);
  const meters = read("meters"), minutes = read("minutes");
  if ((kind !== "swim" && (meters || minutes)) || (meters && !/^[1-9]\d{0,5}$/.test(meters)) ||
      (minutes && (!/^[1-9]\d{0,3}$/.test(minutes) || Number(minutes) > 1440))) return reply(400);

  const file = form.get("file");
  let bytes = null, format = null;
  if (file instanceof File && file.size) {
    if (kind !== "score") return reply(400);
    if (file.size > maxAttachment) return reply(413);
    bytes = Buffer.from(await file.arrayBuffer());
    format = await scoreFormat(bytes);
    if (!format) return reply(415);
  }
  if (!body && !bytes && !meters && !minutes) {
    if (kind !== "score" || action !== "update" ||
        !sql.prepare("SELECT id FROM notebook WHERE id=? AND format IS NOT NULL").get(id)) return reply(400);
  }
  const fields = [day, title, tag, body, Number(meters) || null, Number(minutes) || null,
    Number(read("visible") === "1"), format, bytes];
  if (action === "create") {
    const row = sql.prepare(`INSERT INTO notebook
      (day,title,tag,body,meters,minutes,visible,format,attachment,kind) VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run(...fields, kind);
    return Response.json({ id: row.lastInsertRowid }, { status: 201 });
  }
  // An edit without a replacement file keeps the original bytes.
  const row = sql.prepare(`UPDATE notebook SET day=?,title=?,tag=?,body=?,meters=?,minutes=?,visible=?,
    format=COALESCE(?,format),attachment=COALESCE(?,attachment),revision=revision+1
    WHERE id=? AND kind=? AND revision=?`).run(...fields, id, kind, revision);
  return reply(row.changes ? 204 : 409);
}
