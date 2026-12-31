export const levels = ["A1", "A2", "B1", "B2", "C1"] as const;
export type Level = typeof levels[number];
export type TranslationLanguage = "EN" | "CN";
export const categories = {
  word: "词汇", pair: "动词搭配", adj: "形容词", syntax: "句式与从句"
} as const;

// Only annotated sentences carry the last three fields. They also populate
// the study cards, so the cards cannot drift away from the selected version.
export type Sentence =
  | readonly [german: string, english: string, chinese: string]
  | readonly [german: string, english: string, chinese: string,
              kind: keyof typeof categories, highlight: string, note: string];

export interface Edition {
  readonly id: string;
  readonly date: string;
  readonly sourceDate: string;
  readonly sources: readonly { name: string; url: string }[];
  readonly headlines: Record<Level, readonly [title: string, subtitle: string]>;
  readonly sections: readonly {
    readonly title: string;
    readonly titleZh: string;
    // Literal names or numbers to retain in this section in every version.
    readonly anchors: readonly string[];
    readonly text: Record<Level, readonly Sentence[]>;
  }[];
}

export interface EditionResponse {
  readonly edition: Edition;
  readonly navigation: {
    position: number;
    total: number;
    previousId: string | null;
    nextId: string | null;
  };
}
