import type { Metadata } from "next";
import { getSiteUrl, isSearchIndexingEnabled } from "./site-url";

export const SITE_NAME = "Recruitment Portal | Division of Southern Leyte";
export const SITE_DESCRIPTION =
  "Apply for career opportunities and manage recruitment with the Division of Southern Leyte.";

export function createPageMetadata(
  title: string,
  description: string,
  { publicPage = false, path }: { publicPage?: boolean; path?: string } = {},
): Metadata {
  const shareTitle = `${title} | ${SITE_NAME}`;
  const siteUrl = getSiteUrl();
  const canonical = publicPage && path && siteUrl ? new URL(path, siteUrl).href : undefined;
  const index = publicPage && isSearchIndexingEnabled();

  return {
    title: { absolute: shareTitle },
    description,
    robots: { index, follow: index },
    ...(canonical ? { alternates: { canonical } } : {}),
    openGraph: {
      title: shareTitle,
      description,
      siteName: SITE_NAME,
      locale: "en_PH",
      type: "website",
      ...(canonical ? { url: canonical } : {}),
    },
    twitter: { card: "summary", title: shareTitle, description },
  };
}
