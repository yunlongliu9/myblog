import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { currentUser, sameOrigin } from "@/lib/session";
import { destinations } from "@/lib/destinations";
import { countryCodes, validPoint } from "@/lib/places";

export async function POST(request: Request) {
  if (!sameOrigin(request) || await currentUser() !== "owner") {
    return new Response(null, { status: 403 });
  }
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length")) > 4096) {
    return new Response(null, { status: 400 });
  }
  const input = await request.json().catch(() => null);
  const name = typeof input?.name === "string" ? input.name.trim().normalize("NFC") : "";
  if (!name || name.length > 100 || /[\p{Cc}]/u.test(name) ||
      !countryCodes.includes(input.country) || !validPoint(input.lat, input.lng)) {
    return new Response(null, { status: 400 });
  }

  const { lat, lng, country } = input;
  const sql = db();
  sql.exec("BEGIN IMMEDIATE");
  try {
    const existing = destinations().find(place => {
      const km = 111 * Math.hypot(place.lat - lat,
        (place.lng - lng) * Math.cos(lat * Math.PI / 180));
      return km < 0.005 || (km < 2 && place.country === country &&
        [place.local, place.en, place.de, place.cn].some(value => value?.toLowerCase() === name.toLowerCase()));
    });
    if (existing) {
      sql.exec("ROLLBACK");
      return Response.json({ slug: existing.slug }, { status: 409 });
    }
    const slug = "place-" + randomUUID();
    sql.prepare("INSERT INTO destinations (slug, name, country, lat, lng) VALUES (?, ?, ?, ?, ?)")
      .run(slug, name, country, lat, lng);
    sql.exec("COMMIT");
    return Response.json({ slug }, { status: 201 });
  } catch (error) {
    sql.exec("ROLLBACK");
    throw error;
  }
}
