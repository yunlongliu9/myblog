import { currentUser, sameOrigin } from "@/lib/session";
import { countryCodes, validPoint } from "@/lib/places";

type Feature = { geometry?: { coordinates?: number[] }; properties?: Record<string, string> };

function candidate(item: Feature): { name: string; country: string; area: string; lat: number; lng: number }[] {
  const [lng, lat] = item?.geometry?.coordinates ?? [];
  const { name, countrycode, state, city, country } = item?.properties ?? {};
  if (typeof name !== "string" || !name || !countryCodes.includes(countrycode) || !validPoint(lat, lng)) return [];
  const area = [...new Set([city, state, country].filter(value => value && value !== name))].join(", ");
  return [{ name, country: countrycode, area, lat, lng }];
}

export async function POST(request: Request) {
  if (!sameOrigin(request) || await currentUser() !== "owner") {
    return new Response(null, { status: 403 });
  }
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length")) > 4096) {
    return new Response(null, { status: 400 });
  }
  const input = await request.json().catch(() => null);
  const q = typeof input?.query === "string" ? input.query.trim() : "";
  if (!q || q.length > 150) return new Response(null, { status: 400 });
  const lang = input.locale === "cn" ? "zh" : input.locale === "de" ? "de" : "en";
  const params = new URLSearchParams({ q, lang, limit: "5" });
  try {
    const response = await fetch("https://photon.komoot.io/api/?" + params, {
      signal: AbortSignal.timeout(8000), cache: "no-store", redirect: "error",
      headers: { "User-Agent": "Yunlong Travel Map (https://yunlongliu.tech)" },
    });
    if (!response.ok) throw Error();
    const data: { features: Feature[] } = await response.json();
    return Response.json(data.features.flatMap(candidate), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
