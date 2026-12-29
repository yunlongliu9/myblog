import "server-only";
import { cacheLife } from "next/cache";

const owner = "yunlongliu9";
export const profile = "https://github.com/" + owner;

export type Project = {
  name: string;
  description: string;
  language: string;
  pushed: string;
};

// Keep the public portfolio independent of the host's GitHub credentials.
function project(value: unknown): Project[] {
  if (!value || typeof value !== "object") return [];
  const repo = value as Record<string, unknown>;
  const name = repo.name;
  if (typeof name !== "string" || !/^[\w.-]+$/.test(name) || name === owner ||
      repo.full_name !== owner + "/" + name || repo.private !== false ||
      repo.visibility !== "public" || repo.fork || repo.archived || !repo.size) return [];
  return [{
    name,
    description: typeof repo.description === "string" ? repo.description : "",
    language: typeof repo.language === "string" ? repo.language : "",
    pushed: typeof repo.pushed_at === "string" && Number.isFinite(Date.parse(repo.pushed_at))
      ? repo.pushed_at : "",
  }];
}

export async function projects(): Promise<Project[] | null> {
  "use cache";
  let result: Project[] | null = null;
  try {
    const response = await fetch("https://api.github.com/users/" + owner +
      "/repos?type=owner&sort=pushed&per_page=100", {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "yunlongliu9-myblog" },
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      const records: unknown = await response.json();
      if (Array.isArray(records)) result = records.flatMap(project);
    }
  } catch {
    // Network failures and rate limits must not break navigation to GitHub.
  }
  cacheLife(result === null ? { stale: 30, revalidate: 60, expire: 300 }
    : { stale: 300, revalidate: 900, expire: 3600 });
  return result;
}
