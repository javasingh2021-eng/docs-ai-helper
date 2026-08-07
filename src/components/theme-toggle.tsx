import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

const STORAGE_KEY = "docground-theme";

type Theme = "light" | "dark" | "system";

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = theme === "dark" || (theme === "system" && prefersDark);
  root.classList.toggle("dark", isDark);
}

function getStoredTheme(): Theme {
  try {
    return (localStorage.getItem(STORAGE_KEY) as Theme) || "system";
  } catch {
    return "system";
  }
}

export function ThemeToggle({ size = "sm" }: { size?: "sm" | "icon" }) {
  const [theme, setTheme] = useState<Theme>("system");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const stored = getStoredTheme();
    setTheme(stored);
    applyTheme(stored);
    setMounted(true);

    const listener = (event: MediaQueryListEvent) => {
      if (getStoredTheme() === "system") {
        applyTheme("system");
      }
    };
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", listener);
    return () => window.matchMedia("(prefers-color-scheme: dark)").removeEventListener("change", listener);
  }, []);

  const cycle = () => {
    const order: Theme[] = ["light", "dark", "system"];
    const currentIndex = order.indexOf(theme);
    const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % order.length;
    const next = order[nextIndex] ?? "system";
    setTheme(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
    applyTheme(next);
  };

  const label = theme === "dark" ? "Dark" : theme === "light" ? "Light" : "Auto";

  if (!mounted) {
    return (
      <Button variant="ghost" size={size} aria-label="Toggle theme" disabled className="opacity-0">
        <Sun className="h-4 w-4" />
      </Button>
    );
  }

  return (
    <Button
      variant="ghost"
      size={size}
      aria-label={`Theme: ${label}. Click to cycle.`}
      title={`Theme: ${label}`}
      onClick={cycle}
      className="shrink-0"
    >
      {theme === "dark" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
      <span className="sr-only">{label}</span>
    </Button>
  );
}
