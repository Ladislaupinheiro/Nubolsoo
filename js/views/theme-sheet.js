/* =========================================================
   views/theme-sheet.js — O tema (Automático, Escuro, Claro). Vive na página Ajustes › Aparência; quem
   ainda pede a antiga folha do tema ("open-theme-sheet") vai para essa página.
   ========================================================= */

import { getStoredThemePref } from '../core/theme.js';
import { openSettingsPage } from './nav.js';

const THEMES = [['system', 'Automático'], ['dark', 'Escuro'], ['light', 'Claro']];

/** A escolha do tema, em três partes. Cada botão usa a ação "set-theme" (actions.js), que grava e redesenha. */
export function themeSegHtml(labelledBy) {
  const pref = getStoredThemePref();
  return `<div class="segmented aj-theme" role="group"${labelledBy ? ` aria-labelledby="${labelledBy}"` : ' aria-label="Tema"'}>${THEMES.map(([key, label]) => `
    <button type="button" class="${pref === key ? 'active' : ''}" data-action="set-theme" data-theme="${key}" aria-pressed="${pref === key}">${label}</button>`).join('')}
  </div>`;
}

export function openThemeSheet() { openSettingsPage('aparencia'); }
