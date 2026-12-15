import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  LANG_STORAGE_KEY,
  resolveLang,
  translate,
  type Lang,
  type MessageKey,
  type TranslateVars,
} from "../lib/i18n";

interface LanguageState {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: MessageKey, vars?: TranslateVars) => string;
}

const LanguageContext = createContext<LanguageState | null>(null);

function initialLang(): Lang {
  try {
    return resolveLang(window.localStorage.getItem(LANG_STORAGE_KEY));
  } catch {
    return "fr";
  }
}

/**
 * FR/EN language state. French by default, persisted in
 * localStorage, and reflected on <html lang> for screen readers
 * and browser translation prompts. Layout never mirrors: both
 * languages are left-to-right.
 */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Private mode: the choice simply will not persist.
    }
  }, [lang]);

  const setLang = useCallback((next: Lang) => setLangState(next), []);
  const t = useCallback(
    (key: MessageKey, vars?: TranslateVars) => translate(lang, key, vars),
    [lang],
  );

  const value = useMemo(
    () => ({ lang, setLang, t }),
    [lang, setLang, t],
  );
  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageState {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used inside LanguageProvider");
  }
  return ctx;
}

/** FR | EN segmented toggle, as on Atlas Fleet. */
export function LanguageToggle({ dark = true }: { dark?: boolean }) {
  const { lang, setLang } = useLanguage();
  const base =
    "min-h-11 min-w-11 px-1.5 text-sm font-bold transition-colors";
  const active = dark
    ? "bg-blue text-white"
    : "bg-navy text-white";
  const idle = dark
    ? "text-cloud-muted hover:text-white"
    : "text-muted hover:text-heading";
  return (
    <div
      role="group"
      aria-label="Français / English"
      className={`inline-flex overflow-hidden rounded-lg border ${
        dark ? "border-line-dark" : "border-line"
      }`}
    >
      {(["fr", "en"] as const).map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={lang === code}
          onClick={() => setLang(code)}
          className={`${base} ${lang === code ? active : idle}`}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
