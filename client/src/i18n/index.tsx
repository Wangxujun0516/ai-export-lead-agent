// Lightweight i18n — no external deps, React Context + useT hook
// Two independent language axes:
//   - uiLocale    = user interface (zh-CN | en-US)
//   - aiOutput    = AI analysis/email language (independent of ui)

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { enUS } from './locales/en-US';
import { zhCN } from './locales/zh-CN';

export type Locale = 'zh-CN' | 'en-US';
export type AiOutputLang = 'English' | '简体中文';

const DICT: Record<Locale, Record<string, string>> = {
  'en-US': enUS,
  'zh-CN': zhCN,
};

const UI_KEY = 'aila.ui_locale';
const AI_KEY = 'aila.ai_output_lang';
const DEFAULT_UI: Locale = 'en-US';
const DEFAULT_AI: AiOutputLang = 'English';

export function getStoredUiLocale(): Locale {
  try {
    const v = localStorage.getItem(UI_KEY);
    if (v === 'zh-CN' || v === 'en-US') return v;
  } catch {}
  return DEFAULT_UI;
}

export function getStoredAiLang(): AiOutputLang {
  try {
    const v = localStorage.getItem(AI_KEY);
    if (v === 'English' || v === '简体中文') return v;
  } catch {}
  return DEFAULT_AI;
}

interface I18nCtx {
  ui: Locale;
  setUi: (l: Locale) => void;
  ai: AiOutputLang;
  setAi: (l: AiOutputLang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const Ctx = createContext<I18nCtx | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [ui, setUiState] = useState<Locale>(getStoredUiLocale);
  const [ai, setAiState] = useState<AiOutputLang>(getStoredAiLang);

  const setUi = useCallback((l: Locale) => {
    setUiState(l);
    try { localStorage.setItem(UI_KEY, l); } catch {}
  }, []);

  const setAi = useCallback((l: AiOutputLang) => {
    setAiState(l);
    try { localStorage.setItem(AI_KEY, l); } catch {}
  }, []);

  // t(key, {name: value}) — look up key, then substitute {name} placeholders
  const t = useCallback((key: string, vars?: Record<string, string | number>): string => {
    const dict = DICT[ui];
    let raw = (dict && dict[key]) || (DICT['en-US'] && DICT['en-US'][key]) || key;
    if (vars) {
      for (const k of Object.keys(vars)) {
        raw = raw.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      }
    }
    return raw;
  }, [ui]);

  // Update <html lang> attribute when ui changes
  useEffect(() => {
    document.documentElement.setAttribute('lang', ui);
  }, [ui]);

  return (
    <Ctx.Provider value={{ ui, setUi, ai, setAi, t }}>
      {children}
    </Ctx.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}
