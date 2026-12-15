/* =========================================================
   views/savings.js — Futuro: os três pilares (reserva, poupança e investimento), pela intenção do dinheiro.
   "Quanto tens no Futuro?" (o total, dividido pelos pilares) → Reserva "Estás protegido?" (o fundo de emergência
   em meses de despesas e se está à mão) → Poupança "Vais a tempo das metas?" (cada meta e o que guardas contra
   o que pedem) → Investimento "Quanto rendeu?" (o que puseste, o que rendeu, o que pode oscilar).
   Meta (#/futuro/meta/<id>): quanto tens, se chegas a tempo ao ritmo de agora, onde está o dinheiro (com os avisos
   junto de cada aplicação) e como foste guardando. Aplicação (#/futuro/<id>): quanto vale e rendeu, o que fazer
   quando vence e o histórico. Cada título é a pergunta que o cartão responde; a frase no fim é a resposta.
   ========================================================= */

import { CAT_ICON_ORDER, catIconSvg, guessCatIcon } from '../core/cat-icons.js';
import { CATEGORY_PALETTE } from '../core/constants.js';
import { colorVar, nextColor, tintStyle } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { MONTH_NAMES } from '../core/constants.js';
import { budgetOverview } from '../core/budget.js';
import { currentMonthKey, formatKz, formatKzCompact, formatNum, monthsBack, shiftMonth, shortDate, todayISO } from '../core/format.js';
import { iconAlert, iconArrowIn, iconArrowOut, iconCalendar, iconCheck, iconChevronRight, iconOver, iconPlus, iconTrend } from '../core/icons.js';
import { recurringSplit } from '../core/rec-insights.js';
import {
  INVEST_TYPES, avgMonthlyExpense, defaultPillar, emergencyCover, goalById, goalChangeInMonth, goalForecast, goalInfo, goalMoves, goalReachedMoveId,
  goalOfPot, goalValueAt, goalWarnings, goalsNeed, inDaysText, investSummary, investType, isoInMonths, maturingPots, maturityDays, monthlyYield, movesFor,
  pillarTotals, potAvailability, potById, potStats, potWarnings, potYields, potsOfGoal, potsOfPillar, savedInMonth, savingPace
} from '../core/savings.js';
import { divergingColumnsHtml, goalPathHtml, wireTips } from '../ui/viz.js';
import { paceBarHtml } from './budget.js';
import { STATE, UI, loadState } from '../core/state.js';
import { render } from '../router.js';
import { askConfirm, closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { fitAmountInput } from '../ui/widgets.js';
import { accountChipsHtml, dateFieldHtml, moreFieldsHtml, noteFieldHtml, singleChoice, wireDate } from './form-parts.js';

const signed = (v) => `${v >= 0 ? '+' : '−'}${formatKz(Math.abs(v))}`;
const pctText = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')}%`;
const rateText = (r) => `${String(r).replace('.', ',')}%`;
const monthName = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1];
const low = (k) => monthName(k).toLowerCase();
const mon3 = (k) => low(k).slice(0, 3);
const monthYear = (k) => `${low(k)} de ${k.slice(0, 4)}`;
const shortMonth = (k) => `${mon3(k)} ${k.slice(0, 4)}`;
const short = (v) => formatKzCompact(v).replace('Kz ', '');
const dec = (v) => String(v).replace('.', ',');
const listText = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
const head = (q, sub = '') => `<div class="card-head card-head--stack"><h2>${q}</h2>${sub ? `<p class="card-head__sub">${sub}</p>` : ''}</div>`;
/** A resposta no fim de cada cartão; um problema leva ícone e cor (nunca só a cor). */
const TONE = { bad: ' flow__answer--bad', warn: ' flow__answer--warn' };
const answer = (html, tone = '') => `<p class="flow__answer${TONE[tone] || ''}">${tone === 'bad' ? iconOver : tone === 'warn' ? iconAlert : ''}<span>${html}</span></p>`;

/* ======================= Aparência (metas e aplicações) ======================= */

const ICON_RULES = [
  [/emergenc|imprevist|reserva|almofada/, 'piggy'],
  [/viage|ferias|lisboa|dubai|brasil|praia/, 'plane'],
  [/carro|viatura|mota/, 'car'],
  [/casa|terreno|obra|apartamento|renda/, 'home'],
  [/estud|propina|faculdade|universidade|curso|mestrado/, 'cap'],
  [/casament|lobolo|alambamento|festa|aniversar/, 'gift'],
  [/telemovel|iphone|telefone/, 'phone'],
  [/computador|portatil|laptop|macbook/, 'laptop'],
  [/negocio|loja|kitanda/, 'briefcase'],
  [/filho|bebe|crianca/, 'baby'],
  [/cofre|guardado|em casa/, 'piggy']
];
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function guessIcon(name, invest) {
  const n = norm(name);
  const hit = ICON_RULES.find(([re]) => re.test(n));
  if (hit) return hit[1];
  if (invest) return investType(invest).icon;
  const cat = guessCatIcon(name);
  return cat === 'tag' ? 'sprout' : cat;
}
/** Ícone de uma meta ou aplicação: o escolhido, ou deduzido do nome (e do tipo, nas aplicações). */
const itemIcon = (x) => x.icon || guessIcon(x.name, x.invest && x.invest !== 'cash' ? x.invest : null);
const itemColor = (x) => x.color || CATEGORY_PALETTE[0];

/** Azulejo de uma meta ou aplicação. */
export function tileHtml(x, size = '') {
  const c = itemColor(x);
  return `<div class="cat-dot${size ? ' cat-dot--' + size : ''}" style="${tintStyle(c)}">${catIconSvg(itemIcon(x))}</div>`;
}

const AVAIL_WORD = { hand: 'à mão', locked: 'preso', swing: 'pode oscilar' };

function investSubHtml(p) {
  const t = investType(p.invest);
  const days = maturityDays(p);
  const bits = [t.label];
  if (potYields(p) && p.rate > 0) bits.push(`${rateText(p.rate)}/ano`);
  if (days !== null) bits.push(days < 0 ? '<span class="t-warn">venceu</span>' : days <= 30 ? `<span class="t-warn">vence ${inDaysText(days)}</span>` : `vence ${shortDate(p.maturity)}`);
  return bits.join(' · ');
}

/** Estado de uma meta em ícone + palavra. */
function goalBadge(g, goal) {
  switch (g.status) {
    case 'done': return `<b class="badge badge--good">${iconCheck}${goal.emergency ? 'completo' : 'conseguiste'}</b>`;
    case 'late': return `<b class="badge badge--bad">${iconOver}prazo passou</b>`;
    case 'behind': return `<b class="badge badge--warn">${iconAlert}atrasada</b>`;
    case 'ontrack': return `<b class="badge badge--good">${iconCheck}a tempo</b>`;
    default: return '';
  }
}

/** A linha por baixo da barra: quanto tens, e o que conta a seguir (por mês, o prazo, os meses que cobre). */
function goalNote(goal, g) {
  const of = `${formatNum(g.value)} de ${formatNum(g.target)}`;
  const dl = goal.deadline ? shortMonth(goal.deadline.slice(0, 7)) : '';
  if (g.status === 'done') return g.value < g.target ? `${of} · já usaste ${formatNum(g.target - g.value)}` : of;
  if (goal.emergency) {
    const c = emergencyCover(goal);
    if (c) return `${of} · cobre ${dec(c.months)} de ${dec(c.targetMonths)} meses de despesas`;
  }
  if (g.status === 'late') return `${of} · o prazo era ${dl}`;
  if (g.monthly) return `${of} · ${formatNum(g.monthly)} por mês até ${dl}`;
  return `${of} · sem prazo`;
}

/** Linha de uma meta: barra com o traço de "hoje" (onde devias estar), cor pelo estado. Também no Início. */
export function goalRowHtml(goal) {
  const g = goalInfo(goal);
  const warn = goalWarnings(goal).length ? `<span class="sv-flag" aria-label="Tem avisos">${iconAlert}</span>` : '';
  const status = g.status === 'late' ? 'over' : g.status === 'behind' ? 'ahead' : 'ok';
  const c = goal.emergency && g.status !== 'done' ? emergencyCover(goal) : null;
  const badge = c ? `<b class="badge">${dec(c.months)} ${c.months === 1 ? 'mês' : 'meses'}</b>` : goalBadge(g, goal);
  return `
    <button type="button" class="bd-cat" data-action="open-goal" data-id="${goal.id}">
      ${tileHtml(goal, 'sm')}
      <span class="bd-cat__body">
        <span class="bd-cat__top"><b class="bd-cat__name">${escapeHtml(goal.name)}${warn}</b>${badge}</span>
        ${paceBarHtml(g.value, g.target, g.status === 'late' || g.status === 'done' ? 0 : g.expected || 0, status)}
        <small>${goalNote(goal, g)}</small>
      </span>
    </button>`;
}

