import { useTheme } from "../theme/useTheme.js";
import { icons } from "./icons.js";

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { resolved, setPreference } = useTheme();
  const current = resolved === "dark" ? "Dark" : "Light";
  return (
    <button
      type="button"
      className="nav-item flex w-full flex-wrap items-center justify-center gap-gutter-sm border border-nav-border px-gutter-sm py-gutter-sm text-label-md lg:justify-between lg:px-gutter-md"
      onClick={() => {
        setPreference(resolved === "dark" ? "light" : "dark");
      }}
    >
      <span className="flex items-center gap-gutter-sm">
        {icons.theme}
        <span className={compact ? "sr-only lg:not-sr-only" : undefined}>Light / Dark</span>
      </span>
      <span className="text-nav-muted">{current}</span>
    </button>
  );
}
