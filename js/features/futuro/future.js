/* =========================================================
   features/futuro/future.js — Futuro: os três pilares (reserva, poupança e investimento), pela intenção do dinheiro.
   Cada pilar tem a sua cor, igual nos dois temas (reserva verde-água, poupança laranja, investimento azul).
   "Quanto tens no Futuro" (o total e uma barra dividida pelos pilares) → Reserva "aguentas um imprevisto?" (cartão
   cheio: os meses de gastos que cobre, num anel, e se está à mão) → Poupança "vais a tempo das metas?" (cada meta
   com a sua barra) → Investimento "quanto rendeu?" (o ganho em grande e cada aplicação).
   Meta (#/futuro/meta/<id>): cartão cheio com quanto tens e Guardar, se chegas a tempo ao ritmo de agora, onde está
   o dinheiro (com os avisos junto de cada aplicação) e como foste guardando. Aplicação (#/futuro/<id>): quanto vale
   e rendeu, o que fazer quando vence e o histórico. Editar e apagar ficam no ⋮ do topo (openFutureMenu).
   ========================================================= */

import { budgetOverview } from '../../core/budget.js';
import { currentMonthKey, monthYear, shiftMonth, todayISO } from '../../core/dates.js';
import { barPct, dec, formatKzShort, formatNum, formatParts, formatPct } from '../../core/format.js';
import {
  avgMonthlyExpense, emergencyCover, goalInfo, goalsNeed, goalWarnings, investSummary, maturingPots, pillarTotals, potStats, savedInMonth,
  savingPace
} from '../../core/goals.js';
import { recurringSplit } from '../../core/rec-insights.js';
import { goalById, goalOfPot, inDaysText, potAvailability, potById, potsOfPillar } from '../../core/savings.js';
import { STATE, UI } from '../../core/state.js';
import { el, escapeHtml, qsa } from '../../shared/dom.js';
import { iconAlert, iconCalendar, iconChevronRight, iconLock, iconPlus, iconShield, iconTrend } from '../../shared/icons.js';
import { bigNum, compact, more } from '../../shared/text.js';
import { ringHtml, wireTips } from '../../shared/viz.js';
import { renderGoal } from './goal-page.js';
import { changeText, goalRowHtml, goalsInOrder, ICON_POU, moneyKz, pillarHead, potRowHtml } from './parts.js';
import { renderPot } from './pot-page.js';

/* ======================= Aparência (metas e aplicações) ======================= */

/** Quanto o plano do Orçamento deixa livre por mês (o que entra − recorrentes − plano). null sem entradas ou sem plano. */
function planRoom() {
  const sp = recurringSplit(todayISO());
  if (!sp.inTotal) return null;
  const o = budgetOverview(currentMonthKey());
  if (!(o.hasPlan && o.total > 0)) return null;
  return Math.round(sp.free - o.total);
}

/* ======================= Futuro ======================= */

export function renderFuture(main) {
  if (UI.goalId) {
    const goal = goalById(UI.goalId);
    if (goal) { renderGoal(main, goal); return; }
    UI.goalId = null;
  }
  if (UI.potId) {
    const p = potById(UI.potId);
    if (p) { renderPot(main, p); return; }
    UI.potId = null;
  }
  const wrap = el('<div class="stack sv"></div>');
  main.appendChild(wrap);
  if (!STATE.goals.length && !STATE.savings.length) { renderEmpty(wrap); return; }
  [heroCard(), reserveCard(), savingCard(), investCard()].filter(Boolean).forEach((c) => wrap.appendChild(c));
  qsa('[data-viz]', wrap).forEach(wireTips);
}

const PILLARS = [['reserve', 'Reserva', 'res'], ['saving', 'Poupança', 'pou'], ['invest', 'Investimento', 'inv']];

/** O que vence nos próximos 30 dias, só destas aplicações. */
function dueHtml(pots) {
  const ids = new Set(pots.map((p) => p.id));
  return maturingPots(30).filter(({ p }) => ids.has(p.id)).map(({ p, days, value }) => `
    <button type="button" class="sv-due" data-action="open-pot" data-id="${p.id}">
      <span class="sv-due__ic">${iconCalendar}</span>
      <span class="sv-due__body"><b>${escapeHtml(p.name)} ${days < 0 ? 'já venceu' : `vence ${inDaysText(days)}`}</b><small><span class="v">${formatNum(value)}</span> · decide o que fazer</small></span>
      ${iconChevronRight}
    </button>`).join('');
}
const potsHtml = (pots) => (pots.length ? `<div class="sv-list">${pots.sort((x, y) => potStats(y.id).value - potStats(x.id).value).map((p) => potRowHtml(p, false)).join('')}</div>` : '');

