"use client";

import { SessionProvider } from "next-auth/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { ThemeColorSync } from "@/components/theme/theme-color-sync";
import { THEME_LIST } from "@/lib/themes";

/** App-wide client providers: auth session, theming, tooltips. */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ThemeProvider
        attribute="class"
        themes={THEME_LIST}
        defaultTheme="system"
        enableSystem
        disableTransitionOnChange
      >
        <ThemeColorSync />
        <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
      </ThemeProvider>
    </SessionProvider>
  );
}
