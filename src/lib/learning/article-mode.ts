// Shared URL vocabulary only; no curriculum, storage or Coding Lab imports.
export const ARTICLE_MODES = ["learn", "review", "interview"] as const;
export type ArticleMode = (typeof ARTICLE_MODES)[number];

export function isArticleMode(value: unknown): value is ArticleMode {
  return typeof value === "string" && ARTICLE_MODES.some((mode) => mode === value);
}

export function parseArticleMode(value: unknown): ArticleMode {
  return isArticleMode(value) ? value : "learn";
}

export function articleModeFromSearch(params: Pick<URLSearchParams, "getAll">): ArticleMode {
  const values = params.getAll("mode");
  return values.length === 1 ? parseArticleMode(values[0]) : "learn";
}
