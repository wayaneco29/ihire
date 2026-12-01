"use client";

import { ConfigProvider, theme as antdTheme } from "antd";
import type { ThemeConfig } from "antd";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { useMemo } from "react";
import type { ReactNode } from "react";
import { DESIGN_TOKENS, THEME_PALETTES } from "@/constants/colors";
import { AuthProvider } from "@/context/AuthContext";
import { AppShellProvider } from "@/context/AppShellContext";
import { NotificationProvider } from "@/context/NotificationContext";
import { ThemeProvider, useTheme } from "@/context/ThemeContext";

export function AppProviders({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <ThemeProvider>
      <ThemedAppProviders>{children}</ThemedAppProviders>
    </ThemeProvider>
  );
}

function ThemedAppProviders({ children }: Readonly<{ children: ReactNode }>) {
  const { resolvedTheme } = useTheme();
  const palette = THEME_PALETTES[resolvedTheme];
  const theme = useMemo<ThemeConfig>(
    () => ({
      algorithm:
        resolvedTheme === "dark"
          ? antdTheme.darkAlgorithm
          : antdTheme.defaultAlgorithm,
      token: {
        colorPrimary: palette.primary,
        colorTextLightSolid: palette.onPrimary,
        colorError: palette.danger,
        colorSuccess: palette.success,
        colorWarning: palette.warning,
        colorInfo: palette.info,
        colorTextBase: palette.ink,
        colorTextSecondary: palette.muted,
        colorBgLayout: palette.canvas,
        colorBgContainer: palette.panel,
        colorBorder: palette.lineStrong,
        colorTextPlaceholder: palette.mutedStrong,
        borderRadius: DESIGN_TOKENS.radius.md,
        controlHeight: DESIGN_TOKENS.controlHeight,
        controlHeightSM: DESIGN_TOKENS.controlHeight,
        controlHeightLG: DESIGN_TOKENS.controlHeight,
        fontSize: DESIGN_TOKENS.fontSize,
        fontSizeSM: DESIGN_TOKENS.fontSizeSmall,
        lineHeight: 1.5,
        motion: false,
        fontFamily: DESIGN_TOKENS.fontFamily,
      },
      components: {
        Button: { primaryShadow: "none", defaultShadow: "none" },
        Table: {
          headerBg: palette.panelMuted,
          headerColor: palette.ink,
          rowHoverBg: palette.panelMuted,
          borderColor: palette.line,
          cellFontSize: 16,
          cellFontSizeMD: 16,
          cellFontSizeSM: 16,
          cellPaddingBlock: 16,
          cellPaddingBlockMD: 16,
          cellPaddingBlockSM: 12,
        },
        Select: {
          selectorBg: palette.panel,
          clearBg: palette.panel,
          optionHeight: 44,
          optionFontSize: 16,
          optionActiveBg: palette.panel,
          optionSelectedBg: palette.primaryLight,
          optionSelectedColor: palette.ink,
        },
        DatePicker: {
          hoverBg: palette.panel,
          activeBg: palette.panel,
          // Keep popup dimensions independent of the 44px input height.
          cellWidth: 36,
          cellHeight: 28,
          textHeight: 36,
          withoutTimeCellHeight: 54,
          timeColumnWidth: 56,
          timeColumnHeight: 168,
          timeCellHeight: 28,
        },
        Dropdown: { paddingBlock: 12 },
        Pagination: { itemSize: 44, itemSizeSM: 44 },
        Modal: { titleFontSize: 20 },
        Tag: { fontSizeSM: 14, lineHeightSM: 1.5 },
        Radio: { radioSize: 20, dotSize: 10 },
      },
    }),
    [palette, resolvedTheme],
  );

  return (
    <ConfigProvider
      theme={theme}
      datePicker={{
        classNames: {
          root: "bg-panel! [&.ant-picker-disabled]:bg-panel-muted! [&_.ant-picker-clear]:text-muted-strong!",
          suffix: "text-muted-strong!",
        },
      }}
      select={{
        classNames: {
          root: "bg-panel! text-ink! [&.ant-select-disabled]:bg-panel-muted! [&.ant-select-disabled]:text-disabled!",
          placeholder: "text-muted!",
          suffix: "text-muted-strong!",
          clear: "text-muted-strong!",
          popup: { root: "bg-panel! text-ink!" },
        },
      }}
      modal={{
        classNames: { close: "min-h-11 min-w-11", title: "pr-10" },
        closeIcon: <XMarkIcon className="size-6" />,
      }}
    >
      <AuthProvider>
        <NotificationProvider>
          <AppShellProvider>{children}</AppShellProvider>
        </NotificationProvider>
      </AuthProvider>
    </ConfigProvider>
  );
}
