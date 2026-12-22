/* =========================================================
   features/futuro/parts.js — As peças comuns às metas e às aplicações: palavras, linhas e barras.
   ========================================================= */

import { mon3, monthLow, shortDate, todayISO } from '../../core/dates.js';
import { barPct, formatKz, formatNum } from '../../core/format.js';
import { goalInfo, goalWarnings, potStats, potWarnings } from '../../core/goals.js';
import { goalOfPot, inDaysText, investType, maturityDays, potAvailability, potById, potPillar, potYields } from '../../core/savings.js';
import { STATE } from '../../core/state.js';
import { catIconSvg } from '../../shared/cat-icons.js';
import { escapeHtml } from '../../shared/dom.js';
import { iconAlert, iconCheck, iconOver } from '../../shared/icons.js';
import { tileHtml } from '../../shared/marks.js';
import { compact } from '../../shared/text.js';
import { showToast } from '../../shared/toast.js';

export const signedKz = (v) => `${v >= 0 ? '+' : '−'}${formatKz(Math.abs(v))}`;
export const changeText = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')}%`;
export const rateText = (r) => `${String(r).replace('.', ',')}%`;
export const shortMonth = (k) => `${mon3(k)} ${k.slice(0, 4)}`;
/** Um valor em texto corrido, que "Esconder valores" desfoca. */
export const moneyKz = (v) => `<span class="v">${formatKz(v)}</span>`;

/** O pilar (cor) de uma meta ou aplicação: res, pou ou inv. */
export const PIL = { reserve: 'res', saving: 'pou', invest: 'inv' };

export const goalPil = (goal) => (goal.emergency ? 'res' : 'pou');
/** "até janeiro" (este ano) ou "até ago 2027". */
const untilText = (iso) => (iso.slice(0, 4) === todayISO().slice(0, 4) ? `até ${monthLow(iso.slice(0, 7))}` : `até ${shortMonth(iso.slice(0, 7))}`);

export const AVAIL_WORD = { hand: 'à mão', locked: 'preso', swing: 'pode oscilar' };
/** O que se diz de uma aplicação numa linha: tipo, taxa, quando vence (em breve: âmbar, com ícone) ou se oscila. */
function investSubHtml(p) {
  const t = investType(p.invest);
  const days = maturityDays(p);
  const bits = p.name && p.name.toLowerCase().includes(t.label.toLowerCase()) ? [] : [t.label]; // o tipo, só se o nome ainda não o diz
  if (potYields(p) && p.rate > 0) bits.push(`${rateText(p.rate)}/ano`);
  if (days !== null) bits.push(days < 0 ? `<span class="sv-inl t-warn">${iconAlert}venceu</span>` : days <= 30 ? `<span class="sv-inl t-warn">${iconAlert}vence ${inDaysText(days)}</span>` : `vence ${shortDate(p.maturity)}`);
  else if (potAvailability(p) === 'swing') bits.push('<span class="t-warn">pode oscilar</span>');
  return bits.join(' · ');
}

/** Estado de uma meta em pílula (ícone + palavra). */
export function goalBadge(g, goal) {
  switch (g.status) {
    case 'done': return `<b class="badge badge--good">${iconCheck}${goal.emergency ? 'completo' : 'conseguiste'}</b>`;
    case 'late': return `<b class="badge badge--bad">${iconOver}prazo passou</b>`;
    case 'behind': return `<b class="badge badge--warn">${iconAlert}${g.monthly ? `precisa de <span class="v">${compact(g.monthly)}</span>/mês` : 'atrasada'}</b>`;
    case 'ontrack': return `<b class="badge badge--good">${iconCheck}a tempo</b>`;
    default: return '';
  }
}

/** A linha por baixo da barra de uma meta: até quando e como vai (o atraso com ícone e palavra). */
function goalNote(goal, g) {
  const dl = goal.deadline ? untilText(goal.deadline) : '';
  let st;
  if (g.status === 'done') st = `<span class="sv-inl sv-ok">${iconCheck}${g.value < g.target ? `já usaste <span class="v">${compact(g.target - g.value)}</span>` : 'conseguiste'}</span>`;
  else if (g.status === 'late') st = `<span class="sv-inl t-neg">${iconOver}prazo passou</span>`;
  else if (g.status === 'behind') st = `<span class="sv-inl t-warn">${iconAlert}precisa de mais</span>`;
  else if (g.status === 'ontrack') st = g.monthly ? `<span class="v">${compact(g.monthly)}</span> por mês` : 'a tempo';
  else st = 'sem prazo';
  return [dl, st].filter(Boolean).join(' · ');
}

/** Barra de uma meta na cor do pilar, com um traço onde devias estar hoje. */
export function goalBarHtml(goal, g, cls = '') {
  const tick = g.expected > 0 && g.expected < 1 && g.status !== 'done' && g.status !== 'late' ? `<span class="sv-tick" style="left:${(g.expected * 100).toFixed(1)}%"></span>` : '';
  return `<div class="bar sv-bar${cls}" style="--w:${barPct(g.value, g.target).toFixed(1)}%"><i></i>${tick}</div>`;
}

