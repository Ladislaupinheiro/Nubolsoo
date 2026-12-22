/* =========================================================
   shared/theme.js — Leitura/escrita da preferência de tema e resolução claro/escuro/automático.
   ========================================================= */

import { UI } from '../core/state.js';
import { qs } from './dom.js';

const THEME_STORAGE_KEY = 'nubolso-theme';
export const THEME_LABELS = { light: 'Claro', dark: 'Escuro', system: 'Automático' };

export function getStoredThemePref() {
  try { return localStorage.getItem(THEME_STORAGE_KEY) || 'system'; } catch (e) { return 'system'; }
}

function resolveTheme(pref) {
  if (pref === 'system') {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return pref;
}

export function applyTheme(pref) {
  const resolved = resolveTheme(pref);
  document.documentElement.setAttribute('data-theme', resolved);
  const meta = qs('meta[name="theme-color"]');
  if (meta) meta.content = resolved === 'light' ? '#f1f2f5' : '#0b0c10'; // = --bg de cada tema (app.css)
  UI.themePref = pref;
  UI.themeResolved = resolved;
}

export function setThemePref(pref) {
  try { localStorage.setItem(THEME_STORAGE_KEY, pref); } catch (e) {}
  applyTheme(pref);
}
