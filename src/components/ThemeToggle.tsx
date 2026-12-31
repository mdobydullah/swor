import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { useSettingsStore } from "../stores/settingsStore";
import { IconButton } from "./ui/Button";

export function ThemeToggle() {
  const [mounted, setMounted] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();
  const setStoredTheme = useSettingsStore((s) => s.setTheme);

  // Avoid hydration mismatch: only render after mount
  useEffect(() => setMounted(true), []);

  if (!mounted) return <div className="size-7" />;

  const isDark = resolvedTheme === "dark";

  function toggle() {
    const next = isDark ? "light" : "dark";
    setTheme(next);
    // Settings → Theme and settings export read the stored value
    setStoredTheme(next);
  }

  return (
    <IconButton
      label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      icon={isDark ? <Sun size={15} /> : <Moon size={15} />}
      onClick={toggle}
    />
  );
}
