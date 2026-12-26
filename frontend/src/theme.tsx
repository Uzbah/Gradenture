import { IconButton, Tooltip, useThemeContext } from "@radix-ui/themes";
import Icon from "./components/Icon";

// Light / dark mode. main.tsx applies the saved choice before the first render (no flash);
// the toggle flips Radix's root Theme in place and remembers it in this browser.
export type Mode = "light" | "dark";
const KEY = "theme";

/** Dark is the brand default; a saved choice wins. */
export function savedMode(): Mode {
  return localStorage.getItem(KEY) === "light" ? "light" : "dark";
}

/** <html> gets the class too, so the page background, scrollbars and native pickers match. */
export function applyMode(mode: Mode) {
  document.documentElement.classList.remove("light", "dark");
  document.documentElement.classList.add(mode);
  // the phone's status bar, in the installed app; same colors as the page background in index.css
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", mode === "light" ? "#F1EFE9" : "#0B0B0B");
}

export function ThemeToggle() {
  const { appearance, onAppearanceChange } = useThemeContext();
  const next: Mode = appearance === "light" ? "dark" : "light";
  const label = `Switch to ${next} mode`;
  return (
    <Tooltip content={label}>
      <IconButton variant="ghost" color="gray" aria-label={label} onClick={() => {
        localStorage.setItem(KEY, next);
        applyMode(next);
        onAppearanceChange(next);
      }}>
        <Icon name={next === "light" ? "sun" : "moon"} size={18} />
      </IconButton>
    </Tooltip>
  );
}
