import type { Metadata } from "next";

export const SITE_NAME = "Recruitment Portal | Division of Southern Leyte";
export const SITE_DESCRIPTION =
  "Apply for career opportunities and manage recruitment with the Division of Southern Leyte.";

export function createPageMetadata(
  title: string,
  description: string,
  { publicPage = false }: { publicPage?: boolean } = {},
): Metadata {
  const shareTitle = `${title} | ${SITE_NAME}`;

  return {
    title: { absolute: shareTitle },
    description,
    robots: { index: publicPage, follow: publicPage },
    openGraph: {
      title: shareTitle,
      description,
      siteName: SITE_NAME,
      locale: "en_PH",
      type: "website",
    },
    twitter: { card: "summary", title: shareTitle, description },
  };
}
