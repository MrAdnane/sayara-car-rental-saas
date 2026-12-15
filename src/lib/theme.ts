// Light/dark theme choice for the Sayara interface.
//
// Dark is the default: Adnane asked for it explicitly because the
// white surfaces hurt his eyes, and the brand is already a night
// identity (navy header, hero and sidebar). A saved choice in
// localStorage always wins over the default.
//
// The theme itself is applied as data-theme="dark" | "light" on
// <html>; src/index.css redefines the semantic colour tokens under
// [data-theme="dark"], so components never branch on the theme.

export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "sayara-theme";
export const DEFAULT_THEME: Theme = "dark";

/** Only an exact saved "light" opts out of the dark default. */
export function resolveTheme(value: string | null | undefined): Theme {
  return value === "light" ? "light" : DEFAULT_THEME;
}

export function nextTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}