/** Linha de uma aplicação: o tipo, se está à mão, e a meta a que serve. */
function potRowHtml(p, withGoal) {
  const s = potStats(p.id);
  const goal = goalOfPot(p);
  const goalBit = !withGoal ? '' : goal ? ` · ${escapeHtml(goal.name)}` : ' · <span class="t-warn">sem meta</span>';
  return `
    <button type="button" class="kp-row sv-pot" data-action="open-pot" data-id="${p.id}">
      ${tileHtml(p, 'sm')}
      <span class="kp-row__body">
        <span class="kp-row__name">${escapeHtml(p.name)}</span>
        <span class="kp-row__sub">${investSubHtml(p)}${goalBit}</span>
      </span>
      <span class="sv-row__end">
        <span class="kp-row__amount">${formatNum(s.value)}</span>
        ${s.gain !== 0 ? `<span class="t-foot ${s.gain > 0 ? 't-pos' : 't-neg'}">${s.gain > 0 ? '+' : '−'}${formatNum(Math.abs(s.gain))}${s.gainPct !== null ? ` · ${pctText(s.gainPct)}` : ''}</span>` : ''}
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

/** Quanto o plano do Orçamento deixa livre por mês (o que entra − recorrentes − plano). null sem entradas ou sem plano. */
function planRoom() {
  const sp = recurringSplit(todayISO());
  if (!sp.inTotal) return null;
  const o = budgetOverview(currentMonthKey());
  if (!(o.hasPlan && o.total > 0)) return null;
  return Math.round(sp.free - o.total);
}

/* ======================= Navegação ======================= */

export function openGoal(id) {
  closeSheet();
  UI.tab = 'futuro';
  UI.goalId = id;
  UI.potId = null;
  UI.goalMovesAll = false;
  history.pushState(null, '', '#/futuro/meta/' + id);
  render();
  window.scrollTo(0, 0);
}

export function openPot(id) {
  closeSheet();
  UI.tab = 'futuro';
  UI.potId = id;
  UI.goalId = null;
  history.pushState(null, '', '#/futuro/' + id);
  render();
  window.scrollTo(0, 0);
}

/* ======================= Futuro ======================= */
/* Os três pilares, cada um com a sua pergunta (pela intenção do dinheiro, potPillar em core/savings.js):
   "Quanto tens no Futuro?" (o total, dividido) → Reserva "Estás protegido?" → Poupança "Vais a tempo das metas?"
   → Investimento "Quanto rendeu?". Em cada um, as suas aplicações e o que vence em breve. */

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
  const wrap = el('<div class="stack an"></div>');
  main.appendChild(wrap);
  if (!STATE.goals.length && !STATE.savings.length) { renderEmpty(wrap); return; }
  [heroCard(), reserveCard(), savingCard(), investCard()].filter(Boolean).forEach((c) => wrap.appendChild(c));
  qsa('[data-viz]', wrap).forEach(wireTips);
}

const PILLARS = [['reserve', 'Reserva', 'an-seg--reserve'], ['saving', 'Poupança', 'an-seg--saving'], ['invest', 'Investimento', 'an-seg--invest']];

/** O que vence nos próximos 30 dias, só destas aplicações. */
function dueHtml(pots) {
  const ids = new Set(pots.map((p) => p.id));
  return maturingPots(30).filter(({ p }) => ids.has(p.id)).map(({ p, days, value }) => `
    <button type="button" class="sv-due" data-action="open-pot" data-id="${p.id}">
      <span class="sv-due__ic">${iconCalendar}</span>
      <span class="sv-due__body"><b>${escapeHtml(p.name)} ${days < 0 ? 'já venceu' : `vence ${inDaysText(days)}`}</b><small>${formatNum(value)} · decide o que fazer</small></span>
      ${iconChevronRight}
    </button>`).join('');
}
const potsHtml = (pots) => (pots.length ? `<div class="sv-pots">${pots.sort((x, y) => potStats(y.id).value - potStats(x.id).value).map((p) => potRowHtml(p, false)).join('')}</div>` : '');

/* Quanto tens no Futuro? — o total, dividido pelos três pilares, e o que guardaste este mês. */
function heroCard() {
  const t = pillarTotals();
  const saved = savedInMonth(currentMonthKey());
  const parts = PILLARS.filter(([k]) => t[k] > 0);
  const pct = (v) => (t.total > 0 ? Math.round((v / t.total) * 100) : 0);
  const text = saved > 0 ? `Este mês guardaste <b>${formatKz(saved)}</b>.` : saved < 0 ? `Este mês tiraste <b>${formatKz(-saved)}</b>.` : 'Este mês ainda não guardaste nada.';
  return el(`
    <section class="card" aria-label="Quanto tens no Futuro">
      ${head('Quanto tens no Futuro?', 'Reserva, poupança e investimento')}
      <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(t.total)}</p>
      ${parts.length ? `
      <div class="an-bar" role="img" aria-label="${parts.map(([k, n]) => `${n} ${pct(t[k])}%`).join(', ')}">${parts.map(([k, , cls]) => `<i class="an-seg ${cls}" style="flex:${t[k]} 1 0"></i>`).join('')}</div>
      <div class="an-lg">${PILLARS.map(([k, n, cls]) => `
        <div class="an-lg__row"><i class="an-seg ${cls}"></i><span class="an-lg__name"><b>${n}</b></span><b class="an-lg__v">${formatKz(t[k])}</b><span class="an-lg__p">${pct(t[k])}%</span></div>`).join('')}
      </div>` : ''}
      ${answer(text)}
    </section>`);
}

/* Reserva — Estás protegido? O fundo de emergência em meses de despesas, e se está à mão. */
function emergencyStart() {
  const avg = avgMonthlyExpense();
  const room = planRoom();
  const target = avg > 0 ? Math.ceil((avg * 3) / 1000) * 1000 : 0;
  const months = target && room > 0 ? Math.ceil(target / room) : 0;
  return { target, html: target ? `
    <div class="bd-room">
      <div class="bd-room__row"><span>Gastas por mês, em média</span><b>${formatNum(avg)}</b></div>
      <div class="bd-room__row"><span>× 3 meses</span><b>${formatNum(target)}</b></div>
      ${room != null ? `<div class="bd-room__row bd-room__row--sum"><span>O plano deixa livre por mês</span><b class="${room > 0 ? 'rc-pos' : 'rc-neg'}">${formatNum(room)}</b></div>` : ''}
    </div>
    ${answer(months ? `Guardando o que o plano deixa, tens a reserva completa em <b>${months} ${months === 1 ? 'mês' : 'meses'}</b>, em ${monthYear(shiftMonth(currentMonthKey(), months))}.` : room != null ? 'O plano não deixa nada livre: baixa-o um pouco no Orçamento para começares a guardar.' : 'Faz um plano no Orçamento para saberes quanto podes guardar por mês.')}` : '' };
}

function reserveCard() {
  const em = STATE.goals.find((goal) => goal.emergency);
  if (!em) {
    const s = emergencyStart();
    return el(`
      <section class="card" aria-label="Reserva">
        ${head('Estás protegido?', 'A reserva para imprevistos: 3 a 6 meses das tuas despesas')}
        ${s.html || answer('Ainda não tens reserva. Uma reserva de 3 meses das tuas despesas protege-te de um imprevisto.', 'warn')}
        <button type="button" class="btn btn-block btn-accent" data-action="new-emergency" data-amount="${s.target}">Criar a reserva</button>
      </section>`);
  }
  const g = goalInfo(em);
  const c = emergencyCover(em);
  const pots = potsOfPillar('reserve');
  const locked = pots.filter((p) => potAvailability(p) !== 'hand').reduce((s, p) => s + potStats(p.id).value, 0);
  let text, tone = '';
  if (!c) text = 'Regista os teus gastos durante um mês para saberes quantos meses a reserva cobre.';
  else if (c.months < 3) {
    tone = 'warn';
    const miss = Math.max(0, Math.round(c.avg * 3 - g.value));
    text = `Cobre <b>${dec(c.months)} ${c.months === 1 ? 'mês' : 'meses'}</b> das tuas despesas: o ideal são 3 a 6.${miss ? ` Faltam ${formatKz(miss)} para 3 meses.` : ''}`;
  } else text = `<b>Sim.</b> Cobre ${dec(c.months)} meses das tuas despesas${c.months >= 6 ? ': já estás no ideal.' : ', dentro do ideal de 3 a 6.'}`;
  if (locked > 0) { tone = tone || 'warn'; text += ` ${formatKz(locked)} está preso ou a oscilar: no dia do imprevisto pode não estar à mão.`; }
  return el(`
    <section class="card" aria-label="Reserva">
      ${head('Estás protegido?', 'Reserva · o fundo de emergência')}
      <div class="bd-cats">${goalRowHtml(em)}</div>
      ${dueHtml(pots)}
      ${potsHtml(pots)}
      ${answer(text, tone)}
      <button type="button" class="btn btn-block rc-soft" data-action="goal-save" data-id="${em.id}">${iconPlus} Guardar na reserva</button>
    </section>`);
}

/* Poupança — Vais a tempo das metas? Cada meta, e o que guardas contra o que pedem. */
function savingCard() {
  const goals = goalsInOrder().filter((goal) => !goal.emergency);
  const loose = potsOfPillar('saving').filter((p) => !goalOfPot(p));
  if (!goals.length && !loose.length) {
    return el(`
      <section class="card" aria-label="Poupança">
        ${head('Vais a tempo das metas?', 'Poupança · dinheiro com destino')}
        ${answer('Uma meta diz para quê, quanto e até quando. Dizemos quanto guardar por mês e avisamos se não chegar a tempo.')}
        <button type="button" class="btn btn-block rc-soft" data-action="new-goal">${iconPlus} Criar meta</button>
      </section>`);
  }
  const by = (s) => goals.filter((goal) => goalInfo(goal).status === s);
  const names = (xs) => listText(xs.map((goal) => `<b>${escapeHtml(goal.name)}</b>`));
  const late = by('late'), behind = by('behind'), ok = by('ontrack'), done = by('done');
  const parts = [];
  if (behind.length) parts.push(`${names(behind)} ${behind.length === 1 ? 'está atrasada' : 'estão atrasadas'}.`);
  if (late.length) parts.push(`O prazo de ${names(late)} já passou.`);
  if (ok.length) parts.push(`${names(ok)} ${ok.length === 1 ? 'vai' : 'vão'} a tempo.`);
  if (done.length) parts.push(`Já chegaste a ${names(done)}.`);
  // O que as metas pedem por mês contra o que guardas nelas (uma só resposta).
  const need = goalsNeed();
  const rows = need.rows.filter((r) => !r.goal.emergency);
  const needTotal = rows.reduce((s, r) => s + r.monthly, 0);
  const pace = savingPace(new Set(potsOfPillar('saving').map((p) => p.id)));
  const avg = pace ? Math.round(pace.avg / 1000) * 1000 : 0;
  let tone = behind.length || late.length ? 'warn' : '';
  let act = '';
  if (needTotal > 0) {
    if (pace && avg >= needTotal) parts.push(`As metas pedem ${formatKz(needTotal)} por mês e guardas em média ${formatKz(avg)}: chega.`);
    else {
      tone = 'warn';
      const big = rows.slice().sort((a, b) => b.monthly - a.monthly)[0];
      parts.push(`As metas pedem <b>${formatKz(needTotal)} por mês</b>${pace ? `; guardas em média ${formatKz(avg)}. Faltam ${formatKz(needTotal - avg)} por mês, ou dá mais tempo a ${escapeHtml(big.goal.name)}` : ''}.`);
      act = `<button type="button" class="btn btn-block rc-soft" data-action="edit-goal" data-id="${big.goal.id}">Ajustar ${escapeHtml(big.goal.name)}</button>`;
    }
  }
  const looseSum = loose.reduce((s, p) => s + potStats(p.id).value, 0);
  if (looseSum > 0) parts.push(`${formatKz(looseSum)} está guardado sem destino.`);
  const withTick = goals.some((goal) => { const s = goalInfo(goal).status; return s === 'ontrack' || s === 'behind'; });
  return el(`
    <section class="card" aria-label="Poupança">
      ${head('Vais a tempo das metas?', withTick ? 'Poupança · o traço é onde devias estar hoje' : 'Poupança · cada meta e quanto já tens')}
      ${goals.length ? `<div class="bd-cats">${goals.map(goalRowHtml).join('')}</div>` : ''}
      ${dueHtml(potsOfPillar('saving'))}
      ${loose.length ? `<p class="sv-sub">Sem destino</p>${potsHtml(loose)}` : ''}
      ${parts.length ? answer(parts.join(' '), tone) : ''}
      ${act || `<button type="button" class="btn btn-block rc-soft" data-action="new-goal">${iconPlus} Nova meta</button>`}
    </section>`);
}

/* Investimento — Quanto rendeu? O que puseste, o que rendeu (ao todo e este ano) e o que pode oscilar. */
function investCard() {
  const s = investSummary();
  if (!s.pots.length) {
    return el(`
      <section class="card" aria-label="Investimento">
        ${head('Quanto rendeu?', 'Investimento · dinheiro posto a render, sem meta')}
        ${answer('Ainda não tens investimentos. Um depósito a prazo, obrigações, um fundo ou ações sem meta aparecem aqui.')}
        <button type="button" class="btn btn-block rc-soft" data-action="new-pot">${iconPlus} Nova aplicação</button>
      </section>`);
  }
  const year = todayISO().slice(0, 4);
  const sign = (v) => `${v >= 0 ? '+' : '−'}${formatNum(Math.abs(v))}`;
  const risky = s.pots.filter((p) => investType(p.invest).risky && potStats(p.id).value > 0);
  const locked = s.pots.filter((p) => potAvailability(p) === 'locked').reduce((t, p) => t + potStats(p.id).value, 0);
  const bits = [];
  bits.push(s.gain > 0 ? `Rendeu <b>${formatKz(s.gain)}</b>${s.gainPct !== null ? ` (${pctText(s.gainPct)})` : ''} sobre os ${formatKz(s.contributed)} que puseste.`
    : s.gain < 0 ? `Perdeu <b>${formatKz(-s.gain)}</b> sobre os ${formatKz(s.contributed)} que puseste.` : 'Ainda sem rendimento registado: atualiza o valor das aplicações de vez em quando.');
  if (locked > 0) bits.push(`${formatKz(locked)} está preso até ao vencimento.`);
  if (risky.length) bits.push(`${listText(risky.map((p) => escapeHtml(p.name)))} ${risky.length === 1 ? 'pode' : 'podem'} cair de um mês para o outro.`);
  return el(`
    <section class="card" aria-label="Investimento">
      ${head('Quanto rendeu?', 'Investimento · dinheiro posto a render, sem meta')}
      <div class="mv-tiles an-tiles an-tiles--3">
        <div><span>Vale hoje</span><b>${formatNum(s.value)}</b></div>
        <div><span>Rendeu</span><b class="${s.gain > 0 ? 't-pos' : s.gain < 0 ? 't-neg' : ''}">${sign(s.gain)}</b></div>
        <div><span>Em ${year}</span><b class="${s.yearGain > 0 ? 't-pos' : s.yearGain < 0 ? 't-neg' : ''}">${sign(s.yearGain)}</b></div>
      </div>
      ${dueHtml(s.pots)}
      ${potsHtml(s.pots)}
      ${answer(bits.join(' '), risky.length ? 'warn' : '')}
      <button type="button" class="btn btn-block rc-soft" data-action="new-pot">${iconPlus} Nova aplicação</button>
    </section>`);
}

/* Sem metas nem aplicações: por onde começar (o fundo de emergência, com as contas feitas). */
function renderEmpty(wrap) {
  const st = emergencyStart();
  wrap.appendChild(el(`
    <section class="card bd-intro">
      <h2>Reserva, poupança e investimento</h2>
      <p>A reserva protege-te de um imprevisto, a poupança leva-te às metas e o investimento põe dinheiro a render. Começa pela reserva.</p>
    </section>`));
  if (st.target) {
    wrap.appendChild(el(`
      <section class="card" aria-label="Por onde começar">
        ${head('Por onde começar?', 'Uma reserva para imprevistos: 3 meses das tuas despesas')}
        ${st.html}
      </section>`));
  }
  wrap.appendChild(el(`
    <div class="stack an-acts">
      <button type="button" class="btn btn-accent btn-block" data-action="new-emergency" data-amount="${st.target || ''}">Criar a reserva</button>
      <button type="button" class="btn btn-block" data-action="new-goal">Criar uma meta</button>
      <button type="button" class="btn btn-block" data-action="new-pot">Já tenho um investimento</button>
    </div>`));
}

/* ======================= Página da meta ======================= */

function renderGoal(main, goal) {
  const g = goalInfo(goal);
  const pots = potsOfGoal(goal.id);
  const wrap = el('<div class="stack an"></div>');
  main.appendChild(wrap);
  const cur = currentMonthKey();
  const f = goalForecast(goal);
  const c = goal.emergency ? emergencyCover(goal) : null;
  const edit = `data-action="edit-goal" data-id="${goal.id}"`;

  // Quanto já tens: valor, barra com "hoje" e os números que contam.
  const kicker = goal.emergency ? 'Fundo de emergência' : goal.deadline ? `Meta · até ${monthYear(goal.deadline.slice(0, 7))}` : 'Meta · sem prazo';
  const left = goal.deadline && g.daysLeft != null && g.daysLeft >= 0 ? Math.max(1, Math.round(g.daysLeft / 30.4)) : 0;
  const tiles = [];
  if (g.status !== 'done') tiles.push(`<div><span>Faltam</span><b>${formatNum(g.remaining)}</b></div>`);
  if (c) tiles.push(`<div><span>Cobre</span><b>${dec(c.months)} ${c.months === 1 ? 'mês' : 'meses'}</b></div>`);
  if (g.monthly) tiles.push(`<div><span>Por mês</span><b>${formatNum(g.monthly)}</b></div>`);
  if (left) tiles.push(`<div><span>Tempo</span><b>${left} ${left === 1 ? 'mês' : 'meses'}</b></div>`);
  const status = g.status === 'late' ? 'over' : g.status === 'behind' ? 'ahead' : 'ok';
  wrap.appendChild(el(`
    <section class="card" aria-label="Quanto já tens">
      <div class="bd-hero__top"><p class="an-kicker">${kicker}</p>${goalBadge(g, goal)}</div>
      <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(g.value)}</p>
      <div class="bd-used"><span>de <b>${formatNum(g.target)}</b></span><span>${Math.floor(g.pct)}%</span></div>
      ${paceBarHtml(g.value, g.target, g.status === 'late' || g.status === 'done' ? 0 : g.expected || 0, status, true)}
      ${tiles.length ? `<div class="mv-tiles an-tiles${tiles.length === 3 ? ' an-tiles--3' : ''}">${tiles.join('')}</div>` : ''}
    </section>`));

  // Vais chegar a tempo? O caminho mês a mês e para onde vai ao ritmo de agora.
  if (g.status !== 'done' && goal.target > 0) wrap.appendChild(goalPathCard(goal, g, f, c));

  // Onde está o dinheiro? Cada aplicação, com o aviso junto dela.
  const warns = goalWarnings(goal);
  const where = el(`
    <section class="card" aria-label="Onde está o dinheiro desta meta">
      ${head('Onde está o dinheiro?', goal.emergency ? 'Para imprevistos: seguro e à mão' : goal.deadline && g.daysLeft != null && g.daysLeft <= 365 ? 'Para menos de 1 ano: seguro e à mão' : '')}
      <div class="sv-pots">
        ${pots.length ? pots.map((p) => potRowHtml(p) + warns.filter((w) => w.potId === p.id).map((w) => `<p class="sv-inline-warn">${iconAlert}<span>${escapeHtml(w.text)}</span></p>`).join('')).join('')
          : '<p class="t-foot sv-where-empty">Ao tocares em <b>Guardar</b>, o valor fica como dinheiro guardado desta meta. Não precisas de mais nada.</p>'}
      </div>
      <button type="button" class="btn btn-block rc-soft" data-action="goal-link-pot" data-id="${goal.id}">${iconPlus} Está noutro sítio?</button>
    </section>`);
  wrap.appendChild(where);

  // Como foste guardando? As variações de cada mês e os movimentos.
  const moves = goalMoves(goal);
  if (moves.length) {
    const start = (goal.createdAt || moves[moves.length - 1].date).slice(0, 7);
    const span = Math.min(6, Math.max(2, monthsDiff(start, cur) + 1));
    const rows = monthsBack(span, cur).map((k) => {
      const v = goalChangeInMonth(goal, k);
      return { label: mon3(k), value: v, current: k === cur, tip: `${monthName(k)}: ${v >= 0 ? '+' : '−'}${formatKz(Math.abs(v))}` };
    });
    const withIn = rows.filter((r) => r.value > 0 && !r.current).length;
    const past = rows.filter((r) => !r.current).length;
    const reached = goalReachedMoveId(goal);
    const all = UI.goalMovesAll || moves.length <= 5;
    const list = (all ? moves : moves.slice(0, 5)).map((m) => (m.id === reached ? `<div class="kp-mark">${iconCheck} Meta atingida · ${shortDate(m.date)}</div>` : '') + moveRowHtml(m, pots.length > 1)).join('');
    const card = el(`
      <section class="card" aria-label="Como foste guardando">
        ${head('Como foste guardando?', 'Entradas, saídas e rendimentos desta meta, por mês')}
        ${divergingColumnsHtml(rows, short)}
        <div class="kp-timeline">${list}</div>
        ${all ? '' : `<button type="button" class="btn btn-block rc-soft" data-action="goal-moves-all">Ver os ${moves.length} movimentos</button>`}
        ${g.status !== 'done' && past >= 2 ? answer(withIn === past ? `Guardaste em todos os ${past} meses. Continua assim.` : `Guardaste em ${withIn} dos ${past} meses. Um valor fixo por mês, logo depois do salário, torna a meta certa.`) : ''}
      </section>`);
    wrap.appendChild(card);
  }

  wrap.appendChild(el(`
    <div class="menu-list">
      <button type="button" class="menu-row" ${edit}>
        <span class="menu-row__label">Editar meta<span>Nome, valor, prazo, ícone e cor</span></span>${iconChevronRight}
      </button>
      <button type="button" class="menu-row" data-action="delete-goal" data-id="${goal.id}">
        <span class="menu-row__label t-neg">Eliminar meta</span>
      </button>
    </div>`));
  qsa('[data-viz]', wrap).forEach(wireTips);
}

const monthsDiff = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

/** "Vais chegar a tempo?" (ou, sem prazo, "Quando chegas lá?") — o caminho e a resposta ao ritmo de agora. */
function goalPathCard(goal, g, f, c) {
  const cur = currentMonthKey();
  const start = (goal.createdAt || todayISO()).slice(0, 7);
  const first = monthsDiff(start, cur) > 0 ? start : shiftMonth(cur, -1);
  const dlKey = goal.deadline ? goal.deadline.slice(0, 7) : null;
  const reach = f && f.reach ? f.reach : null;
  // O eixo vai até ao prazo (ou até onde chega ao ritmo de agora, se for depois), no máximo 3 anos à frente.
  let endKey = dlKey || reach || shiftMonth(cur, 12);
  if (reach && reach > endKey) endKey = reach;
  if (monthsDiff(cur, endKey) > 36) endKey = shiftMonth(cur, 36);
  if (endKey <= cur) endKey = shiftMonth(cur, 1);
  const n = monthsDiff(first, endKey) + 1;
  const curIdx = monthsDiff(first, cur);
  const keys = Array.from({ length: curIdx + 1 }, (_, i) => shiftMonth(first, i));
  const values = keys.map((k) => (k === cur ? g.value : goalValueAt(goal, `${k}-31`)));
  const d = {
    values, n, cur: curIdx, target: goal.target, rate: f ? f.rate : 0,
    deadline: dlKey && dlKey >= first ? monthsDiff(first, dlKey) : null,
    tips: keys.map((k, i) => `${monthName(k)}${k === cur ? ' (hoje)' : ''}: ${formatKz(values[i])}`),
    start: mon3(first), end: shortMonth(endKey)
  };
  const rate = f && f.rate > 0 ? formatKz(Math.round(f.rate)) : '';
  const paceWord = f && f.months === 1 ? 'No último mês juntaste' : `Nos últimos ${f ? f.months : 3} meses juntaste`;
  let text, tone = '';
  if (g.status === 'late') {
    tone = 'bad';
    text = `<b>O prazo passou.</b> Faltam ${formatKz(g.remaining)}.${rate ? ` Ao ritmo de agora (${rate} por mês) chegas em ${monthYear(reach)}.` : ''} Muda o prazo para teres um plano novo.`;
  } else if (!goal.deadline) {
    text = rate ? `${paceWord} <b>${rate} por mês</b>: chegas aos ${formatKz(goal.target)} em <b>${monthYear(reach)}</b>.` : `Ainda sem ritmo: guarda um valor fixo por mês e dizemos quando chegas lá.`;
    if (c && c.months < 3) text += ' O ideal é cobrir 3 a 6 meses de despesas.';
  } else if (!rate) {
    tone = g.status === 'behind' ? 'warn' : '';
    text = `Guarda <b>${formatKz(g.monthly)} por mês</b> até ${monthYear(dlKey)} para chegares a tempo.`;
  } else if (f.late > 0) {
    tone = 'warn';
    text = `<b>${g.status === 'ontrack' ? 'Hoje sim, mas ao ritmo de agora não.' : 'Ao ritmo de agora, não.'}</b> ${paceWord} <b>${rate} por mês</b>: chegas em <b>${monthYear(reach)}</b>, ${f.late} ${f.late === 1 ? 'mês' : 'meses'} depois. Com <b>${formatKz(g.monthly)} por mês</b> chegas em ${low(dlKey)}.`;
  } else {
    text = `<b>Sim.</b> ${paceWord} ${rate} por mês: chegas em ${monthYear(reach)}${f.late < 0 ? `, ${-f.late} ${f.late === -1 ? 'mês' : 'meses'} antes do prazo` : ', mesmo a tempo'}.`;
  }
  const legend = `
    <div class="rc-legend">
      <span><i class="rc-key sv-key sv-key--path"></i>juntaste</span>
      ${d.rate > 0 ? '<span><i class="rc-key sv-key sv-key--proj"></i>a este ritmo</span>' : ''}
      ${d.deadline != null ? '<span><i class="rc-key sv-key sv-key--pace"></i>ritmo para chegar a tempo</span>' : ''}
    </div>`;
  const title = goal.deadline ? 'Vais chegar a tempo?' : 'Quando chegas lá?';
  return el(`
    <section class="card" aria-label="${title}">
      ${head(title, 'O que juntaste mês a mês, e para onde vais a este ritmo')}
      ${goalPathHtml(d, short, { aria: `${formatKz(g.value)} de ${formatKz(goal.target)}` })}
      ${legend}
      ${answer(text, tone)}
    </section>`);
}

/* ======================= Página da aplicação ======================= */

function renderPot(main, p) {
  const s = potStats(p.id);
  const t = investType(p.invest);
  const yields = potYields(p);
  const goal = goalOfPot(p);
  const mDays = maturityDays(p);
  const wrap = el('<div class="stack an"></div>');
  main.appendChild(wrap);

  // Quanto vale e quanto rendeu.
  const yieldM = monthlyYield(p);
  const kicker = [t.label, p.rate > 0 && yields ? `${rateText(p.rate)} ao ano` : '', AVAIL_WORD[potAvailability(p)]].filter(Boolean).join(' · ');
  const tiles = [];
  if (yields) {
    tiles.push(`<div><span>Puseste</span><b>${formatNum(s.contributed)}</b></div>`);
    tiles.push(`<div><span>Rendeu</span><b class="${s.gain > 0 ? 'pos' : s.gain < 0 ? 'rc-neg' : ''}">${s.gain > 0 ? '+' : s.gain < 0 ? '−' : ''}${formatNum(Math.abs(s.gain))}</b></div>`);
    if (yieldM) tiles.push(`<div><span>Por mês</span><b>≈ ${formatNum(yieldM)}</b></div>`);
  }
  const firstMove = movesFor(p.id).slice(-1)[0];
  let text = '';
  if (yields && s.gain !== 0 && s.gainPct !== null) text = `${s.gain > 0 ? 'Rendeu' : 'Perdeu'} <b>${pctText(s.gainPct).replace('+', '').replace('−', '')}</b>${firstMove ? ` desde ${shortDate(firstMove.date)}` : ''}.${yieldM ? ` À taxa de ${rateText(p.rate)} ao ano, rende ≈ ${formatKz(yieldM)} por mês (bruto).` : ''}`;
  else if (yields) text = 'Ainda sem rendimento registado. Quando o banco te disser quanto vale, toca em <b>Atualizar valor</b>.';
  else text = 'Dinheiro posto de parte, sem rendimento: podes usá-lo quando precisares.';
  wrap.appendChild(el(`
    <section class="card" aria-label="Quanto vale">
      <p class="an-kicker">${kicker}</p>
      <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(s.value)}</p>
      ${tiles.length ? `<div class="mv-tiles an-tiles${tiles.length === 3 ? ' an-tiles--3' : ''}">${tiles.join('')}</div>` : ''}
      ${answer(text, yields && s.gain < 0 ? 'warn' : '')}
    </section>`));

  // Vence em breve (ou já venceu): o que fazer com o dinheiro.
  const due = mDays !== null && mDays <= 30 && s.value > 0;
  if (due) wrap.appendChild(maturityCard(p, s, mDays, goal));

  // Para que é este dinheiro? (Sem meta e a vencer, a escolha já está no cartão de cima.)
  if (goal || !due) wrap.appendChild(el(goal ? `
    <div class="menu-list">
      <button type="button" class="menu-row" data-action="open-goal" data-id="${goal.id}">
        <span class="menu-row__label">Serve a meta<span>${escapeHtml(goal.name)} · ${Math.floor(goalInfo(goal).pct)}% de ${formatKz(goal.target)}</span></span>${iconChevronRight}
      </button>
      <button type="button" class="menu-row" data-action="pot-goal" data-id="${p.id}">
        <span class="menu-row__label">Mudar de meta</span>${iconChevronRight}
      </button>
    </div>` : `
    <section class="card" aria-label="Para que é este dinheiro">
      ${head('Para que é este dinheiro?', 'Sem meta, não sabes se chega para alguma coisa')}
      <button type="button" class="btn btn-block rc-soft" data-action="pot-goal" data-id="${p.id}">Ligar a uma meta</button>
    </section>`));

  potWarnings(p).forEach((w) => wrap.appendChild(el(`<p class="flow__answer flow__answer--warn sv-warn-card">${iconAlert}<span>${escapeHtml(w.text)}</span></p>`)));

  const action = (attrs, ic, label) => `
    <button type="button" class="kp-action" ${attrs}><span class="kp-action__ic">${ic}</span>${label}</button>`;
  // "Guardar" é a ação principal do ecrã (botão flutuante); aqui ficam só as secundárias.
  const secondary = [
    s.value > 0 ? action(`data-action="pot-move" data-kind="out" data-id="${p.id}"`, iconArrowOut, 'Retirar') : '',
    yields ? action(`data-action="pot-move" data-kind="value" data-id="${p.id}"`, iconTrend, 'Atualizar valor') : ''
  ].join('');
  if (secondary) wrap.appendChild(el(`<div class="kp-actions">${secondary}</div>`));

  const moves = movesFor(p.id);
  const card = el(`<section class="card" aria-label="O que aconteceu">${head('O que aconteceu?')}<div class="kp-timeline"></div></section>`);
  const list = qs('.kp-timeline', card);
  if (!moves.length) list.appendChild(el('<p class="t-foot">Ainda sem movimentos. Toca em Guardar para começar.</p>'));
  moves.forEach((m) => list.appendChild(el(moveRowHtml(m))));
  wrap.appendChild(card);

  wrap.appendChild(el(`
    <div class="menu-list">
      <button type="button" class="menu-row" data-action="edit-pot" data-id="${p.id}">
        <span class="menu-row__label">Editar aplicação<span>Nome, tipo${yields ? ', taxa, vencimento' : ''}, meta, ícone e cor</span></span>${iconChevronRight}
      </button>
      <button type="button" class="menu-row" data-action="delete-pot" data-id="${p.id}">
        <span class="menu-row__label t-neg">Eliminar aplicação</span>
      </button>
    </div>`));
}

/** Vence amanhã (ou já venceu): renovar, juntar a uma meta ou levantar. */
function maturityCard(p, s, days, goal) {
  const em = STATE.goals.find((x) => x.emergency && goalInfo(x).status !== 'done');
  const when = days < 0 ? `Venceu a ${shortDate(p.maturity)}` : days === 0 ? 'Vence hoje' : `Vence ${inDaysText(days)}`;
  const opts = [];
  if (!goal && em) {
    const rem = goalInfo(em).remaining;
    opts.push(`<button type="button" class="sv-opt sv-opt--main" data-action="pot-set-goal" data-id="${p.id}" data-goal="${em.id}"><b>Juntar ao ${escapeHtml(em.name.toLowerCase().startsWith('fundo') ? em.name.charAt(0).toLowerCase() + em.name.slice(1) : em.name)}</b><small>${s.value >= rem ? `Fica completo (faltam ${formatNum(rem)})` : `Faltam ${formatNum(rem)} para o completar`}</small></button>`);
  } else if (!goal) {
    opts.push(`<button type="button" class="sv-opt sv-opt--main" data-action="pot-goal" data-id="${p.id}"><b>Ligar a uma meta</b><small>Para saberes para que serve</small></button>`);
  }
  opts.push(`<button type="button" class="sv-opt" data-action="edit-pot" data-id="${p.id}"><b>Renovar</b><small>Muda o vencimento${monthlyYield(p) ? `: continua a render ≈ ${formatNum(monthlyYield(p))} por mês` : ''}</small></button>`);
  opts.push(`<button type="button" class="sv-opt" data-action="pot-move" data-kind="out" data-id="${p.id}"><b>Levantar para uma conta</b><small>O dinheiro volta ao teu saldo</small></button>`);
  let text = goal ? `Serve ${escapeHtml(goal.name)}. Se renovares, continua a contar para a meta.` : 'Este dinheiro não tem meta.';
  if (!goal && em) {
    const gi = goalInfo(em);
    text += ` O ${escapeHtml(em.name.charAt(0).toLowerCase() + em.name.slice(1))} está a <b>${Math.floor(gi.pct)}%</b>: com este dinheiro ${s.value >= gi.remaining ? 'fica completo' : 'fica mais perto'}, e já sem prazo para o levantar.`;
  }
  return el(`
    <section class="card sv-due-card" aria-label="${when}">
      ${head(`${when}: o que fazer?`, `${shortDate(p.maturity)} · ${formatKz(s.value)} ${days < 0 ? 'estão' : 'ficam'} livres`)}
      <div class="sv-opts">${opts.join('')}</div>
      ${answer(text)}
    </section>`);
}

const MOVE_COPY = {
  in: { title: 'Guardaste', ic: iconArrowIn, cls: 'in' },
  out: { title: 'Retiraste', ic: iconArrowOut, cls: 'out' }
};
/** Linha do histórico. `withPot`: junta o nome da aplicação (no histórico de uma meta com várias). */
function moveRowHtml(m, withPot) {
  const acc = m.accountId ? STATE.accounts.find((a) => a.id === m.accountId) : null;
  const pot = withPot ? potById(m.potId) : null;
  const sub = [shortDate(m.date), pot ? escapeHtml(pot.name) : '', acc ? escapeHtml(acc.name) : '', m.note ? escapeHtml(m.note) : ''].filter(Boolean).join(' · ');
  const c = m.kind === 'value'
    ? { title: m.amount >= 0 ? 'Rendimento' : 'Desvalorização', ic: iconTrend, cls: m.amount >= 0 ? 'gain' : 'loss' }
    : MOVE_COPY[m.kind];
  const delta = m.kind === 'out' ? -m.amount : m.amount;
  return `
    <button type="button" class="kp-entry" data-action="edit-pot-move" data-id="${m.id}">
      <span class="kp-entry__ic ${c.cls}">${c.ic}</span>
      <span class="kp-entry__body"><span class="kp-entry__title">${c.title}</span><span class="kp-entry__sub">${sub}</span></span>
      <span class="kp-entry__amount${m.kind === 'value' ? (delta >= 0 ? ' t-pos' : ' t-neg') : ''}">${signed(delta)}</span>
    </button>`;
}

/** Conta do último movimento com conta (o hábito repete-se), ou a primeira conta. */
function lastAccountFor(potIds) {
  const m = STATE.savingMoves.filter((x) => potIds.includes(x.potId)).sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')))
    .find((x) => x.accountId && STATE.accounts.some((a) => a.id === x.accountId));
  return m ? m.accountId : (STATE.accounts[0] ? STATE.accounts[0].id : '');
}

async function saveMove(move) {
  await DB.put('savingMoves', move);
  await loadState();
}

/** Depois de ligar/criar uma aplicação: se o veículo não serve o prazo da meta, avisa logo. */
function toastIfWarned(p) {
  const w = potWarnings(potById(p.id) || p);
  if (w.length) setTimeout(() => showToast('Atenção: vê o aviso sobre o prazo desta meta', 'warn'), 900);
}

/* ======================= Criar / editar meta ======================= */

const DEADLINE_OPTS = [['', 'Sem prazo'], ['6', '6 meses'], ['12', '1 ano'], ['24', '2 anos'], ['pick', 'Escolher…']];

/**
 * Folha de meta. Enquanto não houver fundo de emergência, a opção aparece recomendada.
 * `draft` (nova meta): { name, target, deadline, emergency } já preenchidos (ex.: guardar para uma anual das Recorrentes).
 */
export function openGoalSheet(goalId, draft = {}) {
  const existing = goalId ? goalById(goalId) : null;
  let color = existing ? itemColor(existing) : nextColor(STATE.goals.length);
  let icon = existing && existing.icon ? existing.icon : null; // null = segue o nome
  const curDeadline = existing ? existing.deadline || null : draft.deadline || null;
  const emergency = existing ? !!existing.emergency : !!draft.emergency;
  // Só há um fundo de emergência: a opção aparece se ainda não existir (ou se é esta a meta).
  const otherEmergency = STATE.goals.some((g) => g.emergency && (!existing || g.id !== existing.id));
  const avg = avgMonthlyExpense();
  const suggest = avg > 0 ? [3, 6].map((n) => [avg * n, `${n} meses · ${formatKz(avg * n)}`]) : [];

  const body = el(`
    <form class="stack" id="goalForm">
      <div class="cat-preview"><div class="cat-dot cat-dot--lg" id="goalPreview"></div></div>
      <div class="field"><label>Para quê?</label><input class="input" type="text" name="name" maxlength="30" placeholder="Ex: Viagem, Carro, Propinas" value="${existing ? escapeHtml(existing.name) : escapeHtml(draft.name || '')}" required></div>
      ${otherEmergency ? '' : `<label class="check-row"><input type="checkbox" name="emergency" ${emergency ? 'checked' : ''}> <span>É o fundo de emergência${existing ? '' : ' <span class="opt">· recomendado para começar</span>'}</span></label>`}
      <div class="field">
        <label>Quanto queres juntar?</label>
        <input class="input" type="number" inputmode="decimal" step="0.01" min="0" name="target" placeholder="Kz" value="${existing && existing.target ? existing.target : !existing && draft.target ? draft.target : ''}">
        ${suggest.length ? `<div class="chip-group hidden" id="goalSuggest">${suggest.map(([v, l]) => `<button type="button" class="chip" data-v="${v}">${l}</button>`).join('')}</div>` : ''}
        <span id="goalHint"></span>
      </div>
      <div class="field">
        <label>Até quando? <span class="opt">(opcional)</span></label>
        <div class="chip-group" id="goalDeadline">
          ${curDeadline ? `<button type="button" class="chip active" data-dl="keep">${shortDate(curDeadline)}</button>` : ''}
          ${DEADLINE_OPTS.map(([v, l]) => `<button type="button" class="chip${!curDeadline && v === '' ? ' active' : ''}" data-dl="${v}">${l}</button>`).join('')}
        </div>
        <input class="input hidden" type="date" name="deadline" min="${todayISO()}">
      </div>
      ${moreFieldsHtml('Ícone e cor', `
        <div class="chip-group" id="goalColors">${CATEGORY_PALETTE.map((c) => `<button type="button" class="color-swatch${c === color ? ' active' : ''}" data-color="${c}" style="background:${colorVar(c)}" aria-label="Cor ${c.slice(1)}"></button>`).join('')}</div>
        <div class="icon-grid" id="goalIcons">${CAT_ICON_ORDER.map((k) => `<button type="button" class="icon-grid__btn" data-icon="${k}" aria-label="${k}">${catIconSvg(k)}</button>`).join('')}</div>`)}
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Criar meta'}</button></div>
    </form>`);
  const form = body;
  const preview = qs('#goalPreview', form);
  const grid = qs('#goalIcons', form);
  const isEm = () => !!(form.emergency && form.emergency.checked);

  const sync = () => {
    const key = icon || (isEm() ? 'piggy' : guessIcon(form.name.value));
    preview.style.setProperty('--tc', colorVar(color));
    preview.innerHTML = catIconSvg(key);
    grid.style.setProperty('--c', colorVar(color));
    qsa('.icon-grid__btn', grid).forEach((b) => b.classList.toggle('active', b.dataset.icon === key));
    const em = isEm();
    const sg = qs('#goalSuggest', form);
    if (sg) sg.classList.toggle('hidden', !em);
    qs('#goalHint', form).textContent = em
      ? (avg > 0 ? 'Costuma-se guardar 3 a 6 meses das despesas. Fica num sítio seguro e de acesso rápido.' : 'Costuma-se guardar 3 a 6 meses das despesas, num sítio seguro e de acesso rápido.')
      : '';
  };
  form.name.addEventListener('input', sync);
  if (form.emergency) form.emergency.addEventListener('change', () => {
    if (form.emergency.checked && !form.name.value.trim()) form.name.value = 'Fundo de emergência';
    sync();
  });
  qsa('#goalSuggest .chip', form).forEach((c) => c.addEventListener('click', () => {
    form.target.value = c.dataset.v;
    form.target.dispatchEvent(new Event('input'));
    qsa('#goalSuggest .chip', form).forEach((x) => x.classList.toggle('active', x === c));
  }));
  qsa('#goalColors .color-swatch', form).forEach((sw) => sw.addEventListener('click', () => {
    qsa('#goalColors .color-swatch', form).forEach((x) => x.classList.toggle('active', x === sw));
    color = sw.dataset.color;
    sync();
  }));
  qsa('.icon-grid__btn', grid).forEach((b) => b.addEventListener('click', () => { icon = b.dataset.icon; sync(); }));
  const getDl = singleChoice(form, '#goalDeadline .chip', 'dl', (v) => {
    form.deadline.classList.toggle('hidden', v !== 'pick');
    if (v === 'pick') form.deadline.focus();
  });
  sync();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = form.name.value.trim();
    if (!name) { showToast('Diz para que é a meta', 'warn'); return; }
    const target = parseFloat(form.target.value) || 0;
    if (target <= 0) { showToast('Indica quanto queres juntar', 'warn'); form.target.focus(); return; }
    const dl = getDl();
    if (dl === 'pick' && !form.deadline.value) { showToast('Escolhe a data', 'warn'); return; }
    const deadline = dl === 'keep' ? curDeadline : dl === 'pick' ? form.deadline.value : dl ? isoInMonths(Number(dl)) : null;
    const record = {
      ...(existing || {}),
      id: existing ? existing.id : DB.uid(),
      name, color, icon: icon || null, target, deadline,
      emergency: isEm(),
      createdAt: existing ? existing.createdAt : todayISO()
    };
    await DB.put('goals', record);
    await loadState();
    if (existing) { closeSheet(); render(); showToast('Meta atualizada'); } else { openGoal(record.id); showToast('Meta criada · toca em Guardar para começar'); }
  });

  openSheet(existing ? 'Editar meta' : 'Nova meta', body);
  if (!existing) setTimeout(() => form.name.focus(), 320);
}

/* ======================= Criar / editar aplicação ======================= */

/** Chips de meta (Sem meta + metas). */
const goalChipsHtml = (activeId) => `
  <button type="button" class="chip${!activeId ? ' active' : ''}" data-goal="">Sem meta</button>
  ${STATE.goals.map((g) => `<button type="button" class="chip${g.id === activeId ? ' active' : ''}" data-goal="${g.id}">${escapeHtml(g.name)}</button>`).join('')}`;

/** Folha de aplicação. `presetGoal`: ao criar a partir de uma meta, já vem ligada a ela. */
export function openPotSheet(potId, presetGoal) {
  const existing = potId ? potById(potId) : null;
  let color = existing ? itemColor(existing) : nextColor(STATE.savings.length + 1);
  let icon = existing && existing.icon ? existing.icon : null;
  let type = existing ? existing.invest || 'cash' : 'cash';
  const goalId0 = existing ? existing.goalId || '' : presetGoal || '';
  const fromGoal = !existing && !!presetGoal; // vindo da meta: a meta já está escolhida, só falta dizer onde

  const body = el(`
    <form class="stack" id="svForm">
      <div class="cat-preview"><div class="cat-dot cat-dot--lg" id="svPreview"></div></div>
      <div class="field">
        <label>${fromGoal ? 'Tipo' : 'Onde está o dinheiro?'}</label>
        <div class="hscroll" id="svType">${INVEST_TYPES.map((t) => `<button type="button" class="chip${t.key === type ? ' active' : ''}" data-type="${t.key}">${catIconSvg(t.icon)}${t.label}</button>`).join('')}</div>
        <span id="svTypeHint"></span>
      </div>
      <div class="field"><label>Nome</label><input class="input" type="text" name="name" maxlength="30" placeholder="Ex: Depósito BAI, Poupança BFA, Cofre de casa" value="${existing ? escapeHtml(existing.name) : ''}" required></div>
      <div class="grid-2" id="svYield">
        <div class="field"><label>Taxa anual <span class="opt">(%)</span></label><input class="input" type="number" inputmode="decimal" step="0.01" min="0" name="rate" placeholder="Ex: 12" value="${existing && existing.rate ? existing.rate : ''}"></div>
        <div class="field"><label>Vencimento <span class="opt">(opc.)</span></label><input class="input" type="date" name="maturity" value="${existing && existing.maturity ? existing.maturity : ''}"></div>
      </div>
      ${STATE.goals.length && !fromGoal ? `
      <div class="field">
        <label>Para que meta?</label>
        <div class="hscroll" id="svGoal">${goalChipsHtml(goalId0)}</div>
      </div>` : ''}
      <div class="field" id="svPillarF">
        <label>Para quê?</label>
        <div class="chip-group" id="svPillar">
          <button type="button" class="chip" data-pillar="saving">Guardar (Poupança)</button>
          <button type="button" class="chip" data-pillar="invest">Pôr a render (Investimento)</button>
        </div>
        <span id="svPillarHint"></span>
      </div>
      ${existing ? '' : `
      <div class="field">
        <label>Já tens algum valor aqui? <span class="opt">(opcional)</span></label>
        <input class="input" type="number" inputmode="decimal" step="0.01" min="0" name="opening" placeholder="Kz 0">
        <div class="stack-sm hidden" id="svOpenFrom">
          <div class="hscroll" id="svAcc">${accountChipsHtml('', 'Fora das contas')}</div>
          <span>Se este dinheiro ainda está numa conta da app, escolhe-a: o saldo dela desce o mesmo valor.</span>
        </div>
      </div>`}
      ${moreFieldsHtml('Ícone e cor', `
        <div class="chip-group" id="svColors">${CATEGORY_PALETTE.map((c) => `<button type="button" class="color-swatch${c === color ? ' active' : ''}" data-color="${c}" style="background:${colorVar(c)}" aria-label="Cor ${c.slice(1)}"></button>`).join('')}</div>
        <div class="icon-grid" id="svIcons">${CAT_ICON_ORDER.map((k) => `<button type="button" class="icon-grid__btn" data-icon="${k}" aria-label="${k}">${catIconSvg(k)}</button>`).join('')}</div>`)}
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : fromGoal ? 'Guardar' : 'Criar aplicação'}</button></div>
    </form>`);
  const form = body;
  const preview = qs('#svPreview', form);
  const grid = qs('#svIcons', form);
  const TYPE_HINT = {
    cash: 'Dinheiro posto de parte, sem rendimento: em casa ou numa conta à parte.',
    poupanca: 'Rende pouco, mas podes levantar quando precisares.',
    dp: 'Rende mais, mas o dinheiro fica preso até ao vencimento.',
    ot: 'Títulos do Estado: rendimento fixo até ao vencimento.',
    fundo: 'O valor oscila. Atualiza-o de vez em quando.',
    acoes: 'O valor sobe e desce: só para prazos longos.',
    cripto: 'Muito volátil: só para prazos longos e dinheiro que podes perder.',
    imovel: 'Não se transforma em dinheiro depressa.',
    outro: ''
  };

  const sync = () => {
    const key = icon || guessIcon(form.name.value, type !== 'cash' ? type : null);
    preview.style.setProperty('--tc', colorVar(color));
    preview.innerHTML = catIconSvg(key);
    grid.style.setProperty('--c', colorVar(color));
    qsa('.icon-grid__btn', grid).forEach((b) => b.classList.toggle('active', b.dataset.icon === key));
    qs('#svYield', form).classList.toggle('hidden', !investType(type).yields);
    qs('#svTypeHint', form).textContent = TYPE_HINT[type] || '';
  };
  form.name.addEventListener('input', sync);
  qsa('#svColors .color-swatch', form).forEach((sw) => sw.addEventListener('click', () => {
    qsa('#svColors .color-swatch', form).forEach((x) => x.classList.toggle('active', x === sw));
    color = sw.dataset.color;
    sync();
  }));
  qsa('.icon-grid__btn', grid).forEach((b) => b.addEventListener('click', () => { icon = b.dataset.icon; sync(); }));
  // Para quê? Só sem meta (com meta, a meta decide: Reserva ou Poupança). Sem escolha tua, segue o produto.
  let pillar = existing && existing.pillar ? existing.pillar : '';
  const syncPillar = () => {
    const free = !getGoal();
    qs('#svPillarF', form).classList.toggle('hidden', !free);
    const k = pillar || defaultPillar(type);
    qsa('#svPillar .chip', form).forEach((c) => c.classList.toggle('active', c.dataset.pillar === k));
    qs('#svPillarHint', form).textContent = k === 'invest' ? 'Conta no Investimento: quanto puseste e quanto rendeu.' : 'Conta na Poupança, como dinheiro guardado sem destino.';
  };
  qsa('#svPillar .chip', form).forEach((c) => c.addEventListener('click', () => { pillar = c.dataset.pillar; syncPillar(); }));
  singleChoice(form, '#svType .chip', 'type', (v) => { type = v; sync(); syncPillar(); });
  const getGoal = fromGoal ? () => presetGoal : STATE.goals.length ? singleChoice(form, '#svGoal .chip', 'goal', () => syncPillar()) : () => '';
  syncPillar();
  let getAcc = () => '';
  if (!existing) {
    getAcc = singleChoice(form, '#svAcc .chip', 'acc');
    form.opening.addEventListener('input', () => qs('#svOpenFrom', form).classList.toggle('hidden', !(parseFloat(form.opening.value) > 0)));
  }
  sync();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = form.name.value.trim();
    if (!name) { showToast('Dá um nome à aplicação', 'warn'); return; }
    const yields = investType(type).yields;
    const record = {
      id: existing ? existing.id : DB.uid(),
      name, color, icon: icon || null,
      invest: type,
      rate: yields ? parseFloat(form.rate.value) || null : null,
      maturity: yields ? form.maturity.value || null : null,
      goalId: getGoal() || null,
      pillar: getGoal() ? null : pillar || null,
      createdAt: existing ? existing.createdAt : todayISO()
    };
    await DB.put('savings', record);
    const opening = existing ? 0 : parseFloat(form.opening.value) || 0;
    if (opening > 0) {
      await DB.put('savingMoves', { id: DB.uid(), potId: record.id, kind: 'in', amount: opening, date: todayISO(), accountId: getAcc() || null, note: 'Valor inicial', createdAt: new Date().toISOString() });
    }
    await loadState();
    if (existing) { closeSheet(); render(); showToast('Aplicação atualizada'); }
    else if (presetGoal && record.goalId === presetGoal) { openGoal(presetGoal); showToast(`${record.name} ligada à meta`); }
    else { openPot(record.id); showToast('Aplicação criada'); }
    toastIfWarned(record);
  });

  openSheet(existing ? 'Editar aplicação' : presetGoal ? 'Onde está o dinheiro?' : 'Nova aplicação', body);
}

/* ======================= Ligar meta ↔ aplicação ======================= */

/** Na meta: escolher uma aplicação para lhe ligar (ou criar uma nova já ligada). */
export function openLinkPotSheet(goalId) {
  const goal = goalById(goalId);
  if (!goal) return;
  const others = STATE.savings.filter((p) => p.goalId !== goal.id)
    .sort((a, b) => Number(!!goalOfPot(a)) - Number(!!goalOfPot(b)) || potStats(b.id).value - potStats(a.id).value);
  if (!others.length) { openPotSheet(null, goal.id); return; }
  const body = el(`
    <div class="stack">
      ${others.length ? `<div class="card sv-pick">${others.map((p) => {
        const g = goalOfPot(p);
        return `
        <button type="button" class="kp-row" data-pick="${p.id}">
          ${tileHtml(p)}
          <span class="kp-row__body"><span class="kp-row__name">${escapeHtml(p.name)}</span>
            <span class="kp-row__sub">${investType(p.invest).label}${g ? ` · <span class="t-warn">sai de ${escapeHtml(g.name)}</span>` : ''}</span></span>
          <span class="kp-row__amount">${formatKz(potStats(p.id).value)}</span>
        </button>`;
      }).join('')}</div>
      <p class="t-foot">Cada aplicação serve uma meta. Se precisares de dividir, cria duas aplicações.</p>` : ''}
      <button type="button" class="btn btn-block" id="svNewLinked">${iconPlus} Noutro sítio</button>
    </div>`);
  qsa('[data-pick]', body).forEach((b) => b.addEventListener('click', async () => {
    const p = potById(b.dataset.pick);
    await DB.put('savings', { ...p, goalId: goal.id });
    await loadState();
    closeSheet();
    render();
    showToast(`${p.name} ligada a ${goal.name}`);
    toastIfWarned(p);
  }));
  qs('#svNewLinked', body).addEventListener('click', () => { closeSheet(); setTimeout(() => openPotSheet(null, goal.id), 280); });
  openSheet(`Onde está o dinheiro de ${escapeHtml(goal.name)}?`, body);
}

/** Na aplicação: escolher a meta que ela serve. */
export function openPotGoalSheet(potId) {
  const p = potById(potId);
  if (!p) return;
  const body = el(`
    <div class="stack">
      <div class="menu-list">
        ${STATE.goals.map((g) => `
          <button type="button" class="menu-row${g.id === p.goalId ? ' active-row' : ''}" data-goal="${g.id}">
            <span class="menu-row__label">${escapeHtml(g.name)}<span>${formatKz(goalInfo(g).value)} de ${formatKz(g.target)}</span></span>${g.id === p.goalId ? iconCheck : ''}
          </button>`).join('')}
        ${p.goalId ? '<button type="button" class="menu-row" data-goal=""><span class="menu-row__label">Sem meta</span></button>' : ''}
      </div>
      <button type="button" class="btn btn-block" id="svNewGoal">${iconPlus} Nova meta</button>
    </div>`);
  qsa('[data-goal]', body).forEach((b) => b.addEventListener('click', async () => {
    await DB.put('savings', { ...p, goalId: b.dataset.goal || null });
    await loadState();
    closeSheet();
    render();
    showToast(b.dataset.goal ? 'Ligada à meta' : 'Sem meta');
    if (b.dataset.goal) toastIfWarned(p);
  }));
  qs('#svNewGoal', body).addEventListener('click', () => { closeSheet(); setTimeout(() => openGoalSheet(), 280); });
  openSheet('Para que meta?', body);
}

/* ======================= Guardar / Retirar / Atualizar valor ======================= */

/** Chips de valor rápido para guardar numa meta: o do mês e o que falta. */
function goalQuick(goal) {
  if (!goal) return [];
  const g = goalInfo(goal);
  const q = [];
  if (g.monthly) q.push([g.monthly, `${formatKz(g.monthly)} · o do mês`]);
  if (g.remaining > 0 && g.remaining !== g.monthly) q.push([g.remaining, `O que falta · ${formatKz(g.remaining)}`]);
  return q;
}

/** Corpo comum de Guardar/Retirar: valor, chips rápidos, conta, data e nota. */
function moveFormHtml(isIn, quick, accId, extra, max) {
  return `
    <form class="stack" id="svMove">
      <div class="amount-field${isIn ? ' income' : ''}"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" ${max !== undefined ? `max="${max}"` : ''} name="amount" placeholder="0" required aria-label="Valor em kwanzas"></div>
      ${quick.length ? `<div class="chip-group center-row" id="svQuick">${quick.map(([v, l]) => `<button type="button" class="chip" data-v="${v}">${l}</button>`).join('')}</div>` : ''}
      ${extra || ''}
      ${STATE.accounts.length ? `
      <div class="field">
        <label>${isIn ? 'Sai de' : 'Entra em'}</label>
        <div class="hscroll" id="svAcc">${accountChipsHtml(accId)}</div>
        <span>${isIn ? 'O saldo da conta desce e o dinheiro passa a estar guardado. Não conta como despesa.' : 'O dinheiro volta à conta. Não conta como receita.'}</span>
      </div>` : ''}
      ${moreFieldsHtml('Data e nota', dateFieldHtml(todayISO()) + noteFieldHtml('', isIn ? 'Ex: parte do salário' : 'Ex: para a propina'))}
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">${isIn ? 'Guardar' : 'Retirar'}</button></div>
    </form>`;
}
function wireMoveForm(form) {
  fitAmountInput(form.amount);
  wireDate(form);
  const chips = qsa('#svQuick .chip', form);
  const syncQuick = () => chips.forEach((c) => c.classList.toggle('active', Number(form.amount.value) === Number(c.dataset.v)));
  chips.forEach((c) => c.addEventListener('click', () => { form.amount.value = c.dataset.v; form.amount.dispatchEvent(new Event('input')); }));
  form.amount.addEventListener('input', syncQuick);
  return STATE.accounts.length ? singleChoice(form, '#svAcc .chip', 'acc') : () => '';
}
const reachedToast = (goal, wasDone, amount) => {
  const nowDone = goal && goalInfo(goal).status === 'done';
  showToast(nowDone && !wasDone ? `${goal.emergency ? 'Fundo de emergência completo' : `Meta atingida: ${goal.name}`}! 🎉` : `Guardaste ${formatKz(amount)}`);
};

/** Guardar numa meta: escolhe a aplicação (ou cria "Dinheiro guardado" se ainda não houver nenhuma). */
export function openGoalSaveSheet(goalId) {
  const goal = goalById(goalId);
  if (!goal) return;
  const pots = potsOfGoal(goal.id);
  const warned = new Set(goalWarnings(goal).map((w) => w.potId));
  const ok = pots.filter((p) => !warned.has(p.id));
  const lastIn = STATE.savingMoves.filter((m) => m.kind === 'in' && ok.some((p) => p.id === m.potId))
    .sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')))[0];
  const def = lastIn ? lastIn.potId : (ok[0] || pots[0] || {}).id;
  const where = pots.length
    ? `<div class="field"><label>Onde guardas?</label><div class="hscroll" id="svWhere">${pots.map((p) => `<button type="button" class="chip${p.id === def ? ' active' : ''}" data-where="${p.id}">${catIconSvg(itemIcon(p))}${escapeHtml(p.name)}</button>`).join('')}</div></div>`
    : '<p class="t-foot center">Fica como <b>Dinheiro guardado</b> desta meta. Podes mudar o tipo depois (ex.: conta poupança).</p>';
  const body = el(moveFormHtml(true, goalQuick(goal), lastAccountFor(pots.map((p) => p.id)), where));
  const form = body;
  const getAcc = wireMoveForm(form);
  const getWhere = pots.length ? singleChoice(form, '#svWhere .chip', 'where') : () => '';

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = parseFloat(form.amount.value) || 0;
    if (amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    const wasDone = goalInfo(goal).status === 'done';
    let potId = getWhere();
    if (!potId) {
      potId = DB.uid();
      await DB.put('savings', { id: potId, name: goal.name, color: itemColor(goal), icon: null, invest: 'cash', rate: null, maturity: null, goalId: goal.id, createdAt: todayISO() });
    }
    await saveMove({ id: DB.uid(), potId, kind: 'in', amount, date: form.date.value || todayISO(), accountId: getAcc() || null, note: form.note.value.trim(), createdAt: new Date().toISOString() });
    closeSheet();
    render();
    reachedToast(goal, wasDone, amount);
  });
  openSheet(`Guardar para ${escapeHtml(goal.name)}`, body);
  setTimeout(() => form.amount.focus(), 320);
}

export function openPotMoveSheet(potId, kind) {
  const p = potById(potId);
  if (!p) return;
  if (kind === 'value') { openValueSheet(p); return; }
  const s = potStats(p.id);
  const goal = goalOfPot(p);
  const isIn = kind === 'in';
  const quick = isIn ? goalQuick(goal) : [[s.value, 'Tudo'], [Math.round(s.value / 2 * 100) / 100, 'Metade']];
  const body = el(moveFormHtml(isIn, quick, lastAccountFor([p.id]), '', isIn ? undefined : s.value));
  const form = body;
  const getAcc = wireMoveForm(form);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = parseFloat(form.amount.value) || 0;
    if (amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    if (!isIn && amount > s.value + 0.001) { showToast(`Só tens ${formatKz(s.value)} nesta aplicação`, 'warn'); return; }
    const wasDone = goal && goalInfo(goal).status === 'done';
    await saveMove({ id: DB.uid(), potId: p.id, kind, amount, date: form.date.value || todayISO(), accountId: getAcc() || null, note: form.note.value.trim(), createdAt: new Date().toISOString() });
    closeSheet();
    render();
    if (isIn) reachedToast(goal, wasDone, amount); else showToast(`Retiraste ${formatKz(amount)}`);
  });
  openSheet(isIn ? `Guardar em ${escapeHtml(p.name)}` : `Retirar de ${escapeHtml(p.name)}`, body);
  setTimeout(() => form.amount.focus(), 320);
}

/** Atualizar valor: diz-se quanto vale agora (ou quanto rendeu) e regista-se a diferença como rendimento. */
function openValueSheet(p) {
  const current = potStats(p.id).value;
  let mode = 'total';
  const body = el(`
    <form class="stack" id="svValue">
      <div class="segmented" id="svValMode">
        <button type="button" data-mode="total" class="active">Quanto vale agora</button>
        <button type="button" data-mode="delta">Quanto rendeu</button>
      </div>
      <div class="amount-field income"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" name="amount" value="${current}" required aria-label="Valor em kwanzas"></div>
      <p class="t-sub center" id="svValHint"></p>
      ${moreFieldsHtml('Data e nota', dateFieldHtml(todayISO()) + noteFieldHtml('', 'Ex: juros do trimestre'))}
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Atualizar</button></div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const delta = () => {
    const v = parseFloat(form.amount.value);
    if (!Number.isFinite(v)) return 0;
    return Math.round((mode === 'total' ? v - current : v) * 100) / 100;
  };
  const hint = qs('#svValHint', form);
  const syncHint = () => {
    const d = delta();
    hint.innerHTML = mode === 'total'
      ? `Registado: ${formatKz(current)} · ${d === 0 ? 'sem alteração' : `<b class="${d > 0 ? 't-pos' : 't-neg'}">${d > 0 ? 'rendeu' : 'perdeu'} ${signed(d)}</b>`}`
      : 'Juros ou ganho recebidos dentro da aplicação. Para uma perda, usa um valor negativo.';
  };
  qsa('#svValMode button', form).forEach((b) => b.addEventListener('click', () => {
    mode = b.dataset.mode;
    qsa('#svValMode button', form).forEach((x) => x.classList.toggle('active', x === b));
    form.amount.value = mode === 'total' ? current : '';
    form.amount.dispatchEvent(new Event('input'));
    form.amount.focus();
  }));
  form.amount.addEventListener('input', syncHint);
  syncHint();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = delta();
    if (d === 0) { showToast('O valor não mudou', 'warn'); return; }
    if (current + d < 0) { showToast('O valor não pode ficar negativo', 'warn'); return; }
    await saveMove({ id: DB.uid(), potId: p.id, kind: 'value', amount: d, date: form.date.value || todayISO(), accountId: null, note: form.note.value.trim(), createdAt: new Date().toISOString() });
    closeSheet();
    render();
    showToast(d > 0 ? `Rendeu ${formatKz(d)}` : `Desvalorizou ${formatKz(-d)}`);
  });
  openSheet('Atualizar valor', body);
  setTimeout(() => { form.amount.focus(); form.amount.select(); }, 320);
}

