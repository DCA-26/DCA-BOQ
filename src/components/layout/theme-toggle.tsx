"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

// Light/dark theme switch for the navbar. The actual class on <html> is set
// before paint by the inline script in the root layout (no flash); this button
// only flips it afterwards and persists the choice. Initial state is read from
// the DOM so it always matches what the inline script already applied.
//
// `variant` adapts the styling to its host: "topbar" sits on the light app
// chrome, "dark" sits on the dark sidebar/mobile bar.
export function ThemeToggle({
  variant = "topbar",
  showLabel = false,
}: {
  variant?: "topbar" | "dark";
  showLabel?: boolean;
}) {
  const [isDark, setIsDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
    setMounted(true);
  }, []);

  function toggle() {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {
      // localStorage may be unavailable (private mode / blocked); the toggle
      // still works for the current session.
    }
    setIsDark(next);
  }

  // Render a stable, label-free button until mounted so server and client markup
  // match (avoids hydration mismatch on the icon).
  const dark = mounted && isDark;

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      className={cn(
        "flex items-center gap-2.5 rounded-md transition-colors",
        showLabel ? "w-full px-3 py-2 text-sm" : "h-9 w-9 justify-center",
        variant === "dark"
          ? "text-slate-300 hover:bg-white/5 hover:text-white"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {dark ? (
        <Sun className="h-[18px] w-[18px] shrink-0" />
      ) : (
        <Moon className="h-[18px] w-[18px] shrink-0" />
      )}
      {showLabel && <span>{dark ? "Light mode" : "Dark mode"}</span>}
    </button>
  );
}
