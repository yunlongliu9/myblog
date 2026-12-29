export type Kind = "score" | "swim" | "tip";
export type Entry = {
  id: number;
  day: string;
  title: string;
  tag: string;
  body: string;
  meters: number | null;
  minutes: number | null;
  visible: number;
  format: string | null;
  revision: number;
};

export const maxAttachment = 12 * 1024 * 1024;
