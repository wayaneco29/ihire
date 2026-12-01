"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

type AppShellContextValue = {
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  mobileHeaderContent: MobileHeaderContent | null;
  setMobileHeaderContent: (content: MobileHeaderContent | null) => void;
};

export type MobileHeaderContent = {
  title: string;
  subtitle: string;
};

const AppShellContext = createContext<AppShellContextValue | null>(null);

export function AppShellProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileHeaderContent, setMobileHeaderContent] =
    useState<MobileHeaderContent | null>(null);
  const value = useMemo(
    () => ({
      mobileNavOpen,
      setMobileNavOpen,
      mobileHeaderContent,
      setMobileHeaderContent,
    }),
    [mobileHeaderContent, mobileNavOpen],
  );
  return <AppShellContext.Provider value={value}>{children}</AppShellContext.Provider>;
}

export function useAppShell() {
  const context = useContext(AppShellContext);
  if (!context) throw new Error("useAppShell must be used inside AppShellProvider");
  return context;
}
