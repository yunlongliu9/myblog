export const topics = ["growth", "abroad", "finance", "career", "open"] as const;
export type Topic = typeof topics[number];
export const languages = ["cn", "en", "de"] as const;
export type Language = typeof languages[number];
export const states = ["pending", "payment", "confirmed", "declined", "cancelled", "completed", "expired"] as const;
export type Status = typeof states[number];

export const minute = 60_000;
export const duration = 30 * minute;
export const notice = 2 * 60 * minute;
export const horizon = 90 * 24 * 60 * minute;

export function validTime(start: number, now: number) {
  return Number.isSafeInteger(start) && start % duration === 0 &&
    start >= now + notice && start <= now + horizon;
}

export type Config = {
  accepting: boolean;
  enabled: boolean;
  proposals: boolean;
  slots: number[];
  cents: number;
  mail: boolean;
  summary: boolean;
  stripe: boolean;
  zoom: boolean;
  calendar: boolean;
};

export type Booking = {
  id: string;
  starts: number;
  topic: Topic;
  language: Language;
  status: Status;
  cents: number;
  deadline: number;
  refund: string;
};

export type Listing = Booking & { attention: boolean };

export type Message = { id: number; sender: "owner" | "reader"; body: string; created: number };
export type Detail = Booking & {
  reader: string;
  note: string;
  response: string;
  joinUrl: string;
  checkoutUrl: string;
  summary: string;
  messages: Message[];
  issues: string[];
  waiting: boolean;
};

export function localeTag(locale: string) {
  return locale === "cn" ? "zh-CN" : locale === "de" ? "de-DE" : "en-GB";
}

export function formattedTime(start: number, locale: string, timeZone?: string) {
  return new Intl.DateTimeFormat(localeTag(locale), {
    timeZone, dateStyle: "medium", timeStyle: "short",
  }).format(start);
}

export function price(cents: number, locale: string) {
  return new Intl.NumberFormat(localeTag(locale), {style: "currency", currency: "EUR"}).format(cents / 100);
}
