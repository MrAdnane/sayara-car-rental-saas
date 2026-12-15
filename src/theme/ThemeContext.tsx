import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLanguage } from "../i18n/LanguageContext";
import {
  THEME_STORAGE_KEY,
  nextTheme,
  resolveTheme,
  type Theme,
} from "../lib/theme";

interface ThemeState {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeState | null>(null);

/**
 * The inline script in index.html already set data-theme before the
 * first paint (no flash of the wrong theme), so the initial state
 * simply reads it back. The localStorage fallback only matters if
 * that script was stripped.
 */
function initialTheme(): Theme {
  const applied = document.documentElement.dataset.theme;
  if (applied === "dark" || applied === "light") return applied;
  try {
    return resolveTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return resolveTheme(null);
  }
}

/**
 * Light/dark state, dark by default (see src/lib/theme.ts).
 * Applying a theme is one attribute on <html>: the CSS tokens in
 * index.css do the rest, and color-scheme makes native controls
 * (date pickers, selects, scrollbars) follow.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const transitionTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Private mode: the choice simply will not persist.
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    // Enable the colour transition only for the switch itself, so
    // the first load never animates and hover transitions elsewhere
    // are untouched the rest of the time. index.css defines the
    // .theme-transition rules; reduced motion disables them.
    const root = document.documentElement;
    root.classList.add("theme-transition");
    window.clearTimeout(transitionTimer.current);
    transitionTimer.current = window.setTimeout(() => {
      root.classList.remove("theme-transition");
    }, 300);
    setTheme((current) => nextTheme(current));
  }, []);

  const value = useMemo(
    () => ({ theme, toggleTheme }),
    [theme, toggleTheme],
  );
  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}

/**
 * Sun/moon toggle. Exactly one per screen: public header (desktop
 * and mobile variants are responsive alternatives), dashboard
 * account block, or the protected-route shell. Auth pages reuse
 * the public header, so they get no second toggle.
 */
export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const { t } = useLanguage();
  const dark = theme === "dark";
  const label = dark ? t("theme.toLight") : t("theme.toDark");
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-pressed={dark}
      aria-label={label}
      title={label}
      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-line-dark text-amber transition hover:bg-navy-3 hover:text-white"
    >
      {dark ? (
        // Sun: tap to go light.
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        // Moon: tap to go dark.
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11Z" />
        </svg>
      )}
    </button>
  );
}
