import { useSyncExternalStore } from 'react';

export type Locale = 'pt-BR' | 'en';

export const LOCALE_STORAGE_KEY = 'dycth_locale_v1';

const PAGE_TITLES: Record<Locale, string> = {
  'pt-BR': 'DycTh — Simulador 3D de Robótica & IoT',
  en: 'DycTh — 3D Robotics & IoT Simulator',
};

let initialized = false;
let currentLocale: Locale = 'pt-BR';
const listeners = new Set<() => void>();

export function detectBrowserLocale(languages?: readonly string[] | string | null): Locale {
  let list: string[];
  if (typeof languages === 'string') {
    list = [languages];
  } else if (Array.isArray(languages)) {
    list = [...languages];
  } else if (typeof navigator !== 'undefined') {
    list =
      Array.isArray(navigator.languages) && navigator.languages.length > 0
        ? [...navigator.languages]
        : navigator.language
          ? [navigator.language]
          : [];
  } else {
    list = [];
  }

  const primary = list.find((tag) => typeof tag === 'string' && tag.trim().length > 0)?.trim() ?? '';
  if (/^pt(?:[-_]|$)/i.test(primary)) {
    return 'pt-BR';
  }
  return 'en';
}

function syncDocumentLocale(locale: Locale): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
  document.title = PAGE_TITLES[locale];
}

function readStoredLocale(): Locale | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (raw === 'en' || raw === 'pt-BR') return raw;
  } catch {
    /* Ignore storage access errors in private browsing */
  }
  return null;
}

export function initLocale(): Locale {
  if (initialized) return currentLocale;
  initialized = true;
  if (typeof window === 'undefined') {
    // Deterministic Node/SSR default so server-side unit tests don't depend on host OS locale.
    currentLocale = 'pt-BR';
    return currentLocale;
  }
  currentLocale = readStoredLocale() ?? detectBrowserLocale();
  syncDocumentLocale(currentLocale);
  return currentLocale;
}

export function getLocale(): Locale {
  return initLocale();
}

function getServerLocale(): Locale {
  return currentLocale;
}

export function setLocale(next: Locale): void {
  initialized = true;
  if (currentLocale !== next) {
    currentLocale = next;
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      /* Ignore storage write failure in private mode */
    }
  }
  syncDocumentLocale(next);
  for (const listener of listeners) listener();
}

export function toggleLocale(): Locale {
  const next: Locale = getLocale() === 'en' ? 'pt-BR' : 'en';
  setLocale(next);
  return next;
}

export function resetLocaleForTests(next: Locale = 'pt-BR'): void {
  initialized = true;
  currentLocale = next;
  syncDocumentLocale(next);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function tr(pt: string, en: string, locale: Locale = getLocale()): string {
  return locale === 'en' ? en : pt;
}

export function useI18n() {
  const locale = useSyncExternalStore(subscribe, getLocale, getServerLocale);
  const isEn = locale === 'en';
  return {
    locale,
    isEn,
    setLocale,
    toggleLocale,
    tr: (pt: string, en: string) => (isEn ? en : pt),
  };
}