/* Quanto tens no Futuro — o total, dividido pelos três pilares, e o que guardaste este mês. */
function heroCard() {
  const t = pillarTotals();
  const saved = savedInMonth(currentMonthKey());
  const parts = PILLARS.filter(([k]) => t[k] > 0);
  // As partes do Futuro lado a lado: somam 100% (cada uma arredondada à parte dava 101%).
  const shares = formatParts(PILLARS.map(([k]) => t[k]));
  const pct = (key) => shares[PILLARS.findIndex(([k]) => k === key)];
  const month = saved > 0 ? `<span class="sv-month is-pos"><span class="v">${formatKzShort(saved, true).replace('Kz ', '')}</span> este mês</span>`
    : saved < 0 ? `<span class="sv-month"><span class="v">${formatKzShort(saved).replace('Kz ', '')}</span> este mês</span>`
      : t.total > 0 ? '<span class="sv-month">nada novo este mês</span>' : '';
  const empty = t.total > 0 ? '' : STATE.goals.length ? 'Ainda não guardaste nada. Começa pela reserva, mais abaixo.' : 'Ainda não começaste. Cria uma reserva ou uma meta mais abaixo.';
  return el(`
    <section class="card sv-total" aria-label="Quanto tens no Futuro">
      <div class="card-head"><p class="card__q">Quanto tens no Futuro</p>${month}</div>
      <p class="sv-big"><span class="cur">Kz</span>${bigNum(t.total)}</p>
      ${empty ? `<p class="card__b">${empty}</p>` : ''}
      ${parts.length ? `
      <div class="segbar sv-total__bar" role="img" aria-label="${parts.map(([k, n]) => `${n} ${pct(k)}`).join(', ')}">${parts.map(([k, , c]) => `<span class="sv-c-${c}" style="flex:${t[k]} 1 0"></span>`).join('')}</div>
      <div class="sv-legend3">${parts.map(([k, n, c]) => `<span><i class="sv-c-${c}"></i><em>${n}</em><b>${pct(k)}</b></span>`).join('')}</div>` : ''}
    </section>`);
}

/* Reserva — aguentas um imprevisto? O fundo de emergência em meses de gastos, e se está à mão. */
function emergencyStart() {
  const avg = avgMonthlyExpense();
  const room = planRoom();
  const target = avg > 0 ? Math.ceil((avg * 3) / 1000) * 1000 : 0;
  const months = target && room > 0 ? Math.ceil(target / room) : 0;
  return { target, months, room, html: target ? `
    <div class="sv-kv">
      <div class="kv-row"><span>Gastas por mês, em média</span><b class="v">${formatNum(avg)}</b></div>
      <div class="kv-row"><span>× 3 meses</span><b class="v">${formatNum(target)}</b></div>
      ${room != null ? `<div class="kv-row"><span>O plano deixa livre por mês</span><b class="v${room > 0 ? ' t-pos' : ''}">${formatNum(room)}</b></div>` : ''}
    </div>` : '' };
}
/** A frase de "por onde começar" a reserva. */
const startText = (st) => (st.months ? `Guardando o que o plano deixa livre, tens a reserva completa em ${st.months} ${st.months === 1 ? 'mês' : 'meses'}, em ${monthYear(shiftMonth(currentMonthKey(), st.months))}.`
  : st.room != null ? 'O plano não deixa nada livre: baixa-o um pouco no Orçamento para começares a guardar.' : 'Faz um plano no Orçamento para saberes quanto podes guardar por mês.');

