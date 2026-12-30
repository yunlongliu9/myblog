import "server-only";
import { db } from "./db";
import { countryName, label, places, type Place } from "./places";

export function destinations(): Place[] {
  const rows = db().prepare("SELECT slug, country, lat, lng, name FROM destinations ORDER BY rowid").all();
  return [...places, ...rows.map(row => ({
    slug: String(row.slug), country: String(row.country), lat: Number(row.lat), lng: Number(row.lng),
    local: String(row.name), cn: String(row.name),
  }))];
}

export function placeOptions(locale: string) {
  return destinations().map(place => ({
    value: place.slug, label: label(place, locale) + " · " + countryName(place.country, locale),
  })).sort((a, b) => a.label.localeCompare(b.label, locale === "cn" ? "zh" : locale));
}
