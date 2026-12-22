/* =========================================================
   features/movimentos/form-parts.js — As peças comuns às folhas de um movimento, uma transferência e conferir.
   ========================================================= */

import { addDays, dayMon, todayISO } from '../../core/dates.js';
import { formatKzShort } from '../../core/format.js';
import { balanceOn } from '../../core/ledger.js';
import { escapeHtml } from '../../shared/dom.js';
import { accountDotHtml } from '../../shared/marks.js';

const TYPE_LABEL = { expense: 'Saída', income: 'Entrada', transfer: 'Entre contas' };
export const NOTE_EG = 'Ex: recibo nº 123, para a festa';
/** Despesa · Receita · Entre contas (a transferência só com 2 contas ou mais, e só ao registar). */
export function typeTabsHtml(active, withTransfer) {
  const types = withTransfer ? ['expense', 'income', 'transfer'] : ['expense', 'income'];
  return `<div class="segmented mv-type" id="txTypeSeg" role="tablist" aria-label="Tipo">${types.map((k) =>
    `<button type="button" role="tab" aria-selected="${k === active}" class="${k === active ? `active ${k === 'transfer' ? '' : k}` : ''}" data-type="${k}">${TYPE_LABEL[k]}</button>`).join('')}</div>`;
}

/** "hoje", "ontem" ou "12 dez". */
export const dayWord = (iso) => (iso === todayISO() ? 'hoje' : iso === addDays(todayISO(), -1) ? 'ontem' : dayMon(iso));

/** Uma conta para escolher: o nome e, por baixo, quanto tem (para saber de onde sai). */
export const accountChip = (a, on) => `<button type="button" class="chip mv-acct${on ? ' active' : ''}" data-acc="${a.id}" aria-pressed="${on}">${accountDotHtml(a, 'sm')}<span class="mv-acct__t"><b>${escapeHtml(a.name)}</b><span class="v">${formatKzShort(balanceOn(a.id)).replace('Kz ', '')}</span></span></button>`;

/** O título de uma folha de um movimento: o ícone da categoria e o nome ("Almoço"). */
export const sheetTitle = (iconHtml, text) => `<span class="mv-sh-title">${iconHtml.replace(/^<div/, '<span').replace(/<\/div>$/, '</span>')}<span>${escapeHtml(text)}</span></span>`;

/** "Mais detalhes" fechado diz o que tem lá dentro: "hoje · sem nota", "12 dez · com nota · repete-se dia 12". */
export function moreSummary(form, extra = []) {
  const note = form.note && form.note.value.trim() ? 'com nota' : 'sem nota';
  return [dayWord(form.date.value || todayISO()), note, ...extra].filter(Boolean).join(' · ');
}

/* Os separadores Saída | Entrada | Entre contas passam de uma folha para a outra. A de movimento já abre a de
   transferência; para voltar, esta pede-a aqui, e assim nenhuma das duas depende da outra em círculo. */
let openForm = () => {};
export const setForm = (fn) => { openForm = fn; };
export const switchForm = (type, draft) => openForm(null, type, draft);
