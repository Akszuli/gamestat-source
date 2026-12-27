import { detectLanguage, languageNames, type Language } from './i18n';

export function preferredLanguage(fallback?: Language): Language {
  try {
    const value = sessionStorage.getItem('gamestats-session-language') ?? localStorage.getItem('gamestats-language');
    if (value && value in languageNames) return value as Language;
  } catch {}
  return fallback ?? detectLanguage();
}

export function selectSessionLanguage(language: Language) {
  try { sessionStorage.setItem('gamestats-session-language', language); } catch {}
}

export function rememberLanguage(language: Language) {
  try { localStorage.setItem('gamestats-language', language); } catch {}
}

export type DisplayPreferences = {
  reducedMotion: boolean;
  compact: boolean;
  contrast: boolean;
  defaultGame: 'cs' | 'lol' | 'val' | 'cr' | 'tft';
  defaultPeriod: 'today' | 'week' | 'fortnight' | 'connected';
  defaultQueue: 'all' | 'premier' | 'competitive' | 'wingman';
  hideSteamId: boolean;
  accent: 'game' | 'brand';
  historyPageSize: 10 | 25 | 50;
  showSyncDetails: boolean;
};
export const defaultDisplay: DisplayPreferences = { reducedMotion:false, compact:false, contrast:false, defaultGame:'cs', defaultPeriod:'today', defaultQueue:'all', hideSteamId:false, accent:'game', historyPageSize:10, showSyncDetails:true };
export function readDisplay(): DisplayPreferences {
  try {
    const saved = JSON.parse(localStorage.getItem('gamestats-display') ?? '{}');
    return { reducedMotion:saved.reducedMotion === true, compact:saved.compact === true,
      contrast:saved.contrast === true, defaultGame:['cs','lol','val','cr','tft'].includes(saved.defaultGame) ? saved.defaultGame : 'cs',
      defaultPeriod:['today','week','fortnight','connected'].includes(saved.defaultPeriod) ? saved.defaultPeriod : 'today',
      defaultQueue:['all','premier','competitive','wingman'].includes(saved.defaultQueue) ? saved.defaultQueue : 'all',
      hideSteamId:saved.hideSteamId===true, accent:saved.accent==='brand'?'brand':'game',
      historyPageSize:[10,25,50].includes(saved.historyPageSize)?saved.historyPageSize:10,
      showSyncDetails:saved.showSyncDetails!==false };
  } catch { return {...defaultDisplay}; }
}
export function applyDisplay(value: DisplayPreferences) {
  document.body.dataset.motion = value.reducedMotion ? 'reduced' : 'full';
  document.body.dataset.density = value.compact ? 'compact' : 'comfortable';
  document.body.dataset.contrast = value.contrast ? 'high' : 'normal';
  document.body.dataset.accent = value.accent;
}
export function saveDisplay(value: DisplayPreferences) {
  try { localStorage.setItem('gamestats-display', JSON.stringify(value)); } catch {}
  applyDisplay(value);
  window.dispatchEvent(new Event('gamestats-display-changed'));
}

// Make authentication transitions visible even when the next page is cached.
export function refreshNavigate(url: string) {
  document.documentElement.classList.add('refresh-loading');
  window.setTimeout(() => window.location.replace(url), 220);
}
