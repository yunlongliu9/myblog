import { currentUser, sameOrigin } from "@/lib/session";
import { isCategory } from "@/lib/knowledge";
import { addTopic } from "@/lib/topics";

export async function submitTopic(request: Request, category: string) {
  if (!sameOrigin(request) || await currentUser() !== "owner") return new Response(null, { status: 403 });
  if (!isCategory(category)) return new Response(null, { status: 404 });
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length")) > 2048) return new Response(null, { status: 400 });
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.normalize("NFKC").trim().replace(/ +/g, " ") : "";
  if (!name || name.length > 40 || /[\p{Cc}\p{Cf}]/u.test(name)) return new Response(null, { status: 400 });
  const value = await addTopic(category, name);
  return value ? Response.json({ value }, { status: 201 }) : new Response(null, { status: 409 });
}
