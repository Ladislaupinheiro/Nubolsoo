/* =========================================================
   features/movimentos/tx-detail.js — Um movimento já guardado: de que recorrente e de quem é, e o que se pode fazer com ele.
   ========================================================= */

import { accountById } from '../../core/balances.js';
import { dayMon, MONTH_NAMES, todayISO } from '../../core/dates.js';
import { formatKz, formatNum } from '../../core/format.js';
import { balanceOn } from '../../core/ledger.js';
import { personById, shortName } from '../../core/people.js';
import { nextOccurrence, ruleRhythm } from '../../core/recurring.js';
import { STATE } from '../../core/state.js';
import { txForMonth } from '../../core/tx.js';
import { escapeHtml } from '../../shared/dom.js';
import { iconChevronRight, iconCopy, iconRepeat, iconSearch, iconTrash } from '../../shared/icons.js';
import { personAvatarHtml } from '../../shared/marks.js';
import { moreItemHtml } from '../../shared/more-menu.js';
import { catDotHtml } from '../../shared/widgets.js';
import { dayWord } from './form-parts.js';

/** "Repete-se todos os meses, dia 12 · Próximo: 12 jan" (movimento de uma recorrente). */
export function ruleBlock(t) {
  const rule = t.recurringId ? STATE.recurring.find((r) => r.id === t.recurringId) : null;
  if (!rule) return '';
  const next = rule.active === false ? null : nextOccurrence(rule);
  const sub = rule.active === false ? 'Está em pausa' : next ? `Próximo: ${dayMon(next)}` : 'Já não se repete';
  return `
    <div class="mv-rule">
      ${iconRepeat}
      <span class="mv-rule__t"><b>Repete-se ${ruleRhythm(rule)}</b><small>${sub}</small></span>
      <button type="button" class="mv-rule__btn" data-action="open-recurring-form" data-id="${rule.id}">Mudar</button>
    </div>
    <button type="button" class="mv-link mv-unlink" data-action="tx-unlink" data-id="${t.id}">Não é desta recorrente</button>`;
}

/** Movimento ligado a uma pessoa (apoio): atalho para a página dela. */
export function personBlock(t) {
  const p = t.personId ? personById(t.personId) : null;
  if (!p) return '';
  return `
    <button type="button" class="mv-rule mv-rule--person" data-action="open-person" data-id="${p.id}">
      ${personAvatarHtml(p, 'avatar--sm')}
      <span class="mv-rule__t"><b>${t.type === 'income' ? 'De' : 'Para'} ${escapeHtml(shortName(p.name))}</b><small>Ver tudo com ${escapeHtml(shortName(p.name))}</small></span>
      ${iconChevronRight}
    </button>`;
}

/** Quanto já foi nessa categoria no mês (uma frase). As ações (Repetir hoje · Ver todas as vezes · Apagar) ficam no ⋮. */
export function actionsBlock(t) {
  if (t.kind === 'adjust') return '';
  const month = t.date.slice(0, 7);
  const same = txForMonth(month).filter((x) => x.type === t.type && x.category === t.category);
  const total = same.reduce((s, x) => s + x.amount, 0);
  const mName = MONTH_NAMES[Number(month.slice(5, 7)) - 1].toLowerCase();
  return `<p class="mv-ctx">Em ${escapeHtml(t.category)} ${t.type === 'income' ? 'recebeste' : 'gastaste'} <b class="v">${formatKz(total)}</b> em ${mName}${same.length > 1 ? `, em ${same.length} movimentos` : ''}.</p>`;
}

/** O ⋮ de um movimento: repetir hoje, ver todas as vezes e, por fim, apagar (com confirmação a manter premido). */
export const txMenuHtml = (t) => {
  const q = t.description || t.category;
  return moreItemHtml(iconCopy, 'Repetir hoje', `data-action="tx-repeat" data-id="${t.id}"`)
    + moreItemHtml(iconSearch, 'Ver todas as vezes', `data-action="tx-find" data-q="${escapeHtml(q)}"`)
    + moreItemHtml(iconTrash, 'Apagar movimento', `data-action="delete-tx" data-id="${t.id}"`);
};

/** O que a confirmação de apagar mostra: o movimento numa linha e o que acontece ao saldo (actions.js usa-o). */
export function deleteTxDetail(t) {
  const acc = t.accountId && !t.offBook ? accountById(t.accountId) : null;
  const where = [t.sub ? `${t.category} › ${t.sub}` : t.category, dayWord(t.date), acc ? acc.name : ''].filter(Boolean);
  const sign = t.type === 'income' ? '+' : '−';
  const dot = catDotHtml(t.category, t.type, '', t.sub).replace(/^<div/, '<span').replace(/<\/div>$/, '</span>');
  let after = '';
  if (acc && t.kind !== 'adjust' && t.date <= todayISO()) {
    const back = balanceOn(acc.id) + (t.type === 'income' ? -t.amount : t.amount);
    after = `<span class="mv-del__after">O saldo de ${escapeHtml(acc.name)} volta a <b class="v">${formatKz(back)}</b>.</span>`;
  }
  return `<span class="mv-del">${dot}<span class="mv-del__t"><b>${escapeHtml(t.kind === 'adjust' ? 'Acerto de saldo' : t.description || t.sub || t.category)}</b><span>${escapeHtml(where.join(' · '))}</span></span><b class="mv-del__v v">${sign}${formatNum(t.amount)}</b></span>${after}`;
}