/** Linha de uma meta: ícone, nome, barra, até quando e como vai; à direita, quanto tens. */
export function goalRowHtml(goal) {
  const g = goalInfo(goal);
  const warn = goalWarnings(goal).length ? `<span class="sv-flag" role="img" aria-label="Tem avisos">${iconAlert}</span>` : '';
  return `
    <button type="button" class="sv-row sv-row--${goalPil(goal)}" data-action="open-goal" data-id="${goal.id}">
      ${tileHtml(goal)}
      <span class="sv-row__body">
        <span class="sv-row__name">${escapeHtml(goal.name)}${warn}</span>
        ${goalBarHtml(goal, g)}
        <span class="sv-row__sub">${goalNote(goal, g)}</span>
      </span>
      <span class="sv-row__end"><b class="v">${compact(g.value)}</b></span>
    </button>`;
}

/** Linha de uma aplicação: o tipo, se está à mão, e a meta a que serve; à direita, quanto vale e quanto rendeu. */
export function potRowHtml(p, withGoal) {
  const s = potStats(p.id);
  const goal = goalOfPot(p);
  const goalBit = !withGoal ? '' : goal ? ` · ${escapeHtml(goal.name)}` : ' · <span class="t-warn">sem meta</span>';
  return `
    <button type="button" class="sv-row sv-row--${PIL[potPillar(p)] || 'inv'}" data-action="open-pot" data-id="${p.id}">
      ${tileHtml(p)}
      <span class="sv-row__body">
        <span class="sv-row__name">${escapeHtml(p.name)}</span>
        <span class="sv-row__sub">${investSubHtml(p)}${goalBit}</span>
      </span>
      <span class="sv-row__end">
        <b class="v">${compact(s.value)}</b>
        ${s.gain !== 0 ? `<small class="v${s.gain > 0 ? ' sv-up' : ''}">${s.gain > 0 ? '+' : '−'}${compact(Math.abs(s.gain))}${s.gainPct !== null ? ` · ${changeText(s.gainPct)}` : ''}</small>` : ''}
      </span>
    </button>`;
}

/** Metas por ordem de atenção: atrasadas, a tempo, sem prazo, concluídas. */
export function goalsInOrder() {
  const order = { late: 0, behind: 1, ontrack: 2, open: 3, done: 4 };
  return STATE.goals
    .map((goal) => ({ goal, g: goalInfo(goal) }))
    .sort((a, b) => order[a.g.status] - order[b.g.status] || (a.goal.deadline || '9999').localeCompare(b.goal.deadline || '9999'))
    .map((x) => x.goal);
}

/** Cabeça de um pilar: o ícone na cor dele e a pergunta. */
export const pillarHead = (pk, icon, label) => `<p class="sv-phead sv-phead--${pk}">${icon}<span>${label}</span></p>`;

export const ICON_POU = catIconSvg('piggy');
export const MOVE_COPY = {
  in: { title: 'Guardaste', cls: 'in' },
  out: { title: 'Retiraste', cls: 'out' }
};

/** Linha do histórico: um ponto (na cor do pilar quando entra), o quê, quando e quanto. `withPot`: junta o nome da aplicação. */
export function moveRowHtml(m, withPot, pk = 'pou') {
  const acc = m.accountId ? STATE.accounts.find((a) => a.id === m.accountId) : null;
  const pot = withPot ? potById(m.potId) : null;
  const sub = [shortDate(m.date), pot ? escapeHtml(pot.name) : '', acc ? escapeHtml(acc.name) : '', m.note ? escapeHtml(m.note) : ''].filter(Boolean).join(' · ');
  const c = m.kind === 'value'
    ? { title: m.amount >= 0 ? 'Rendimento' : 'Desvalorização', cls: m.amount >= 0 ? 'in' : 'out' }
    : MOVE_COPY[m.kind];
  const delta = m.kind === 'out' ? -m.amount : m.amount;
  return `
    <button type="button" class="sv-move" data-action="edit-pot-move" data-id="${m.id}">
      <i class="sv-dot${c.cls === 'in' ? ` sv-c-${pk}` : ''}" aria-hidden="true"></i>
      <span class="sv-move__body"><span class="sv-move__title">${c.title}</span><span class="sv-move__sub">${sub}</span></span>
      <b class="sv-move__amt v${delta > 0 ? ' is-pos' : ''}">${delta >= 0 ? '+' : '−'}${formatNum(Math.abs(delta))}</b>
    </button>`;
}

/** Depois de ligar/criar uma aplicação: se o veículo não serve o prazo da meta, avisa logo. */
export function toastIfWarned(p) {
  const w = potWarnings(potById(p.id) || p);
  if (w.length) setTimeout(() => showToast('Vê o aviso sobre o prazo desta meta', 'warn'), 900);
}
