import "server-only";
import { db } from "./db";
import { places, type Place } from "./places";

export function destinations(): Place[] {
  const rows = db().prepare("SELECT slug, country, lat, lng, name FROM destinations ORDER BY rowid").all();
  return [...places, ...rows.map(row => ({
    slug: String(row.slug), country: String(row.country), lat: Number(row.lat), lng: Number(row.lng),
    local: String(row.name), cn: String(row.name),
  }))];
}
