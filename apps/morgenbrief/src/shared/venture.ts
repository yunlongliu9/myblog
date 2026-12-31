export type Language = "DE" | "CN" | "EN";

export interface Signal {
  readonly sources: readonly { name: string; url: string; period: string; event?: boolean }[];
  readonly copy: Record<Language, {
    topic: string;
    title: string;
    evidence: string;
    analysis: string;
    watch: string;
  }>;
}

export interface Issue {
  readonly date: string;
  readonly signals: readonly Signal[];
}

export interface VentureResponse {
  readonly issues: readonly Issue[];
  readonly publicationDate: string;
  readonly unavailable: boolean;
}
