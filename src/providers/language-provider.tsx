'use client';

import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { type Lang, type TranslationKey, t } from '@/lib/i18n';

interface LanguageContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  /** Translate a key to the current language */
  tr: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => {},
  tr: (key) => key,
});

const STORAGE_KEY = 'jaxtina-lang';
const LANG_CHANGE_EVENT = 'jaxtina-lang-change';

function subscribeLang(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(LANG_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(LANG_CHANGE_EVENT, callback);
  };
}

function getLangSnapshot(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'en' || stored === 'vi' ? stored : 'en';
  } catch {
    return 'en';
  }
}

function getLangServerSnapshot(): Lang {
  return 'en';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const lang = useSyncExternalStore(
    subscribeLang,
    getLangSnapshot,
    getLangServerSnapshot,
  );

  const setLang = (newLang: Lang) => {
    try {
      localStorage.setItem(STORAGE_KEY, newLang);
    } catch {}
    window.dispatchEvent(new Event(LANG_CHANGE_EVENT));
    // Update <html lang> attribute for a11y and SEO
    document.documentElement.lang = newLang === 'vi' ? 'vi' : 'en';
  };

  const tr = (key: TranslationKey) => t(key, lang);

  return (
    <LanguageContext.Provider value={{ lang, setLang, tr }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
