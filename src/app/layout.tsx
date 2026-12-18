import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Bricolage_Grotesque, Public_Sans } from "next/font/google";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { AppProviders } from "./providers";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/metadata";
import { getSiteUrl } from "@/lib/site-url";
import "./globals.css";

const publicSans = Public_Sans({
  subsets: ["latin"],
  variable: "--font-public-sans",
});

const bricolageGrotesque = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-bricolage-grotesque",
  display: "swap",
});

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  metadataBase: getSiteUrl() ?? null,
  robots: { index: false, follow: false },
  title: {
    default: SITE_NAME,
    template: "%s | Recruitment Portal",
  },
  description: SITE_DESCRIPTION,
  applicationName: "Southern Leyte Recruitment Portal",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={`${publicSans.variable} ${bricolageGrotesque.variable}`}>
      <body className="text-base leading-relaxed">
        <AntdRegistry>
          <AppProviders>{children}</AppProviders>
        </AntdRegistry>
      </body>
    </html>
  );
}
