import "server-only";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { db } from "./db";

const secure = process.env.NODE_ENV === "production";
const key = secure ? "__Host-blog" : "blog";
const lifetime = 60 * 60 * 24 * 7;

export function ownerPassword() {
  const value = process.env.BLOG_OWNER_PASSWORD;
  return value && value.length >= 10 && value.length <= 128 ? value : null;
}

// A changed or removed owner password invalidates all existing owner sessions.
function digest(token: string, password?: string) {
  return (password ? createHmac("sha256", password) : createHash("sha256"))
    .update(token).digest("hex");
}

export async function currentUser() {
  await connection();
  const token = (await cookies()).get(key)?.value;
  if (!token) return null;
  const password = ownerPassword();
  const row = db().prepare(`SELECT name FROM sessions WHERE expires > ? AND
    ((name = 'owner' AND digest = ?) OR (name <> 'owner' AND digest = ?))`)
    .get(Date.now(), password ? digest(token, password) : null, digest(token));
  return row ? String(row.name) : null;
}

export async function changeSession(name: string | null) {
  const jar = await cookies();
  const previous = jar.get(key)?.value;
  const password = ownerPassword();
  const sql = db();
  if (previous) {
    sql.prepare("DELETE FROM sessions WHERE digest IN (?, ?)").run(
      digest(previous), password ? digest(previous, password) : null
    );
  }
  sql.prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
  const token = name ? randomBytes(32).toString("hex") : "";
  if (name) {
    if (name === "owner" && !password) throw Error("Owner access disabled");
    sql.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(
      digest(token, name === "owner" ? password! : undefined), name, Date.now() + lifetime * 1000
    );
  }
  jar.set(key, token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: name ? lifetime : 0 });
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!host || !origin) return false;
  if (origin === "https://" + host) return true;
  if (origin !== "http://" + host) return false;

  // Allow the local Compose URL without weakening the production cookie.
  return !secure || /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host);
}