/* ======================= Editar movimento ======================= */

export function openPotMoveEditSheet(moveId) {
  const m = STATE.savingMoves.find((x) => x.id === moveId);
  if (!m) return;
  const p = potById(m.potId);
  const isValue = m.kind === 'value';
  const label = isValue ? (m.amount >= 0 ? 'Rendimento' : 'Desvalorização') : MOVE_COPY[m.kind].title;
  const body = el(`
    <form class="stack" id="svMoveEdit">
      <p class="t-sub center">${label}${p ? ` · ${escapeHtml(p.name)}` : ''}</p>
      <div class="amount-field"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" ${isValue ? '' : 'min="0"'} name="amount" value="${m.amount}" required aria-label="Valor em kwanzas"></div>
      ${isValue ? '<p class="t-foot center">Valor negativo = perda.</p>' : ''}
      ${!isValue && STATE.accounts.length ? `<div class="field"><label>Conta</label><div class="hscroll" id="svAcc">${accountChipsHtml(m.accountId || '')}</div></div>` : ''}
      ${dateFieldHtml(m.date)}
      ${noteFieldHtml(m.note || '')}
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">Guardar</button>
        <button type="button" class="btn btn-danger btn-block" id="svMoveDel">Eliminar movimento</button>
      </div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const getAcc = !isValue && STATE.accounts.length ? singleChoice(form, '#svAcc .chip', 'acc') : () => m.accountId || '';
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = parseFloat(form.amount.value);
    if (!Number.isFinite(amount) || amount === 0 || (!isValue && amount < 0)) { showToast('Indica um valor válido', 'warn'); return; }
    await saveMove({ ...m, amount, date: form.date.value || m.date, accountId: isValue ? null : getAcc() || null, note: form.note.value.trim() });
    closeSheet();
    render();
    showToast('Movimento atualizado');
  });
  qs('#svMoveDel', form).addEventListener('click', async () => {
    if (!(await askConfirm(`Eliminar “${label} ${formatKz(Math.abs(m.amount))}”?${m.accountId ? ' O saldo da conta volta ao que era.' : ''}`))) return;
    await DB.delete('savingMoves', m.id);
    await loadState();
    closeSheet();
    render();
    showToast('Movimento eliminado');
  });
  openSheet('Movimento', body);
}

/* ======================= Eliminar ======================= */

/** Liga uma aplicação a uma meta num toque (ex.: um depósito que venceu passa para o fundo de emergência). */
export async function setPotGoal(potId, goalId) {
  const p = potById(potId);
  const goal = goalById(goalId);
  if (!p || !goal) return;
  await DB.put('savings', { ...p, goalId: goal.id });
  await loadState();
  render();
  showToast(`${p.name} agora conta para ${goal.name}`);
}

export async function deletePot(potId) {
  const p = potById(potId);
  if (!p) return;
  const moves = STATE.savingMoves.filter((m) => m.potId === p.id);
  const value = potStats(p.id).value;
  const linked = moves.some((m) => m.accountId);
  const msg = `Eliminar <b>${escapeHtml(p.name)}</b>${moves.length ? ` e o histórico (${moves.length} ${moves.length === 1 ? 'movimento' : 'movimentos'})` : ''}?`
    + (value > 0 ? ` Os ${formatKz(value)} deixam de contar${p.goalId ? ' na meta' : ''}.` : '')
    + (linked ? ' As contas ligadas voltam ao saldo que teriam sem estes movimentos. Se levantaste o dinheiro, usa antes <b>Retirar</b>.' : '');
  if (!(await askConfirm(msg, 'Eliminar'))) return;
  for (const m of moves) await DB.delete('savingMoves', m.id);
  await DB.delete('savings', p.id);
  await loadState();
  showToast('Aplicação eliminada');
  if (p.goalId && goalById(p.goalId)) { openGoal(p.goalId); return; }
  UI.potId = null;
  history.replaceState(null, '', '#/futuro');
  render();
}

export async function deleteGoal(goalId) {
  const goal = goalById(goalId);
  if (!goal) return;
  const pots = potsOfGoal(goal.id);
  const msg = `Eliminar a meta <b>${escapeHtml(goal.name)}</b>?`
    + (pots.length ? ` O dinheiro não se perde: ${pots.length === 1 ? 'a aplicação fica' : `as ${pots.length} aplicações ficam`} no Futuro, sem meta.` : '');
  if (!(await askConfirm(msg, 'Eliminar'))) return;
  for (const p of pots) await DB.put('savings', { ...p, goalId: null });
  await DB.delete('goals', goal.id);
  await loadState();
  UI.goalId = null;
  history.replaceState(null, '', '#/futuro');
  render();
  showToast('Meta eliminada');
}
