import { readFileSync } from "node:fs";
import { parseDailyFeed } from "./graded.js";

// The image includes the same validated snapshot as the remote feed at build time.
export const catalog = parseDailyFeed(JSON.parse(
  readFileSync(new URL("./graded.json", import.meta.url), "utf8")
));
