import { readFileSync } from "node:fs";

export const webAssets = {
  "/venture": { file: "venture.html", type: "text/html; charset=utf-8" },
  "/venture/": { file: "venture.html", type: "text/html; charset=utf-8" },
  "/venture.css": { file: "venture.css", type: "text/css; charset=utf-8" },
  "/venture.js": { file: "venture.js", type: "text/javascript; charset=utf-8" },
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/index.html": { file: "index.html", type: "text/html; charset=utf-8" },
  "/style.css": { file: "style.css", type: "text/css; charset=utf-8" },
  "/berlin.webp": { file: "berlin.webp", type: "image/webp" },
  "/reader-controller.js": { file: "reader-controller.js", type: "text/javascript; charset=utf-8" }
} as const;

export type AssetFile = typeof webAssets[keyof typeof webAssets]["file"];

const aliases: Record<string, string> = JSON.parse(
  readFileSync(new URL("./assets.json", import.meta.url), "utf8")
);

export function getWebAsset(path: string) {
  const versioned = Object.hasOwn(aliases, path);
  const key = versioned ? aliases[path] : path;
  if (!Object.hasOwn(webAssets, key)) return;
  return { ...webAssets[key as keyof typeof webAssets], versioned };
}
