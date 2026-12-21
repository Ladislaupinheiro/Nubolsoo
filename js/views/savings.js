/* =========================================================
   views/savings.js — Futuro: os três pilares (reserva, poupança e investimento), pela intenção do dinheiro.
   Cada pilar tem a sua cor, igual nos dois temas (reserva verde-água, poupança laranja, investimento azul).
   "Quanto tens no Futuro" (o total e uma barra dividida pelos pilares) → Reserva "aguentas um imprevisto?" (cartão
   cheio: os meses de gastos que cobre, num anel, e se está à mão) → Poupança "vais a tempo das metas?" (cada meta
   com a sua barra) → Investimento "quanto rendeu?" (o ganho em grande e cada aplicação).
   Meta (#/futuro/meta/<id>): cartão cheio com quanto tens e Guardar, se chegas a tempo ao ritmo de agora, onde está
   o dinheiro (com os avisos junto de cada aplicação) e como foste guardando. Aplicação (#/futuro/<id>): quanto vale
   e rendeu, o que fazer quando vence e o histórico. Editar e apagar ficam no ⋮ do topo (openFutureMenu).
   ========================================================= */

import { CAT_ICON_NAMES, CAT_ICON_ORDER, catIconSvg, guessCatIcon } from '../core/cat-icons.js';
import { CATEGORY_PALETTE } from '../core/constants.js';
import { COLOR_NAMES, colorVar, nextColor, tintStyle } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { budgetOverview } from '../core/budget.js';
import { currentMonthKey, formatKz, formatKzShort, formatNum, formatParts, formatPct, monthsBack, shiftMonth, shortDate, todayISO } from '../core/format.js';
import { iconAlert, iconArrowOut, iconCalendar, iconCheck, iconChevronRight, iconDownload, iconLock, iconMoreDots, iconOver, iconPlus, iconRepeat, iconShield, iconTrash, iconTrend } from '../core/icons.js';
import { recurringSplit } from '../core/rec-insights.js';
import {
  INVEST_TYPES, avgMonthlyExpense, defaultPillar, emergencyCover, goalById, goalChangeInMonth, goalForecast, goalInfo, goalMoves, goalReachedMoveId,
  goalOfPot, goalValueAt, goalWarnings, goalsNeed, inDaysText, investSummary, investType, isoInMonths, maturingPots, maturityDays, monthlyYield, movesFor,
  pillarTotals, potAvailability, potById, potMovesValue, potPillar, potStats, potWarnings, potYields, potsOfGoal, potsOfPillar, savedInMonth, savingPace
} from '../core/savings.js';
import { accountById, ownBalance } from '../core/finance-selectors.js';
import { accountDotHtml } from './accounts.js';
import { divergingColumnsHtml, goalPathHtml, wireTips } from '../ui/viz.js';
import { STATE, UI, loadState } from '../core/state.js';
import { render } from '../router.js';
import { onSubmit, onTap } from '../ui/form.js';
import { askConfirm, closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { fitAmountInput } from '../ui/widgets.js';
import {
  accountChipsHtml, confirmReconciled, dateFieldHtml, moreFieldsHtml, noteFieldHtml, reconciledHits, reconciledNote, singleChoice, uncheckOps, wireDate
} from './form-parts.js';
import { ask, more, monthName, monthLow as low, mon3, compact as short } from '../ui/text.js';

const signed = (v) => `${v >= 0 ? '+' : '−'}${formatKz(Math.abs(v))}`;
const pctText = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')}%`;
const rateText = (r) => `${String(r).replace('.', ',')}%`;
const monthYear = (k) => `${low(k)} de ${k.slice(0, 4)}`;
const shortMonth = (k) => `${mon3(k)} ${k.slice(0, 4)}`;
const dec = (v) => String(v).replace('.', ',');
/** Um valor em texto corrido, que "Esconder valores" desfoca. */
const K = (v) => `<span class="v">${formatKz(v)}</span>`;
/** Um número grande (herói, cartão): curto ou por extenso, conforme a preferência; sem o "Kz". */
const bigNum = (v, sign) => `<span class="v">${formatKzShort(v, sign).replace('Kz ', '')}</span>`;
/** O pilar (cor) de uma meta ou aplicação: res, pou ou inv. */
const PIL = { reserve: 'res', saving: 'pou', invest: 'inv' };
const goalPil = (goal) => (goal.emergency ? 'res' : 'pou');
/** "até janeiro" (este ano) ou "até ago 2027". */
const untilText = (iso) => (iso.slice(0, 4) === todayISO().slice(0, 4) ? `até ${low(iso.slice(0, 7))}` : `até ${shortMonth(iso.slice(0, 7))}`);
const barPct = (v, t) => (t > 0 ? Math.max(0, Math.min(100, (v / t) * 100)) : 0);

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
function goalBadge(g, goal) {
  switch (g.status) {
    case 'done': return `<b class="badge badge--good">${iconCheck}${goal.emergency ? 'completo' : 'conseguiste'}</b>`;
    case 'late': return `<b class="badge badge--bad">${iconOver}prazo passou</b>`;
    case 'behind': return `<b class="badge badge--warn">${iconAlert}${g.monthly ? `precisa de <span class="v">${short(g.monthly)}</span>/mês` : 'atrasada'}</b>`;
    case 'ontrack': return `<b class="badge badge--good">${iconCheck}a tempo</b>`;
    default: return '';
  }
}

/** A linha por baixo da barra de uma meta: até quando e como vai (o atraso com ícone e palavra). */
function goalNote(goal, g) {
  const dl = goal.deadline ? untilText(goal.deadline) : '';
  let st;
  if (g.status === 'done') st = `<span class="sv-inl sv-ok">${iconCheck}${g.value < g.target ? `já usaste <span class="v">${short(g.target - g.value)}</span>` : 'conseguiste'}</span>`;
  else if (g.status === 'late') st = `<span class="sv-inl t-neg">${iconOver}prazo passou</span>`;
  else if (g.status === 'behind') st = `<span class="sv-inl t-warn">${iconAlert}precisa de mais</span>`;
  else if (g.status === 'ontrack') st = g.monthly ? `<span class="v">${short(g.monthly)}</span> por mês` : 'a tempo';
  else st = 'sem prazo';
  return [dl, st].filter(Boolean).join(' · ');
}

/** Barra de uma meta na cor do pilar, com um traço onde devias estar hoje. */
function goalBarHtml(goal, g, cls = '') {
  const tick = g.expected > 0 && g.expected < 1 && g.status !== 'done' && g.status !== 'late' ? `<span class="sv-tick" style="left:${(g.expected * 100).toFixed(1)}%"></span>` : '';
  return `<div class="bar sv-bar${cls}" style="--w:${barPct(g.value, g.target).toFixed(1)}%"><i></i>${tick}</div>`;
}

/** Linha de uma meta: ícone, nome, barra, até quando e como vai; à direita, quanto tens. */
function goalRowHtml(goal) {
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
      <span class="sv-row__end"><b class="v">${short(g.value)}</b></span>
    </button>`;
}

/** Linha de uma aplicação: o tipo, se está à mão, e a meta a que serve; à direita, quanto vale e quanto rendeu. */
function potRowHtml(p, withGoal) {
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
        <b class="v">${short(s.value)}</b>
        ${s.gain !== 0 ? `<small class="v${s.gain > 0 ? ' sv-up' : ''}">${s.gain > 0 ? '+' : '−'}${short(Math.abs(s.gain))}${s.gainPct !== null ? ` · ${pctText(s.gainPct)}` : ''}</small>` : ''}
      </span>
    </button>`;
}

/** Metas por ordem de atenção: atrasadas, a tempo, sem prazo, concluídas. */
function goalsInOrder() {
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

/** Cabeça de um pilar: o ícone na cor dele e a pergunta. */
const pillarHead = (pk, icon, label) => `<p class="sv-phead sv-phead--${pk}">${icon}<span>${label}</span></p>`;
const ICON_POU = catIconSvg('piggy');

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

/** O ⋮ do topo de uma meta ou aplicação: editar e apagar (o apagar pede para manter o dedo). */
export function openFutureMenu(kind, id) {
  const isGoal = kind === 'goal';
  const x = isGoal ? goalById(id) : potById(id);
  if (!x) return;
  const word = isGoal ? 'meta' : 'aplicação';
  openSheet(escapeHtml(x.name), el(`
    <div class="more-menu">
      <button type="button" class="more-menu__item" data-action="${isGoal ? 'edit-goal' : 'edit-pot'}" data-id="${x.id}" data-close-sheet>${catIconSvg('pencil')}Editar ${word}</button>
      <button type="button" class="more-menu__item" data-action="${isGoal ? 'delete-goal' : 'delete-pot'}" data-id="${x.id}" data-close-sheet>${iconTrash}Apagar ${word}</button>
    </div>`));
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

/** Anel de progresso (tinta escura sobre o cartão cheio). */
function ringHtml(pct, label) {
  const size = 76, w = 10, r = (size - w) / 2, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  return `<svg class="sv-ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${label}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="currentColor" stroke-opacity="0.22" stroke-width="${w}"/>
    ${p > 0 ? `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${((c * p) / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>` : ''}
  </svg>`;
}

function reserveCard() {
  const em = STATE.goals.find((goal) => goal.emergency);
  const label = 'Reserva · aguentas um imprevisto?';
  if (!em) {
    const st = emergencyStart();
    return el(`
      <section class="card" aria-label="Reserva">
        ${pillarHead('res', iconShield, label)}
        <p class="card__a">Ainda não tens reserva.</p>
        <p class="card__b">${st.target ? `3 meses dos teus gastos são ${K(st.target)}. ${startText(st)}` : 'Uma reserva de 3 meses dos teus gastos protege-te de um imprevisto.'}</p>
        <button type="button" class="btn btn-block sv-soft" data-action="new-emergency" data-amount="${st.target}">${iconPlus} Criar a reserva</button>
      </section>`);
  }
  const g = goalInfo(em);
  const c = emergencyCover(em);
  const pots = potsOfPillar('reserve');
  const locked = pots.filter((p) => potAvailability(p) !== 'hand').reduce((s, p) => s + potStats(p.id).value, 0);
  const of = `<span class="v">${short(g.value)}</span> de <span class="v">${short(g.target)}</span>`;
  let big, sub;
  if (!c) { big = `<span class="cur">Kz</span>${bigNum(g.value)}`; sub = 'Regista os teus gastos durante um mês para saberes quantos meses cobre.'; }
  else if (g.value <= 0) { big = 'Vazia'; sub = `O ideal são 3 a 6 meses dos teus gastos: cerca de ${K(Math.round(c.avg * 3))}.`; }
  else {
    const miss = Math.max(0, Math.round(c.avg * 3 - g.value));
    big = `${dec(c.months)} ${c.months === 1 ? 'mês' : 'meses'}`;
    sub = c.months < 3 ? `${of}${miss ? ` · faltam <span class="v">${short(miss)}</span> para 3 meses` : ''}`
      : `${of} · ${c.months >= 6 ? 'já no ideal de 3 a 6 meses' : 'dentro do ideal de 3 a 6 meses'}`;
  }
  const warn = goalWarnings(em).length ? `<span class="sv-flag" role="img" aria-label="Tem avisos">${iconAlert}</span>` : '';
  return el(`
    <section class="card sv-fill sv-fill--res" aria-label="Reserva">
      <p class="sv-fill__head">${iconShield}<span>${label}</span></p>
      <button type="button" class="sv-res" data-action="open-goal" data-id="${em.id}">
        ${ringHtml(barPct(g.value, g.target), `${formatPct(barPct(g.value, g.target))} da reserva`)}
        <span class="sv-res__t"><b>${big}${warn}</b><small>${sub}</small></span>
        ${iconChevronRight}
      </button>
      ${locked > 0 ? `<p class="sv-fill__note">${iconLock}<span><span class="v">${short(locked)}</span> está preso ou a oscilar: pode não estar à mão</span></p>` : ''}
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
  if (slow) parts.push(`Pedem <b>${K(needTotal)} por mês</b>${pace ? `; guardas em média ${K(avg)}` : ''}.`);
  const looseSum = loose.reduce((t, p) => t + potStats(p.id).value, 0);
  if (looseSum > 0) parts.push(`${K(looseSum)} está guardado sem destino.`);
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
    ? `<p class="sv-gain"><b class="${s.gain > 0 ? 'is-pos' : ''}">${bigNum(s.gain, true)}</b>${s.gainPct !== null || yr ? `<span>${[s.gainPct !== null ? pctText(s.gainPct) : '', yr].filter(Boolean).join(' · ')}</span>` : ''}</p>`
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
      <p class="card__a">${st.target ? `Uma reserva de ${K(st.target)}.` : 'Uma reserva para imprevistos.'}</p>
      <p class="card__b">${st.target ? startText(st) : 'Protege-te de um imprevisto. Com um mês de movimentos, o app diz quanto juntar.'}</p>
      ${st.html}
      <button type="button" class="btn btn-accent btn-block" data-action="new-emergency" data-amount="${st.target || ''}">${iconPlus} Criar a reserva</button>
      <details class="sv-more">
        <summary>Outra coisa</summary>
        <div class="sv-more__in">${more('Criar uma meta', 'data-action="new-goal"')}${more('Já tenho um investimento', 'data-action="new-pot"')}</div>
      </details>
    </section>`));
}

/* ======================= Página da meta ======================= */

function renderGoal(main, goal) {
  const g = goalInfo(goal);
  const pk = goalPil(goal);
  const pots = potsOfGoal(goal.id);
  const wrap = el('<div class="stack sv"></div>');
  main.appendChild(wrap);
  const cur = currentMonthKey();
  const f = goalForecast(goal);
  const c = goal.emergency ? emergencyCover(goal) : null;

  // Quanto já tens: cartão cheio na cor do pilar, com a barra, os números que contam e Guardar.
  const kicker = goal.emergency ? 'Reserva' : goal.deadline ? `Meta · até ${monthYear(goal.deadline.slice(0, 7))}` : 'Meta · sem prazo';
  const left = goal.deadline && g.daysLeft != null && g.daysLeft >= 0 ? Math.max(1, Math.round(g.daysLeft / 30.4)) : 0;
  const tiles = [];
  if (g.status !== 'done') tiles.push(`<div><span>Faltam</span><b class="v">${short(g.remaining)}</b></div>`);
  if (c) tiles.push(`<div><span>Cobre</span><b>${dec(c.months)} ${c.months === 1 ? 'mês' : 'meses'}</b></div>`);
  if (g.monthly) tiles.push(`<div><span>Por mês</span><b class="v">${short(g.monthly)}</b></div>`);
  if (left) tiles.push(`<div><span>Tempo</span><b>${left} ${left === 1 ? 'mês' : 'meses'}</b></div>`);
  wrap.appendChild(el(`
    <section class="hero sv-hero sv-hero--${pk}" aria-label="Quanto já tens">
      <div class="sv-hero__top"><span>${kicker}</span><span>${g.status === 'done' ? `${iconCheck} ${goal.emergency ? 'completo' : 'conseguiste'}` : formatPct(g.pct)}</span></div>
      <p class="sv-hero__val">${bigNum(g.value)}<small>de <span class="v">${short(g.target)}</span></small></p>
      ${goalBarHtml(goal, g, ' sv-bar--hero')}
      ${tiles.length ? `<div class="sv-mini">${tiles.slice(0, 3).join('')}</div>` : ''}
      <button type="button" class="btn btn-block sv-fill__btn" data-action="goal-save" data-id="${goal.id}">${iconPlus} Guardar</button>
    </section>`));

  // Vais chegar a tempo? O caminho mês a mês e para onde vai ao ritmo de agora.
  if (g.status !== 'done' && goal.target > 0) wrap.appendChild(goalPathCard(goal, g, f, c, pk));

  // Onde está o dinheiro? Cada aplicação, com o aviso junto dela.
  const warns = goalWarnings(goal);
  const advice = goal.emergency ? 'Para imprevistos, o dinheiro deve estar seguro e à mão.' : goal.deadline && g.daysLeft != null && g.daysLeft <= 365 ? 'Para menos de 1 ano, o dinheiro deve estar seguro e à mão.' : '';
  wrap.appendChild(el(`
    <section class="card" aria-label="Onde está o dinheiro desta meta">
      <p class="card__q">Onde está o dinheiro</p>
      ${advice && pots.length ? `<p class="card__b">${advice}</p>` : ''}
      <div class="sv-list">
        ${pots.length ? pots.map((p) => potRowHtml(p) + warns.filter((w) => w.potId === p.id).map((w) => `<p class="sv-inline-warn">${iconAlert}<span>${escapeHtml(w.text)}</span></p>`).join('')).join('')
          : '<p class="card__b sv-where-empty">Ao tocares em <b>Guardar</b>, o valor fica como dinheiro guardado desta meta. Não precisas de mais nada.</p>'}
      </div>
      ${more('Está noutro sítio?', `data-action="goal-link-pot" data-id="${goal.id}"`)}
    </section>`));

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
    const all = UI.goalMovesAll || moves.length <= 3;
    const list = (all ? moves : moves.slice(0, 3)).map((m) => (m.id === reached ? `<div class="sv-mark">${iconCheck} Meta atingida · ${shortDate(m.date)}</div>` : '') + moveRowHtml(m, pots.length > 1, pk)).join('');
    const a = g.status !== 'done' && past >= 2 ? (withIn === past ? `Guardaste em todos os ${past} meses.` : `Guardaste em ${withIn} dos ${past} meses.`) : `${moves.length} ${moves.length === 1 ? 'movimento' : 'movimentos'} até hoje.`;
    wrap.appendChild(el(`
      <section class="card" aria-label="Como foste guardando">
        <p class="card__q">Como foste guardando</p>
        <p class="card__a">${a}</p>
        ${g.status !== 'done' && past >= 2 && withIn < past ? '<p class="card__b">Um valor fixo por mês, logo depois do salário, torna a meta certa.</p>' : ''}
        <div class="sv-cols sv-cols--${pk}">${divergingColumnsHtml(rows, short)}</div>
        <div class="sv-moves">${list}</div>
        ${all ? '' : more(`Ver os ${moves.length} movimentos`, 'data-action="goal-moves-all"')}
      </section>`));
  }
  qsa('[data-viz]', wrap).forEach(wireTips);
}

const monthsDiff = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

/** "Vais chegar a tempo?" (ou, sem prazo, "Quando chegas lá?") — o caminho e a resposta ao ritmo de agora. */
function goalPathCard(goal, g, f, c, pk) {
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
  const rate = f && f.rate > 0 ? K(Math.round(f.rate / 100) * 100) : '';
  const paceWord = f && f.months === 1 ? 'No último mês juntaste' : `Nos últimos ${f ? f.months : 3} meses juntaste`;
  let a, b = '';
  let pill = goalBadge(g, goal);
  if (g.status === 'late') {
    a = 'O prazo passou.';
    b = `Faltam ${K(g.remaining)}.${rate ? ` Ao ritmo de agora (${rate} por mês) chegas em ${monthYear(reach)}.` : ''} Muda o prazo para teres um plano novo.`;
  } else if (!goal.deadline) {
    a = rate ? `Em ${monthYear(reach)}.` : 'Ainda sem ritmo.';
    b = rate ? `${paceWord} ${rate} por mês.` : 'Guarda um valor fixo por mês e o app diz quando chegas lá.';
    if (c && c.months < 3) b += ' O ideal é cobrir 3 a 6 meses de gastos.';
  } else if (!rate) {
    a = `Se guardares ${K(g.monthly)} por mês, sim.`;
    b = `Até ${monthYear(dlKey)}.`;
  } else if (f.late > 0) {
    a = g.status === 'ontrack' ? 'Hoje sim, mas ao ritmo de agora não.' : 'Ao ritmo de agora, não.';
    b = `${paceWord} ${rate} por mês: chegas em ${monthYear(reach)}, ${f.late} ${f.late === 1 ? 'mês' : 'meses'} depois. Com <b>${K(g.monthly)} por mês</b> chegas em ${low(dlKey)}.`;
    pill = `<b class="badge badge--warn">${iconAlert}precisa de <span class="v">${short(g.monthly)}</span>/mês</b>`;
  } else {
    a = `Sim, em ${monthYear(reach)}.`;
    b = `${paceWord} ${rate} por mês${f.late < 0 ? `: ${-f.late} ${f.late === -1 ? 'mês' : 'meses'} antes do prazo` : ', mesmo a tempo'}.`;
  }
  const legend = `
    <div class="sv-legend">
      <span><i class="sv-key"></i><em>Guardado</em><b class="v">${short(g.value)}</b></span>
      ${d.deadline != null ? `<span><i class="sv-key sv-key--pace"></i><em>O caminho certo</em><b class="v">${short(goal.target)}</b></span>` : ''}
      ${d.rate > 0 ? '<span><i class="sv-key sv-key--proj"></i><em>A este ritmo</em><b></b></span>' : ''}
    </div>`;
  const title = goal.deadline ? 'Vais chegar a tempo?' : 'Quando chegas lá?';
  return el(`
    <section class="card" aria-label="${title}">
      <div class="card-head sv-head"><p class="card__q">${title}</p>${pill}</div>
      <p class="card__a">${a}</p>
      <p class="card__b">${b}</p>
      <div class="sv-path sv-path--${pk}">${goalPathHtml(d, short, { aria: `${formatKz(g.value)} de ${formatKz(goal.target)}` })}</div>
      ${legend}
    </section>`);
}

/* ======================= Página da aplicação ======================= */

function renderPot(main, p) {
  const s = potStats(p.id);
  const t = investType(p.invest);
  const yields = potYields(p);
  const goal = goalOfPot(p);
  const mDays = maturityDays(p);
  const pk = PIL[potPillar(p)] || 'inv';
  const wrap = el('<div class="stack sv"></div>');
  main.appendChild(wrap);

  // Quanto vale e quanto rendeu: cartão cheio na cor do pilar.
  const yieldM = monthlyYield(p);
  const kicker = [t.label, p.rate > 0 && yields ? `${rateText(p.rate)}` : '', AVAIL_WORD[potAvailability(p)]].filter(Boolean).join(' · ');
  const tiles = [];
  if (yields) {
    tiles.push(`<div><span>Puseste</span><b class="v">${short(s.contributed)}</b></div>`);
    tiles.push(`<div><span>Rendeu</span><b class="v">${s.gain > 0 ? '+' : s.gain < 0 ? '−' : ''}${short(Math.abs(s.gain))}</b></div>`);
    if (p.maturity) tiles.push(`<div><span>${mDays !== null && mDays < 0 ? 'Venceu' : 'Vence'}</span><b>${shortDate(p.maturity)}</b></div>`);
    else if (yieldM) tiles.push(`<div><span>Por mês</span><b class="v">≈ ${short(yieldM)}</b></div>`);
  }
  const firstMove = movesFor(p.id).slice(-1)[0];
  let text = '';
  if (yields && s.gain !== 0 && s.gainPct !== null) text = `${s.gain > 0 ? 'Rendeu' : 'Perdeu'} ${pctText(s.gainPct).replace('+', '').replace('−', '')}${firstMove ? ` desde ${shortDate(firstMove.date)}` : ''}${yieldM ? `, cerca de <span class="v">${short(yieldM)}</span> por mês (bruto)` : ''}.`;
  else if (yields) text = 'Ainda sem rendimento registado. Quando o banco te disser quanto vale, toca em Valor.';
  else text = 'Dinheiro posto de parte, sem rendimento: podes usá-lo quando precisares.';
  wrap.appendChild(el(`
    <section class="hero sv-hero sv-hero--${pk}" aria-label="Quanto vale">
      <div class="sv-hero__top"><span>${kicker}</span></div>
      <p class="sv-hero__val"><span class="cur">Kz</span>${bigNum(s.value)}</p>
      <p class="sv-hero__txt">${text}</p>
      ${tiles.length ? `<div class="sv-mini">${tiles.join('')}</div>` : ''}
    </section>`));

  // Vence em breve (ou já venceu): o que fazer com o dinheiro.
  const due = mDays !== null && mDays <= 30 && s.value > 0;
  if (due) wrap.appendChild(maturityCard(p, s, mDays, goal));

  // Para que é este dinheiro? (Sem meta e a vencer, a escolha já está no cartão de cima.)
  if (goal || !due) wrap.appendChild(el(goal ? `
    <div class="menu-list">
      <button type="button" class="menu-row" data-action="open-goal" data-id="${goal.id}">
        <span class="menu-row__label">Serve a meta<span>${escapeHtml(goal.name)} · ${formatPct(goalInfo(goal).pct)} de ${K(goal.target)}</span></span>${iconChevronRight}
      </button>
      <button type="button" class="menu-row" data-action="pot-goal" data-id="${p.id}">
        <span class="menu-row__label">Mudar de meta</span>${iconChevronRight}
      </button>
    </div>` : `
    <section class="card" aria-label="Para que é este dinheiro">
      ${ask('Para que é este dinheiro?', 'Ainda sem meta.', 'Com uma meta, sabes se chega para alguma coisa.')}
      <button type="button" class="btn btn-block sv-soft" data-action="pot-goal" data-id="${p.id}">Ligar a uma meta</button>
    </section>`));

  potWarnings(p).forEach((w) => wrap.appendChild(el(`<p class="flow__answer flow__answer--warn sv-warn-card">${iconAlert}<span>${escapeHtml(w.text)}</span></p>`)));

  // O que se faz com a aplicação: guardar mais, retirar e (se rende) atualizar o valor.
  const acts = [
    `<button type="button" class="btn" data-action="pot-move" data-kind="in" data-id="${p.id}">${iconPlus}Guardar</button>`,
    s.value > 0 ? `<button type="button" class="btn" data-action="pot-move" data-kind="out" data-id="${p.id}">${iconArrowOut}Retirar</button>` : '',
    yields ? `<button type="button" class="btn" data-action="pot-move" data-kind="value" data-id="${p.id}" aria-label="Atualizar valor">${catIconSvg('pencil')}Valor</button>` : ''
  ].filter(Boolean);
  wrap.appendChild(el(`<div class="sv-acts sv-acts--${acts.length}">${acts.join('')}</div>`));

  const moves = movesFor(p.id);
  wrap.appendChild(el(`
    <section class="card" aria-label="O que aconteceu">
      <p class="card__q">O que aconteceu</p>
      <div class="sv-moves">${moves.length ? moves.map((m) => moveRowHtml(m, false, pk)).join('') : '<p class="card__b">Ainda sem movimentos. Toca em Guardar para começar.</p>'}</div>
    </section>`));
}

/** Vence em breve (ou já venceu): renovar, juntar a uma meta ou levantar. */
function maturityCard(p, s, days, goal) {
  const em = STATE.goals.find((x) => x.emergency && goalInfo(x).status !== 'done');
  const when = days < 0 ? `Venceu a ${shortDate(p.maturity)}` : days === 0 ? 'Vence hoje' : `Vence ${inDaysText(days)}`;
  const opts = [];
  if (!goal && em) opts.push(`<button type="button" class="btn btn-block sv-opt" data-action="pot-set-goal" data-id="${p.id}" data-goal="${em.id}">${iconShield}Juntar à reserva</button>`);
  else if (!goal) opts.push(`<button type="button" class="btn btn-block sv-opt" data-action="pot-goal" data-id="${p.id}">${ICON_POU}Ligar a uma meta</button>`);
  opts.push(`<button type="button" class="btn btn-block sv-opt" data-action="edit-pot" data-id="${p.id}">${iconRepeat}Renovar</button>`);
  opts.push(`<button type="button" class="btn btn-block sv-opt" data-action="pot-move" data-kind="out" data-id="${p.id}">${iconDownload}Levantar para uma conta</button>`);
  let text = goal ? `Serve ${escapeHtml(goal.name)}. Se renovares (muda o vencimento), continua a contar para a meta.` : 'Este dinheiro não tem meta.';
  if (!goal && em) {
    const gi = goalInfo(em);
    text += ` A tua reserva está a <b>${formatPct(gi.pct)}</b>: com este dinheiro ${s.value >= gi.remaining ? 'fica completa' : 'fica mais perto'}.`;
  }
  return el(`
    <section class="card sv-due-card" aria-label="${when}">
      <div class="card-head sv-head"><p class="card__q">${when} · o que fazer?</p><b class="badge badge--warn">${iconAlert}por decidir</b></div>
      <p class="card__a">${K(s.value)} ${days < 0 ? 'estão' : 'ficam'} livres.</p>
      <p class="card__b">${text}</p>
      <div class="sv-opts">${opts.join('')}</div>
    </section>`);
}

const MOVE_COPY = {
  in: { title: 'Guardaste', cls: 'in' },
  out: { title: 'Retiraste', cls: 'out' }
};
/** Linha do histórico: um ponto (na cor do pilar quando entra), o quê, quando e quanto. `withPot`: junta o nome da aplicação. */
function moveRowHtml(m, withPot, pk = 'pou') {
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


/** Conta do último movimento com conta (o hábito repete-se), ou a primeira conta. */
function lastAccountFor(potIds) {
  const m = STATE.savingMoves.filter((x) => potIds.includes(x.potId)).sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')))
    .find((x) => x.accountId && STATE.accounts.some((a) => a.id === x.accountId));
  return m ? m.accountId : (STATE.accounts[0] ? STATE.accounts[0].id : '');
}

/** Grava um movimento de uma aplicação (novo, ou a mudança de `old`). Devolve false se não chegou a gravar. */
async function saveMove(move, { old = null, ops = [] } = {}) {
  // Mudar o passado não pode deixar a aplicação abaixo de zero (ex.: baixar um "Guardaste" que já foi levantado).
  const after = potStats(move.potId).value - (old ? moveEffect(old) : 0) + moveEffect(move);
  if (old && after < -0.004) { showToast(`Assim a aplicação ficava com ${formatKz(after)}: já tiraste parte deste dinheiro`, 'warn'); return false; }
  const cash = !old || old.amount !== move.amount || old.date !== move.date || (old.accountId || null) !== move.accountId;
  const free = cash ? await confirmReconciled([...(old ? [{ accountId: old.accountId, date: old.date }] : []), { accountId: move.accountId, date: move.date, fresh: !old }]) : [];
  if (!free) return false;
  await DB.batch([...free, ...ops, ['put', 'savingMoves', move]]);
  await loadState();
  return true;
}
/** Quanto um movimento muda o valor da aplicação. */
const moveEffect = (m) => (m.kind === 'out' ? -m.amount : m.amount);

/** Depois de ligar/criar uma aplicação: se o veículo não serve o prazo da meta, avisa logo. */
function toastIfWarned(p) {
  const w = potWarnings(potById(p.id) || p);
  if (w.length) setTimeout(() => showToast('Vê o aviso sobre o prazo desta meta', 'warn'), 900);
}

/* ======================= Criar / editar meta ======================= */

const DEADLINE_OPTS = [['', 'Sem prazo'], ['6', '6 meses'], ['12', '1 ano'], ['24', '2 anos'], ['pick', 'Escolher…']];

/**
 * Folha de meta. Enquanto não houver fundo de emergência, a opção aparece recomendada.
 * `draft` (nova meta): { name, target, deadline, emergency } já preenchidos (ex.: guardar para uma anual das Recorrentes);
 * `potId`: a aplicação que fica logo ligada a ela.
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
      ${otherEmergency ? '' : `<label class="check-row"><input type="checkbox" name="emergency" ${emergency ? 'checked' : ''}> <span>É a reserva para imprevistos${existing ? '' : ' <span class="opt">· recomendado para começar</span>'}</span></label>`}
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
        <div class="chip-group" id="goalColors">${CATEGORY_PALETTE.map((c) => `<button type="button" class="color-swatch${c === color ? ' active' : ''}" data-color="${c}" style="background:${colorVar(c)}" aria-label="${COLOR_NAMES[c]}"></button>`).join('')}</div>
        <div class="icon-grid" id="goalIcons">${CAT_ICON_ORDER.map((k) => `<button type="button" class="icon-grid__btn" data-icon="${k}" aria-label="${CAT_ICON_NAMES[k]}">${catIconSvg(k)}</button>`).join('')}</div>`)}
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
      ? (avg > 0 ? 'Costuma-se guardar 3 a 6 meses dos gastos. Fica num sítio seguro e de acesso rápido.' : 'Costuma-se guardar 3 a 6 meses dos gastos, num sítio seguro e de acesso rápido.')
      : '';
  };
  form.name.addEventListener('input', sync);
  if (form.emergency) form.emergency.addEventListener('change', () => {
    if (form.emergency.checked && !form.name.value.trim()) form.name.value = 'Reserva';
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

  onSubmit(form, async () => {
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
    const pot = !existing && draft.potId ? potById(draft.potId) : null;
    await DB.batch([['put', 'goals', record], ...(pot ? [['put', 'savings', { ...pot, goalId: record.id }]] : [])]);
    await loadState();
    if (existing) { closeSheet(); render(); showToast('Meta atualizada'); } else { openGoal(record.id); showToast(pot ? `Meta criada, com ${pot.name}` : 'Meta criada · toca em Guardar para começar'); }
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
  // Numa conta tua: qualquer conta que ainda não guarde outra aplicação.
  const holdable = STATE.accounts.filter((a) => !STATE.savings.some((p) => p.holdIn === a.id && (!existing || p.id !== existing.id)));
  let hold = existing && existing.holdIn && holdable.some((a) => a.id === existing.holdIn) ? existing.holdIn : '';
  let where = hold ? 'acc' : 'out';

  const body = el(`
    <form class="stack" id="svForm">
      <div class="cat-preview"><div class="cat-dot cat-dot--lg" id="svPreview"></div></div>
      ${holdable.length ? `<div class="field">
        <label>Onde está o dinheiro?</label>
        <div class="segmented" id="svWhere" role="group" aria-label="Onde está o dinheiro">
          <button type="button" data-where="acc" aria-pressed="${where === 'acc'}" class="${where === 'acc' ? 'active' : ''}">Numa conta tua</button>
          <button type="button" data-where="out" aria-pressed="${where === 'out'}" class="${where === 'out' ? 'active' : ''}">Noutro sítio</button>
        </div>
        <div class="stack-sm${where === 'acc' ? '' : ' hidden'}" id="svHoldBox">
          <div class="hscroll" id="svHold">${holdable.map((a) => `<button type="button" class="chip${a.id === hold ? ' active' : ''}" data-hold="${a.id}" aria-pressed="${a.id === hold}">${accountDotHtml(a)}${escapeHtml(a.name)}</button>`).join('')}</div>
          <p class="sv-note" id="svHoldHint"></p>
        </div>
      </div>` : ''}
      <div class="field">
        <label id="svTypeL">${fromGoal || where === 'acc' ? 'Tipo' : holdable.length ? 'Que tipo?' : 'Onde está o dinheiro?'}</label>
        <div class="hscroll" id="svType">${INVEST_TYPES.map((t) => `<button type="button" class="chip${t.key === type ? ' active' : ''}" data-type="${t.key}">${catIconSvg(t.icon)}${t.label}</button>`).join('')}</div>
        <span id="svTypeHint"></span>
      </div>
      <div class="field"><label>Nome</label><input class="input" type="text" name="name" maxlength="30" placeholder="Ex: Depósito BAI, Poupança BFA" value="${existing ? escapeHtml(existing.name) : ''}" required></div>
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
      <div class="field" id="svOpenF">
        <label>Já tens algum valor aqui? <span class="opt">(opcional)</span></label>
        <input class="input" type="number" inputmode="decimal" step="0.01" min="0" name="opening" placeholder="Kz 0">
        <div class="stack-sm hidden" id="svOpenFrom">
          <div class="hscroll" id="svAcc">${accountChipsHtml('', 'Fora das contas')}</div>
          <span>Se este dinheiro ainda está numa conta do app, escolhe-a: o saldo dela desce o mesmo valor.</span>
        </div>
      </div>`}
      ${moreFieldsHtml('Ícone e cor', `
        <div class="chip-group" id="svColors">${CATEGORY_PALETTE.map((c) => `<button type="button" class="color-swatch${c === color ? ' active' : ''}" data-color="${c}" style="background:${colorVar(c)}" aria-label="${COLOR_NAMES[c]}"></button>`).join('')}</div>
        <div class="icon-grid" id="svIcons">${CAT_ICON_ORDER.map((k) => `<button type="button" class="icon-grid__btn" data-icon="${k}" aria-label="${CAT_ICON_NAMES[k]}">${catIconSvg(k)}</button>`).join('')}</div>`)}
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
  // Numa conta tua: o valor passa a ser o saldo dessa conta, e ela sai do dinheiro disponível.
  const syncHold = () => {
    const box = qs('#svHoldBox', form);
    if (!box) return;
    box.classList.toggle('hidden', where !== 'acc');
    qsa('#svWhere button', form).forEach((b) => { b.classList.toggle('active', b.dataset.where === where); b.setAttribute('aria-pressed', b.dataset.where === where); });
    qsa('#svHold .chip', form).forEach((c) => { c.classList.toggle('active', c.dataset.hold === hold); c.setAttribute('aria-pressed', c.dataset.hold === hold); });
    qs('#svTypeL', form).textContent = fromGoal || where === 'acc' ? 'Tipo' : 'Que tipo?';
    const open = qs('#svOpenF', form);
    if (open) open.classList.toggle('hidden', where === 'acc');
    const acc = where === 'acc' && hold ? accountById(hold) : null;
    const nm = form.name.value.trim() || 'Esta aplicação';
    qs('#svHoldHint', form).innerHTML = acc
      ? `<span><b>${escapeHtml(nm)}</b> passa a valer o saldo de <b>${escapeHtml(acc.name)}</b>: ${formatKz(ownBalance(acc.id) + (existing ? potMovesValue(existing.id) : 0))} hoje. ${escapeHtml(acc.name)} deixa de contar no dinheiro disponível e continua no teu património. Passar dinheiro para lá conta como guardar, não como gasto.</span>`
      : '<span>Escolhe a conta onde está o dinheiro.</span>';
  };
  qsa('#svWhere button', form).forEach((b) => b.addEventListener('click', () => { where = b.dataset.where; syncHold(); }));
  qsa('#svHold .chip', form).forEach((c) => c.addEventListener('click', () => { hold = c.dataset.hold; if (!form.name.value.trim() && !existing) form.name.value = accountById(hold).name; syncHold(); sync(); }));
  form.name.addEventListener('input', syncHold);
  syncHold();
  const getGoal = fromGoal ? () => presetGoal : STATE.goals.length ? singleChoice(form, '#svGoal .chip', 'goal', () => syncPillar()) : () => '';
  syncPillar();
  let getAcc = () => '';
  if (!existing) {
    getAcc = singleChoice(form, '#svAcc .chip', 'acc');
    form.opening.addEventListener('input', () => qs('#svOpenFrom', form).classList.toggle('hidden', !(parseFloat(form.opening.value) > 0)));
  }
  sync();

  onSubmit(form, async () => {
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
    if (where === 'acc') {
      if (!hold) { showToast('Escolhe a conta onde está o dinheiro', 'warn'); return; }
      record.holdIn = hold;
    }
    const opening = existing || where === 'acc' ? 0 : parseFloat(form.opening.value) || 0;
    await DB.batch([['put', 'savings', record], ...(opening > 0 ? [['put', 'savingMoves', {
      id: DB.uid(), potId: record.id, kind: 'in', amount: opening, date: todayISO(), accountId: getAcc() || null, note: 'Valor inicial', createdAt: new Date().toISOString()
    }]] : [])]);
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
      ${others.length ? `<div class="sv-list sv-pick">${others.map((p) => {
        const g = goalOfPot(p);
        return `
        <button type="button" class="sv-row" data-pick="${p.id}">
          ${tileHtml(p)}
          <span class="sv-row__body"><span class="sv-row__name">${escapeHtml(p.name)}</span>
            <span class="sv-row__sub">${investType(p.invest).label}${g ? ` · <span class="t-warn">sai de ${escapeHtml(g.name)}</span>` : ''}</span></span>
          <span class="sv-row__end"><b class="v">${short(potStats(p.id).value)}</b></span>
        </button>`;
      }).join('')}</div>
      <p class="t-foot">Cada aplicação serve uma meta. Se precisares de dividir, cria duas aplicações.</p>` : ''}
      <button type="button" class="btn btn-block" id="svNewLinked">${iconPlus} Noutro sítio</button>
    </div>`);
  qsa('[data-pick]', body).forEach((b) => onTap(b, async () => {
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
  qsa('[data-goal]', body).forEach((b) => onTap(b, async () => {
    await DB.put('savings', { ...p, goalId: b.dataset.goal || null });
    await loadState();
    closeSheet();
    render();
    showToast(b.dataset.goal ? 'Ligada à meta' : 'Sem meta');
    if (b.dataset.goal) toastIfWarned(p);
  }));
  qs('#svNewGoal', body).addEventListener('click', () => openGoalSheet(null, { potId: p.id }));
  openSheet('Para que meta?', body);
}

/* ======================= Guardar / Retirar / Atualizar valor ======================= */

/** Chips de valor rápido para guardar numa meta: o do mês e o que falta. */
function goalQuick(goal) {
  if (!goal) return [];
  const g = goalInfo(goal);
  const q = [];
  if (g.monthly) q.push([g.monthly, `<span class="v">${short(g.monthly)}</span> · o do mês`]);
  if (g.remaining > 0 && g.remaining !== g.monthly) q.push([g.remaining, `O que falta · <span class="v">${short(g.remaining)}</span>`]);
  return q;
}

/** Corpo comum de Guardar/Retirar: valor grande, chips rápidos, onde, conta, data e nota. `opts.value` já preenchido; `opts.after` = a linha "a meta fica em…". */
function moveFormHtml(isIn, quick, accId, extra, max, opts = {}) {
  return `
    <form class="stack" id="svMove">
      <div class="amount-field"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" ${max !== undefined ? `max="${max}"` : ''} name="amount" placeholder="0" ${opts.value ? `value="${opts.value}"` : ''} required aria-label="Valor em kwanzas"></div>
      ${quick.length ? `<div class="chip-group center-row" id="svQuick">${quick.map(([v, l]) => `<button type="button" class="chip" data-v="${v}">${l}</button>`).join('')}</div>` : ''}
      ${extra || ''}
      ${STATE.accounts.length ? `
      <div class="field">
        <label>${isIn ? 'Sai de' : 'Entra em'}</label>
        <div class="hscroll" id="svAcc">${accountChipsHtml(accId)}</div>
        <span>${isIn ? 'O saldo da conta desce e o dinheiro passa a estar guardado. Não conta como gasto.' : 'O dinheiro volta à conta. Não conta como entrada.'}</span>
      </div>` : ''}
      ${moreFieldsHtml('Data e nota', dateFieldHtml(todayISO()) + noteFieldHtml('', isIn ? 'Ex: parte do salário' : 'Ex: para a propina'))}
      ${opts.after || ''}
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
  syncQuick();
  return STATE.accounts.length ? singleChoice(form, '#svAcc .chip', 'acc') : () => '';
}
const reachedToast = (goal, wasDone, amount) => {
  const nowDone = goal && goalInfo(goal).status === 'done';
  showToast(nowDone && !wasDone ? `${goal.emergency ? 'Reserva completa' : `Meta atingida: ${goal.name}`}! 🎉` : `Guardaste ${formatKz(amount)}`);
};

/** Guardar numa meta: escolhe a aplicação (ou cria "Dinheiro guardado" se ainda não houver nenhuma). Vem com o valor do mês. */
export function openGoalSaveSheet(goalId) {
  const goal = goalById(goalId);
  if (!goal) return;
  const g0 = goalInfo(goal);
  const pots = potsOfGoal(goal.id);
  const warned = new Set(goalWarnings(goal).map((w) => w.potId));
  const ok = pots.filter((p) => !warned.has(p.id));
  const lastIn = STATE.savingMoves.filter((m) => m.kind === 'in' && ok.some((p) => p.id === m.potId))
    .sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')))[0];
  const def = lastIn ? lastIn.potId : (ok[0] || pots[0] || {}).id;
  const where = pots.length
    ? `<div class="field"><label>Onde guardas?</label><div class="hscroll" id="svWhere">${pots.map((p) => `<button type="button" class="chip sv-chip2${p.id === def ? ' active' : ''}" data-where="${p.id}"><b>${escapeHtml(p.name)}</b><small class="v">${short(potStats(p.id).value)}</small></button>`).join('')}</div></div>`
    : '<p class="t-foot center">Fica como <b>Dinheiro guardado</b> desta meta. Podes mudar o tipo depois (ex.: conta poupança).</p>';
  const after = g0.target > 0 ? `<p class="sv-after sv-c-${goalPil(goal)} hidden" id="svAfter" aria-live="polite"></p>` : '';
  const body = el(moveFormHtml(true, goalQuick(goal), lastAccountFor(pots.map((p) => p.id)), where, undefined, { value: g0.monthly || '', after }));
  const form = body;
  const getAcc = wireMoveForm(form);
  const getWhere = pots.length ? singleChoice(form, '#svWhere .chip', 'where') : () => '';
  // O que acontece à meta com este valor, enquanto escreves.
  const afterEl = qs('#svAfter', form);
  const syncAfter = () => {
    if (!afterEl) return;
    const v = parseFloat(form.amount.value) || 0;
    const nv = g0.value + v;
    afterEl.classList.toggle('hidden', !(v > 0));
    afterEl.innerHTML = `${catIconSvg(itemIcon(goal))}<span>${goal.emergency ? 'A reserva' : 'A meta'} fica em <b class="v">${short(nv)}</b> · ${formatPct(barPct(nv, g0.target))}</span>`;
  };
  form.amount.addEventListener('input', syncAfter);
  syncAfter();

  onSubmit(form, async () => {
    const amount = parseFloat(form.amount.value) || 0;
    if (amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    const wasDone = goalInfo(goal).status === 'done';
    let potId = getWhere();
    const ops = [];
    if (!potId) {
      potId = DB.uid();
      ops.push(['put', 'savings', { id: potId, name: goal.name, color: itemColor(goal), icon: null, invest: 'cash', rate: null, maturity: null, goalId: goal.id, createdAt: todayISO() }]);
    }
    if (!(await saveMove({ id: DB.uid(), potId, kind: 'in', amount, date: form.date.value || todayISO(), accountId: getAcc() || null, note: form.note.value.trim(), createdAt: new Date().toISOString() }, { ops }))) return;
    closeSheet();
    render();
    reachedToast(goal, wasDone, amount);
  });
  openSheet(`<span class="sv-title sv-title--${goalPil(goal)}">${tileHtml(goal)}<span>Guardar para ${escapeHtml(goal.name)}</span></span>`, body);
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

  onSubmit(form, async () => {
    const amount = parseFloat(form.amount.value) || 0;
    if (amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    if (!isIn && amount > s.value + 0.001) { showToast(`Só tens ${formatKz(s.value)} nesta aplicação`, 'warn'); return; }
    const wasDone = goal && goalInfo(goal).status === 'done';
    if (!(await saveMove({ id: DB.uid(), potId: p.id, kind, amount, date: form.date.value || todayISO(), accountId: getAcc() || null, note: form.note.value.trim(), createdAt: new Date().toISOString() }))) return;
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
      : 'Juros ou ganho recebidos dentro da aplicação. Para uma perda, toca em ±.';
  };
  // O "±" só faz falta no "quanto rendeu" (uma perda); quanto vale nunca é negativo.
  const syncSign = () => { const s = qs('.sign-btn', form); if (s) s.classList.toggle('hidden', mode === 'total'); };
  syncSign();
  qsa('#svValMode button', form).forEach((b) => b.addEventListener('click', () => {
    mode = b.dataset.mode;
    syncSign();
    qsa('#svValMode button', form).forEach((x) => x.classList.toggle('active', x === b));
    form.amount.value = mode === 'total' ? current : '';
    form.amount.dispatchEvent(new Event('input'));
    form.amount.focus();
  }));
  form.amount.addEventListener('input', syncHint);
  syncHint();

  onSubmit(form, async () => {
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
      <div class="more-menu sv-menu hidden" id="svMoveMenu"><button type="button" class="more-menu__item" id="svMoveDel" data-del>${iconTrash}Apagar movimento</button></div>
      <p class="t-sub center">${label}${p ? ` · ${escapeHtml(p.name)}` : ''}</p>
      <div class="amount-field"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" ${isValue ? '' : 'min="0"'} name="amount" value="${m.amount}" required aria-label="Valor em kwanzas"></div>
      ${isValue ? '<p class="t-foot center">Valor negativo = perda.</p>' : ''}
      ${!isValue && STATE.accounts.length ? `<div class="field"><label>Conta</label><div class="hscroll" id="svAcc">${accountChipsHtml(m.accountId || '')}</div></div>` : ''}
      ${dateFieldHtml(m.date)}
      ${noteFieldHtml(m.note || '')}
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">Guardar</button>
      </div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const getAcc = !isValue && STATE.accounts.length ? singleChoice(form, '#svAcc .chip', 'acc') : () => m.accountId || '';
  onSubmit(form, async () => {
    const amount = parseFloat(form.amount.value);
    if (!Number.isFinite(amount) || amount === 0 || (!isValue && amount < 0)) { showToast('Indica o valor', 'warn'); return; }
    if (!(await saveMove({ ...m, amount, date: form.date.value || m.date, accountId: isValue ? null : getAcc() || null, note: form.note.value.trim() }, { old: m }))) return;
    closeSheet();
    render();
    showToast('Movimento atualizado');
  });
  onTap(qs('#svMoveDel', form), async () => {
    const after = potStats(m.potId).value - moveEffect(m);
    if (after < -0.004) { showToast(`Sem este movimento a aplicação ficava com ${formatKz(after)}: já tiraste parte deste dinheiro`, 'warn'); return; }
    const hit = reconciledHits([{ accountId: m.accountId, date: m.date }]);
    if (!(await askConfirm(`Apagar “${label} ${formatKz(Math.abs(m.amount))}”?`, 'Apagar', true, `${m.accountId ? 'O saldo da conta volta ao que era. ' : ''}${reconciledNote(hit).trim()}`.trim()))) return;
    await DB.batch([...uncheckOps(hit), ['delete', 'savingMoves', m.id]]);
    await loadState();
    closeSheet();
    render();
    showToast('Movimento apagado');
  });
  // Apagar não fica à vista: está no ⋮ do topo da folha.
  openSheet('Movimento', body, { head: `<button type="button" class="sheet__more" id="svMoveMore" aria-label="Mais opções" aria-expanded="false" aria-controls="svMoveMenu">${iconMoreDots}</button>` });
  const moreBtn = document.getElementById('svMoveMore');
  if (moreBtn) moreBtn.addEventListener('click', () => {
    const menu = qs('#svMoveMenu', form);
    const show = menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !show);
    moreBtn.setAttribute('aria-expanded', String(show));
  });
}

/* ======================= Apagar ======================= */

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
  const msg = `Apagar ${escapeHtml(p.name)}?`;
  const detail = [
    moves.length ? `O histórico sai também (${moves.length} ${moves.length === 1 ? 'movimento' : 'movimentos'}).` : '',
    value > 0 ? `Os <b>${K(value)}</b> deixam de contar${p.goalId ? ' na meta' : ''}.` : '',
    linked ? 'As contas ligadas voltam ao saldo que teriam sem estes movimentos. Se levantaste o dinheiro, usa antes <b>Retirar</b>.' : ''
  ].filter(Boolean).join(' ');
  const hit = reconciledHits(moves.map((m) => ({ accountId: m.accountId, date: m.date })));
  if (!(await askConfirm(msg, 'Apagar', true, `${detail} ${reconciledNote(hit).trim()}`.trim()))) return;
  await DB.batch([...uncheckOps(hit), ...moves.map((m) => ['delete', 'savingMoves', m.id]), ['delete', 'savings', p.id]]);
  await loadState();
  showToast('Aplicação apagada');
  if (p.goalId && goalById(p.goalId)) { openGoal(p.goalId); return; }
  UI.potId = null;
  history.replaceState(null, '', '#/futuro');
  render();
}

export async function deleteGoal(goalId) {
  const goal = goalById(goalId);
  if (!goal) return;
  const pots = potsOfGoal(goal.id);
  const detail = pots.length ? `O dinheiro não se perde: ${pots.length === 1 ? 'a aplicação fica' : `as ${pots.length} aplicações ficam`} no Futuro, sem meta.` : 'Não dá para desfazer.';
  if (!(await askConfirm(`Apagar a meta ${escapeHtml(goal.name)}?`, 'Apagar', true, detail))) return;
  await DB.batch([...pots.map((p) => ['put', 'savings', { ...p, goalId: null }]), ['delete', 'goals', goal.id]]);
  await loadState();
  UI.goalId = null;
  history.replaceState(null, '', '#/futuro');
  render();
  showToast('Meta apagada');
}