function reserveCard() {
  const em = STATE.goals.find((goal) => goal.emergency);
  const label = 'Reserva · aguentas um imprevisto?';
  if (!em) {
    const st = emergencyStart();
    return el(`
      <section class="card" aria-label="Reserva">
        ${pillarHead('res', iconShield, label)}
        <p class="card__a">Ainda não tens reserva.</p>
        <p class="card__b">${st.target ? `3 meses dos teus gastos são ${moneyKz(st.target)}. ${startText(st)}` : 'Uma reserva de 3 meses dos teus gastos protege-te de um imprevisto.'}</p>
        <button type="button" class="btn btn-block sv-soft" data-action="new-emergency" data-amount="${st.target}">${iconPlus} Criar a reserva</button>
      </section>`);
  }
  const g = goalInfo(em);
  const c = emergencyCover(em);
  const pots = potsOfPillar('reserve');
  const locked = pots.filter((p) => potAvailability(p) !== 'hand').reduce((s, p) => s + potStats(p.id).value, 0);
  const of = `<span class="v">${compact(g.value)}</span> de <span class="v">${compact(g.target)}</span>`;
  let big, sub;
  if (!c) { big = `<span class="cur">Kz</span>${bigNum(g.value)}`; sub = 'Regista os teus gastos durante um mês para saberes quantos meses cobre.'; }
  else if (g.value <= 0) { big = 'Vazia'; sub = `O ideal são 3 a 6 meses dos teus gastos: cerca de ${moneyKz(Math.round(c.avg * 3))}.`; }
  else {
    const miss = Math.max(0, Math.round(c.avg * 3 - g.value));
    big = `${dec(c.months)} ${c.months === 1 ? 'mês' : 'meses'}`;
    sub = c.months < 3 ? `${of}${miss ? ` · faltam <span class="v">${compact(miss)}</span> para 3 meses` : ''}`
      : `${of} · ${c.months >= 6 ? 'já no ideal de 3 a 6 meses' : 'dentro do ideal de 3 a 6 meses'}`;
  }
  const warn = goalWarnings(em).length ? `<span class="sv-flag" role="img" aria-label="Tem avisos">${iconAlert}</span>` : '';
  return el(`
    <section class="card sv-fill sv-fill--res" aria-label="Reserva">
      <p class="sv-fill__head">${iconShield}<span>${label}</span></p>
      <button type="button" class="sv-res" data-action="open-goal" data-id="${em.id}">
        ${ringHtml(barPct(g.value, g.target), `${formatPct(barPct(g.value, g.target))} da reserva`, { cls: 'sv-ring', size: 76, w: 10, color: 'currentColor', track: '0.22' })}
        <span class="sv-res__t"><b>${big}${warn}</b><small>${sub}</small></span>
        ${iconChevronRight}
      </button>
      ${locked > 0 ? `<p class="sv-fill__note">${iconLock}<span><span class="v">${compact(locked)}</span> está preso ou a oscilar: pode não estar à mão</span></p>` : ''}
      ${dueHtml(pots)}
      <button type="button" class="btn btn-block sv-fill__btn" data-action="goal-save" data-id="${em.id}">${iconPlus} Guardar na reserva</button>
    </section>`);
}

/* Poupança — vais a tempo das metas? Cada meta, e o que guardas contra o que pedem. */
function savingCard() {
  const goals = goalsInOrder().filter((goal) => !goal.emergency);
  const loose = potsOfPillar('saving').filter((p) => !goalOfPot(p));
  const label = 'Poupança · vais a tempo das metas?';
  if (!goals.length && !loose.length) {
    return el(`
      <section class="card" aria-label="Poupança">
        ${pillarHead('pou', ICON_POU, label)}
        <p class="card__a">Ainda não tens metas.</p>
        <p class="card__b">Uma meta diz para quê, quanto e até quando. O app diz quanto guardar por mês e avisa se não chegar a tempo.</p>
        <button type="button" class="btn btn-block sv-soft" data-action="new-goal">${iconPlus} Nova meta</button>
      </section>`);
  }
  const by = (st) => goals.filter((goal) => goalInfo(goal).status === st);
  const late = by('late'), behind = by('behind'), ok = by('ontrack'), done = by('done');
  const need = goalsNeed();
  const rows = need.rows.filter((r) => !r.goal.emergency);
  const needTotal = rows.reduce((t, r) => t + r.monthly, 0);
  const pace = savingPace(new Set(potsOfPillar('saving').map((p) => p.id)));
  const avg = pace ? Math.round(pace.avg / 1000) * 1000 : 0;
  const slow = needTotal > 0 && !(pace && avg >= needTotal);
  // A resposta: quantas a tempo e quantas precisam de mais.
  const attention = late.length + behind.length;
  const a = attention ? [ok.length ? `${ok.length} a tempo` : '', `${attention} ${attention === 1 ? 'precisa' : 'precisam'} de mais`].filter(Boolean).join(', ') + '.'
    : slow ? 'Hoje sim, mas o ritmo não chega.' : ok.length ? (ok.length === 1 ? 'Sim, a tempo.' : `Sim, as ${ok.length} a tempo.`) : done.length && done.length === goals.length ? 'Já chegaste a todas.' : 'Sem prazos para cumprir.';
  // Por baixo da resposta, só o que pede atenção (o ritmo que não chega, dinheiro sem destino): as linhas dizem o resto.
  const parts = [];
  if (slow) parts.push(`Pedem <b>${moneyKz(needTotal)} por mês</b>${pace ? `; guardas em média ${moneyKz(avg)}` : ''}.`);
  const looseSum = loose.reduce((t, p) => t + potStats(p.id).value, 0);
  if (looseSum > 0) parts.push(`${moneyKz(looseSum)} está guardado sem destino.`);
  const big = slow ? rows.slice().sort((x, y) => y.monthly - x.monthly)[0] : null;
  const shown = goals.slice(0, 5);
  return el(`
    <section class="card" aria-label="Poupança">
      ${pillarHead('pou', ICON_POU, label)}
      <p class="card__a">${a}</p>
      ${parts.length ? `<p class="card__b">${parts.join(' ')}</p>` : ''}
      ${shown.length ? `<div class="sv-list">${shown.map(goalRowHtml).join('')}</div>` : ''}
      ${dueHtml(potsOfPillar('saving'))}
      ${loose.length ? `<p class="sv-sub">Sem destino</p>${potsHtml(loose)}` : ''}
      ${big ? `<button type="button" class="btn btn-block sv-soft" data-action="edit-goal" data-id="${big.goal.id}">Ajustar ${escapeHtml(big.goal.name)}</button>`
        : `<button type="button" class="btn btn-block sv-soft" data-action="new-goal">${iconPlus} Nova meta</button>`}
    </section>`);
}

