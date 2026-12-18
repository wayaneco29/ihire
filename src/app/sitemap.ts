import type { MetadataRoute } from "next";
import { getSiteUrl, isSearchIndexingEnabled, PUBLIC_PAGE_PATHS } from "@/lib/site-url";

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = getSiteUrl();
  if (!siteUrl || !isSearchIndexingEnabled()) return [];
  return PUBLIC_PAGE_PATHS.map((path) => ({ url: new URL(path, siteUrl).href }));
}
