import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { changeSession, ownerPassword, sameOrigin } from "@/lib/session";

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => error ? reject(error) : resolve(key));
  });
}

function limited(bucket: string, max: number) {
  const sql = db();
  sql.prepare("DELETE FROM attempts WHERE expires <= ?").run(Date.now());
  const row = sql.prepare(`INSERT INTO attempts VALUES (?, 1, ?)
    ON CONFLICT(bucket) DO UPDATE SET count = count + 1 RETURNING count`)
    .get(bucket, Date.now() + 60_000);
  return Number(row?.count) > max;
}

export async function POST(request: Request) {
  const fail = (error: string, status = 400) => Response.json({ error }, { status });
  if (!sameOrigin(request)) return fail("denied", 403);
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length")) > 4096) return fail("invalid");
  const data = await request.json().catch(() => null);
  if (data?.action === "logout") {
    await changeSession(null);
    return new Response(null, { status: 204 });
  }
  const name = typeof data?.name === "string" ? data.name.trim().toLowerCase() : "";
  const password = data?.password;
  if (!/^[a-z0-9_-]{3,32}$/.test(name) || typeof password !== "string" ||
      password.length < 10 || password.length > 128 ||
      !["register", "login"].includes(data.action)) return fail("invalid");

  if (limited("*", 45) || limited(name, 8)) return fail("slow", 429);
  const sql = db();
  if (data.action === "register") {
    if (name === "owner") return fail("taken", 409);
    const salt = randomBytes(16).toString("hex");
    const hash = await derive(password, salt);
    const result = sql.prepare("INSERT OR IGNORE INTO readers VALUES (?, ?, ?)").run(name, salt, hash);
    if (!result.changes) return fail("taken", 409);
  } else if (name === "owner") {
    const expected = ownerPassword();
    const hash = (value: string) => createHash("sha256").update(value).digest();
    if (!expected || !timingSafeEqual(hash(password), hash(expected))) return fail("wrong", 401);
  } else {
    const row = sql.prepare("SELECT salt, hash FROM readers WHERE name = ?").get(name);
    const key = await derive(password, String(row?.salt ?? "unknown"));
    if (!row || !timingSafeEqual(key, row.hash as Uint8Array)) return fail("wrong", 401);
  }
  await changeSession(name);
  return new Response(null, { status: 204 });
}
