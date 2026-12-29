import { currentUser, sameOrigin } from "@/lib/session";
import { backdropOpacity, isCategory, articleLimits as limits } from "@/lib/knowledge";
import { findPost, savePost, type Change } from "@/lib/posts";
import { validTopic } from "@/lib/topics";
import { destinations } from "@/lib/destinations";
import { maxSize, preparePhoto } from "@/lib/photos";

const fail = (status = 400) => new Response(null, { status });

export async function POST(request: Request) {
  if (!sameOrigin(request) || await currentUser() !== "owner") return fail(403);
  if (Number(request.headers.get("content-length")) > limits.upload + 1024 * 1024) return fail(413);
  const form = await request.formData().catch(() => null);
  if (!form) return fail();

  const action = form.get("action");
  const previous = findPost(String(form.get("id")));
  if (action === "update" || action === "delete") {
    if (!previous) return fail(404);
    if (String(previous.revision) !== form.get("revision")) return fail(409);
    if (action === "delete") {
      return savePost(previous, null) ? new Response(null, { status: 204 }) : fail(409);
    }
  } else if (action !== "create" || form.has("id")) return fail();

  const category = form.get("category");
  const title = form.get("title");
  const paragraphs = form.getAll("paragraph");
  const captions = form.getAll("caption");
  const images = form.getAll("image");
  // Older editors omit this field. Only an explicit empty value removes a saved backdrop.
  const background = form.get("background") ?? String(previous?.background?.id ?? "");
  if (form.getAll("background").length > 1 || form.getAll("opacity").length > 1) return fail();
  if (!isCategory(category) || typeof title !== "string" || !title.trim() || title.length > limits.title ||
      images.length + Number(!!background) > limits.images || paragraphs.length !== images.length + 1 ||
      images.length !== captions.length || !paragraphs.every(p => typeof p === "string") ||
      paragraphs.join("").length > limits.text || (!background && !images.length && !paragraphs.join("").trim())) return fail();

  const change: Change = { category, title: title.trim(), paragraphs, images: [] };
  const topic = form.get("topic") ?? "";
  const destination = form.get("destination") ?? "";
  if (typeof topic !== "string" || typeof destination !== "string") return fail();
  if (topic) {
    if (!validTopic(category, topic)) return fail();
    change.topic = topic;
  }
  if (destination) {
    if (topic !== "tips" || !destinations().some(place => place.slug === destination)) return fail();
    change.destination = destination;
  }
  let size = 0;
  if (background) {
    const raw = form.get("opacity") ?? String(previous?.background?.opacity ?? backdropOpacity.initial);
    if (typeof raw !== "string" || !/^\d+$/.test(raw)) return fail();
    const opacity = Number(raw);
    if (opacity < backdropOpacity.min || opacity > backdropOpacity.max) return fail();
    if (typeof background === "string") {
      const owned = previous?.background;
      if (!owned || background !== String(owned.id)) return fail();
      change.background = { source: owned.id, opacity };
    } else {
      size = background.size;
      if (size > maxSize) return fail(413);
      const source = await preparePhoto(background);
      if (!source) return fail(415);
      change.background = { source, opacity };
    }
  }
  for (const [index, item] of images.entries()) {
    const caption = captions[index];
    if (typeof caption !== "string" || caption.length > limits.caption) return fail();
    if (typeof item === "string") {
      const owned = previous?.images.find(photo => String(photo.id) === item);
      if (!owned) return fail();
      change.images.push({ source: owned.id, caption });
    } else {
      size += item.size;
      if (item.size > maxSize || size > limits.upload) return fail(413);
      const source = await preparePhoto(item);
      if (!source) return fail(415);
      change.images.push({ source, caption });
    }
  }
  const id = savePost(previous, change);
  return id ? Response.json({ id }, { status: previous ? 200 : 201 }) : fail(409);
}
