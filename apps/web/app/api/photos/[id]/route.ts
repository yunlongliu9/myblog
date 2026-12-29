import { db } from "@/lib/db";

export async function GET(_: Request, context: RouteContext<"/api/photos/[id]">) {
  const { id } = await context.params;
  const row = /^\d+$/.test(id) && db().prepare("SELECT image FROM photos WHERE id = ?").get(id);
  if (!row) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(row.image as Uint8Array), {
    headers: { "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" },
  });
}
