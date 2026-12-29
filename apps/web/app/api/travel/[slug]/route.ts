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
  const invalid = () => new Response(null, { status: 400 });

  if (typeof note === "string" && note.length <= 20000) {
    db().prepare(`INSERT INTO notes VALUES (?, ?)
      ON CONFLICT(slug) DO UPDATE SET body = excluded.body`).run(slug, note.trim());
  } else if (file instanceof File && file.size > 0) {
    if (file.size > maxSize) return new Response(null, { status: 413 });
    const image = await preparePhoto(file);
    if (!image) return invalid();
    db().prepare("INSERT INTO photos (slug, image) VALUES (?, ?)").run(slug, image);
  } else if (typeof remove === "string" && /^\d+$/.test(remove)) {
    db().prepare("DELETE FROM photos WHERE slug = ? AND id = ?").run(slug, remove);
  } else return invalid();
  return new Response(null, { status: 204 });
}
