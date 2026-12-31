import { levels } from "../shared/edition.js";
import type { EditionResponse } from "../shared/edition.js";

export class EditionLoadError extends Error {}

function request(path: string) {
  return fetch(path, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000)
  });
}

async function readEdition(response: Response): Promise<EditionResponse> {
  if (!response.ok) throw new EditionLoadError(`简报服务返回 HTTP ${response.status}，请稍后重试。`);
  const result = await response.json() as EditionResponse;
  const edition = result?.edition;
  // An old response must not replace the current article or enter the retry cache.
  if (!result?.navigation || !Array.isArray(edition?.sections) || !edition.sections.length ||
      !levels.every(level => Array.isArray(edition.headlines?.[level]) &&
        edition.sections.every(section => Array.isArray(section?.text?.[level]) && section.text[level].length))) {
    throw new EditionLoadError("简报缺少分级正文，请刷新页面。");
  }
  return result;
}

export async function fetchEdition(id?: string): Promise<EditionResponse> {
  const path = id ? "/news/api/editions/" + encodeURIComponent(id) : "/news/api/editions";
  return readEdition(await request(path));
}

export async function fetchNewEdition(currentDate: string): Promise<EditionResponse | null> {
  const response = await request("/news/api/editions?after=" + encodeURIComponent(currentDate));
  if (response.status === 204) return null;
  return readEdition(response);
}
