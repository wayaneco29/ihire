"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ConfigProvider } from "antd";
import { BellIcon, DocumentTextIcon, ArrowUpTrayIcon, HomeIcon, InformationCircleIcon } from "@heroicons/react/24/outline";
import { BrandMark } from "@/components/layout/BrandMark";
import { THEME_PALETTES } from "@/constants/colors";
import { useTheme } from "@/context/ThemeContext";
import styles from "./AuthPageFrame.module.css";

const steps = [
  { icon: DocumentTextIcon, text: "Complete your personal data sheet" },
  { icon: ArrowUpTrayIcon, text: "Upload your required documents" },
  { icon: HomeIcon, text: "Choose a school and position" },
  { icon: BellIcon, text: "Track your status and notifications" },
];

export function AuthPageFrame({ children, title, description, mode = "login" }: Readonly<{
  children: ReactNode;
  title: ReactNode;
  description: ReactNode;
  mode?: "login" | "signup";
}>) {
  const { resolvedTheme } = useTheme();
  const palette = THEME_PALETTES[resolvedTheme];

  return (
    <ConfigProvider theme={{ token: { colorPrimary: palette.primary, controlHeight: 48, borderRadius: 10 } }}>
      <main className={styles.page}>
        <aside className={styles.introduction} aria-label="Southern Leyte recruitment portal">
          <div className={styles.decoration} aria-hidden="true">
            <span className={styles.topArc} />
            <span className={styles.dotGrid} />
            <span className={styles.bottomArc} />
          </div>
          <div className={styles.brand}><BrandMark /></div>
          <div className={styles.message}>
            <h2>Apply once. Follow every step.</h2>
            <p>Register, submit your documents, and track your application from one dashboard.</p>
            <ul>
              {steps.map(({ icon: Icon, text }) => (
                <li key={text}><span><Icon aria-hidden="true" /></span>{text}</li>
              ))}
            </ul>
          </div>
          <div className={styles.accent} aria-hidden="true" />
        </aside>
        <div className={styles.formArea}>
          <div className={styles.content} data-mode={mode}>
            <header className={styles.heading}>
              <h1>{title}</h1>
              <p>{description}</p>
            </header>
            <div className={styles.formCard}>{children}</div>
            <Link className={styles.workflow} href="/workflow">
              <InformationCircleIcon aria-hidden="true" />
              View the applicant workflow
            </Link>
          </div>
        </div>
      </main>
    </ConfigProvider>
  );
}
