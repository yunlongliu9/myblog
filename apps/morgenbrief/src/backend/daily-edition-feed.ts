import type { Edition } from "../shared/edition.js";

import { parseDailyFeed } from "./graded.js";
export { parseDailyFeed };
const limit = 512 * 1024;
const dailyPublication = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Berlin",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23"
});

// Before the cutoff, the most recent scheduled evening is yesterday.
// Subtract a calendar day, never 24 hours from the local instant around DST.
export function publicationDate(instant: Date): string {
  const [today, hour] = dailyPublication.format(instant).split(" ");
  if (Number(hour) >= 18) return today;
  const day = new Date(today + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

export function isReleased(date: string, instant: Date): boolean {
  return date <= publicationDate(instant);
}

export class ScheduledFeed<T extends { readonly date: string }> {
  private editions: readonly T[] = [];
  private checkAfter = 0;
  private failed = false;

  get unavailable() { return this.failed; }
  private pending?: Promise<void>;

  constructor(
    private readonly url: string,
    private readonly parse: (value: unknown) => readonly T[],
    private readonly now = () => new Date(),
    private readonly request = fetch
  ) {}

  async released(): Promise<readonly T[]> {
    if (this.now().getTime() >= this.checkAfter) {
      this.pending ??= this.refresh().finally(() => {
        this.checkAfter = this.now().getTime() + 30_000;
        this.pending = undefined;
      });
      // Serve the last good edition without waiting on a periodic network refresh.
      if (!this.editions.length) await this.pending;
    }
    return this.editions.filter(edition => isReleased(edition.date, this.now()));
  }

  private async refresh() {
    try {
      const response = await this.request(this.url, { signal: AbortSignal.timeout(4000) });
      if (!response.ok || !response.body) throw new Error("Feed HTTP " + response.status);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let bytes = 0;
      let json = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > limit) {
          await reader.cancel();
          throw new Error("Scheduled feed exceeds its size limit");
        }
        json += decoder.decode(value, { stream: true });
      }
      const next = this.parse(JSON.parse(json + decoder.decode()));
      const now = this.now();
      const latest = (items: readonly T[], releasedOnly: boolean) => items
        .filter(item => !releasedOnly || isReleased(item.date, now))
        .map(item => item.date).sort().at(-1) ?? "";
      // A scheduled issue must not displace the last readable one before 18:00.
      if (latest(next, false) >= latest(this.editions, false) &&
          latest(next, true) >= latest(this.editions, true)) {
        this.editions = next;
        this.failed = false;
      } else {
        this.failed = true;
      }
    } catch (error) {
      this.failed = true;
      console.warn("Scheduled feed refresh failed:", error instanceof Error ? error.message : "Unknown error");
    }
  }
}

export class DailyEditionFeed extends ScheduledFeed<Edition> {
  constructor(url: string, now = () => new Date(), request = fetch) {
    super(url, parseDailyFeed, now, request);
  }
}
