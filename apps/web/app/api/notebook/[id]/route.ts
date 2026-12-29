import { currentUser } from "@/lib/session";
import { db } from "@/lib/db";

export async function GET(request: Request, context: RouteContext<"/api/notebook/[id]">) {
  const { id } = await context.params;
  const owner = await currentUser() === "owner";
  const row = /^[1-9]\d{0,14}$/.test(id) && db().prepare(`SELECT title, format, attachment FROM notebook
    WHERE id=? AND kind='score' AND format IS NOT NULL AND (visible=1 OR ?=1)`).get(id, Number(owner));
  if (!row) return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const disposition = new URL(request.url).searchParams.has("download") ? "attachment" : "inline";
  const name = encodeURIComponent(String(row.title).replace(/[\\/\x00-\x1f]/g, "-")).replaceAll("'", "%27");
  return new Response(new Uint8Array(row.attachment as Uint8Array), {
    headers: {
      "Content-Type": row.format === "pdf" ? "application/pdf" : "image/" + row.format,
      "Content-Disposition": `${disposition}; filename="score-${id}.${row.format}"; filename*=UTF-8''${name}.${row.format}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'self'",
    },
  });
}
