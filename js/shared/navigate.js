/* =========================================================
   shared/navigate.js — Redesenhar e mudar de ecrã, sem conhecer os ecrãs: quem desenha regista-se ao arrancar
   (app/router.js). Assim uma funcionalidade nunca importa o router.
   ========================================================= */

import { closeDetails, UI } from '../core/state.js';
import { keepFocus } from './a11y.js';
import { SET_PAGES } from './screens.js';

let draw = () => {};
/** Quem desenha o ecrã atual (uma vez, ao arrancar). */
export function setDraw(fn) { draw = fn; }

/** Desenha o ecrã atual, sem perder o foco de quem usa o teclado ou um leitor de ecrã. */
export function render() { keepFocus(draw); }

/** Muda de ecrã, no primeiro nível. `view`: o que já deve vir aberto lá (ex.: { budgetCat: 'Saúde' }). */
export function setTab(tab, view = {}) {
  closeDetails();
  Object.assign(UI, view, { tab });
  location.hash = '#/' + tab;
  render();
  window.scrollTo(0, 0);
}

/** Abre uma página dentro dos Ajustes (Aparência, O teu Início, Os teus dados): ‹ volta aos Ajustes. */
export function openSettingsPage(page) {
  if (!SET_PAGES[page]) return;
  closeDetails();
  UI.tab = 'ajustes';
  UI.setPage = page;
  history.pushState(null, '', '#/ajustes/' + page);
  render();
  window.scrollTo(0, 0);
}
