// Configure the canonical production origin explicitly; never infer it from a request.
export function getSiteUrl(): URL | undefined {
  const value = process.env.SITE_URL?.trim();
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password ||
        url.pathname !== "/" || url.search || url.hash ||
        url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      return undefined;
    }
    return url;
  } catch {
    return undefined;
  }
}

export function isSearchIndexingEnabled(): boolean {
  return Boolean(getSiteUrl()) && process.env.SEO_INDEXING_ENABLED === "true";
}

export const PUBLIC_PAGE_PATHS = ["/", "/register"] as const;
