export const categories = ["it", "travel", "investment", "life"] as const;
export type Category = typeof categories[number];

export function isCategory(value: unknown): value is Category {
  return categories.some(category => category === value);
}

// Each image separates two text fields. Either field can be empty.
export type ArticleBody = {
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
