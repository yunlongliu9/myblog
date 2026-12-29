export const categories = ["it", "travel", "investment", "life", "society"] as const;
export type Category = typeof categories[number];

export function isCategory(value: unknown): value is Category {
  return categories.some(category => category === value);
}

export type Option = { value: string; label: string };
export type Topic = Option & { category: "life" | "travel" };
export type Classification = { topic?: string; destination?: string };

export const backdropOpacity = { min: 8, initial: 18, max: 28 };

// Only inline images separate paragraphs. The backdrop belongs to the whole post.
export type ArticleBody = Classification & {
  background?: { id: number; opacity: number };
  paragraphs: string[];
  images: { id: number; caption: string }[];
};
export type Article = ArticleBody & {
  id: number;
  category: Category;
  title: string;
  published: number;
  revision: number;
};

export const articleLimits = { title: 180, text: 100000, caption: 300, images: 20, upload: 48 * 1024 * 1024 };
