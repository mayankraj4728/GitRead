"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Flower2, Leaf, Monitor, Moon, Sun, Sunrise, Sunset, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { THEME_COLORS, type ThemeName } from "@/lib/themes";
import { cn } from "@/lib/utils";

interface Option {
  value: ThemeName | "system";
  label: string;
  icon: LucideIcon;
  /** The theme's accent, shown on its background as a preview swatch. */
  accent?: string;
}

/** Grouped by family; a separator goes between groups. */
const GROUPS: Option[][] = [
  [
    { value: "light", label: "Light", icon: Sun, accent: "oklch(0.55 0.14 265)" },
    { value: "dark", label: "Dark", icon: Moon, accent: "oklch(0.72 0.13 265)" },
  ],
  [
    { value: "warm-light", label: "Warm Light", icon: Sunrise, accent: "#9b4923" },
    { value: "warm-dark", label: "Warm Dark", icon: Sunset, accent: "#e88c5e" },
  ],
  [
    { value: "green-light", label: "Green Light", icon: Leaf, accent: "#2e6a44" },
    { value: "green-dark", label: "Green Dark", icon: Leaf, accent: "#7cc594" },
  ],
  [
    { value: "pink-light", label: "Pink Light", icon: Flower2, accent: "#a3375f" },
    { value: "pink-dark", label: "Pink Dark", icon: Flower2, accent: "#f08db3" },
  ],
  [{ value: "system", label: "System", icon: Monitor }],
];

/** A tiny preview: the theme's page color with its accent dot. */
function Swatch({ theme, accent }: { theme: ThemeName; accent: string }) {
  return (
    <span
      aria-hidden
      className="ml-auto grid size-4 shrink-0 place-items-center rounded-full border border-border"
      style={{ backgroundColor: THEME_COLORS[theme] }}
    >
      <span className="size-1.5 rounded-full" style={{ backgroundColor: accent }} />
    </span>
  );
}

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Toggle theme">
          <Sun className="size-[18px] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
          <Moon className="absolute size-[18px] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[11rem]">
        {GROUPS.map((group, i) => (
          <React.Fragment key={group[0].value}>
            {i > 0 && <DropdownMenuSeparator />}
            {group.map(({ value, label, icon: Icon, accent }) => (
              <DropdownMenuItem
                key={value}
                onClick={() => setTheme(value)}
                className={cn(mounted && theme === value && "text-accent")}
              >
                <Icon className="size-4" />
                {label}
                {accent && value !== "system" && <Swatch theme={value} accent={accent} />}
              </DropdownMenuItem>
            ))}
          </React.Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
