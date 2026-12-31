import { createHash } from "node:crypto";
import { cp, rm, readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = new URL("../", import.meta.url);
await rm(new URL("build/", root), { recursive: true, force: true });
execFileSync(process.execPath, [fileURLToPath(new URL("node_modules/typescript/bin/tsc", root))], {
  cwd: fileURLToPath(root),
  stdio: "inherit"
});
await cp(new URL("content/graded.json", root), new URL("build/backend/graded.json", root));
await cp(new URL("public/", root), new URL("build/frontend/", root), { recursive: true });

await build({
  entryPoints: [fileURLToPath(new URL("src/frontend/reader-controller.ts", root))],
  outfile: fileURLToPath(new URL("build/frontend/reader-controller.js", root)),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true
});

// HTML and the API can change together. Never reuse a cached bundle from
// an incompatible edition schema, even when a CDN ignores query strings.
const frontend = new URL("build/frontend/", root);
const aliases = {};
for (const name of ["index.html", "venture.html"]) {
  const page = new URL(name, frontend);
  let html = await readFile(page, "utf8");
  for (const [, file] of html.matchAll(/(?:src|href)="\/news\/([\w-]+\.(?:js|css))"/g)) {
    const bytes = await readFile(new URL(file, frontend));
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
    const path = "/" + file.replace(".", "." + hash + ".");
    aliases[path] = "/" + file;
    html = html.replace("/news/" + file, "/news" + path);
  }
  await writeFile(page, html);
}
await writeFile(new URL("build/backend/assets.json", root), JSON.stringify(aliases));