/* Investimento — quanto rendeu? O ganho em grande; o que puseste, o que pode oscilar e cada aplicação. */
function investCard() {
  const s = investSummary();
  const label = 'Investimento · quanto rendeu?';
  if (!s.pots.length) {
    return el(`
      <section class="card" aria-label="Investimento">
        ${pillarHead('inv', iconTrend, label)}
        <p class="card__a">Ainda não tens investimentos.</p>
        <p class="card__b">Um depósito a prazo, obrigações, um fundo ou ações sem meta aparecem aqui.</p>
        <button type="button" class="btn btn-block sv-soft" data-action="new-pot">${iconPlus} Nova aplicação</button>
      </section>`);
  }
  const year = todayISO().slice(0, 4);
  const yr = s.yearGain && Math.abs(s.yearGain - s.gain) >= 1 ? `<span class="v">${formatKzShort(s.yearGain, true).replace('Kz ', '')}</span> em ${year}` : '';
  const gain = s.gain
    ? `<p class="sv-gain"><b class="${s.gain > 0 ? 'is-pos' : ''}">${bigNum(s.gain, true)}</b>${s.gainPct !== null || yr ? `<span>${[s.gainPct !== null ? changeText(s.gainPct) : '', yr].filter(Boolean).join(' · ')}</span>` : ''}</p>`
    : '<p class="card__a">Ainda sem rendimento registado.</p>';
  // As linhas dizem o tipo, quando vence e o que pode oscilar; por baixo da resposta, só a dica quando ainda não rendeu.
  return el(`
    <section class="card" aria-label="Investimento">
      ${pillarHead('inv', iconTrend, label)}
      ${gain}
      ${s.gain ? '' : '<p class="card__b">Atualiza o valor das aplicações de vez em quando.</p>'}
      ${dueHtml(s.pots)}
      ${potsHtml(s.pots.slice(0, 5))}
      ${more('Nova aplicação', 'data-action="new-pot"')}
    </section>`);
}

/* Sem metas nem aplicações: por onde começar (a reserva, com as contas feitas). Uma só ação à vista. */
function renderEmpty(wrap) {
  const st = emergencyStart();
  wrap.appendChild(el(`
    <section class="card sv-start" aria-label="Por onde começar" data-first-use>
      ${pillarHead('res', iconShield, 'Por onde começar?')}
      <p class="card__a">${st.target ? `Uma reserva de ${moneyKz(st.target)}.` : 'Uma reserva para imprevistos.'}</p>
      <p class="card__b">${st.target ? startText(st) : 'Protege-te de um imprevisto. Com um mês de movimentos, o app diz quanto juntar.'}</p>
      ${st.html}
      <button type="button" class="btn btn-accent btn-block" data-action="new-emergency" data-amount="${st.target || ''}">${iconPlus} Criar a reserva</button>
      <details class="sv-more">
        <summary>Outra coisa</summary>
        <div class="sv-more__in">${more('Criar uma meta', 'data-action="new-goal"')}${more('Já tenho um investimento', 'data-action="new-pot"')}</div>
      </details>
    </section>`));
}
