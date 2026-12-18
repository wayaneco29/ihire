import type { MetadataRoute } from "next";
import { getSiteUrl, isSearchIndexingEnabled } from "@/lib/site-url";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();
  if (!siteUrl || !isSearchIndexingEnabled()) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  // Allow crawling pages so crawlers can read their noindex metadata.
  // Authentication remains responsible for protecting private content.
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/auth/", "/invite/"] },
    sitemap: new URL("/sitemap.xml", siteUrl).href,
  };
}
