/* =========================================================
   features/inicio/actions.js — O que os botões do Início fazem.
   ========================================================= */

import { endPastOps, pastSummary, startPastOps } from '../../core/past.js';
import { save } from '../../data/save.js';
import { render } from '../../shared/navigate.js';
import { askConfirm } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';
import { openMonthAheadSheet } from './hero.js';
import { openCatNoticeSheet } from './home.js';
import { openTodoSheet } from './todo.js';

/** Registar o que já passou: liga (o saldo de ontem fica fixo)… */
async function startPast() {
  await save(startPastOps());
  render();
  showToast('Regista o que já passou: o saldo de hoje não muda');
}

/** …ou termina (a âncora passa a saldo inicial). */
async function endPast() {
  const { n } = pastSummary();
  if (n && !(await askConfirm('Já registaste tudo o que passou?', 'Sim, terminar', false, 'Daqui para a frente, um movimento com data de antes muda o saldo de hoje, como em qualquer conta.'))) return;
  await save(endPastOps());
  render();
  showToast(n ? 'Feito: o passado está registado' : 'Começas a partir de hoje');
}

export const actions = {
  'todo-all': () => openTodoSheet(),
  'month-ahead': () => openMonthAheadSheet(),
  'cat-notice': () => openCatNoticeSheet(),
  'cat-notice-ok': async () => { await save([['delete', 'settings', 'catNotice']]); render(); },
  'past-start': startPast,
  'past-end': endPast
};
