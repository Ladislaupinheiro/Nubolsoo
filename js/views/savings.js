/* =========================================================
   views/savings.js — Futuro (identidade "Noite expressiva"): metas (o destino) e aplicações (o veículo).
   Topo: "Quanto já guardaste?" com o total no fim de cada mês. Cada meta tem uma barra com o traço de
   "hoje" (onde devias estar para chegar a tempo) e o estado em ícone + palavra.
   Lista (#/futuro): só metas; o separador Metas | Aplicações aparece quando há investimentos ou dinheiro sem meta.
   Página da meta (#/futuro/meta/<id>) ou da aplicação (#/futuro/<id>).
   A meta mostra o progresso, onde está o dinheiro e avisos (prazo, risco, acesso); a aplicação mostra
   valor, rendimento e vencimento. Guardar numa meta escolhe a aplicação (ou cria "Dinheiro guardado").
   ========================================================= */

import { CAT_ICON_ORDER, catIconSvg, guessCatIcon } from '../core/cat-icons.js';
import { CATEGORY_PALETTE } from '../core/constants.js';
import { colorVar, nextColor, tintStyle } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { MONTH_NAMES } from '../core/constants.js';
import { currentMonthKey, formatKz, formatKzCompact, monthShortLabel, monthsBack, shortDate, todayISO } from '../core/format.js';
import { iconAlert, iconArrowIn, iconArrowOut, iconCalendar, iconCheck, iconChevronRight, iconOver, iconPlus, iconTrend } from '../core/icons.js';
import {
  INVEST_TYPES, avgMonthlyExpense, goalById, goalInfo, goalMoves, goalOfPot, goalReachedMoveId, goalWarnings, inDaysText,
  investType, isoInMonths, maturityDays, monthlyYield, movesFor, potById, potStats, potWarnings, potYields, potsOfGoal, savingsSummary, totalSavings
} from '../core/savings.js';
import { divergingColumnsHtml, wireTips } from '../ui/viz.js';
import { paceBarHtml } from './budget.js';
import { STATE, UI, loadState } from '../core/state.js';
import { render } from '../router.js';
import { askConfirm, closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { emptyArtHtml, fitAmountInput } from '../ui/widgets.js';
import { accountChipsHtml, dateFieldHtml, moreFieldsHtml, noteFieldHtml, singleChoice, wireDate } from './form-parts.js';

const signed = (v) => `${v >= 0 ? '+' : '−'}${formatKz(Math.abs(v))}`;
const pctText = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')}%`;
const rateText = (r) => `${String(r).replace('.', ',')}%`;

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

/** Anel de progresso (0–100). `inner`: HTML no centro (ícone ou %). */
export function ringHtml(pct, color, inner, big) {
  const p = Math.max(0, Math.min(100, pct));
  return `
    <div class="ring${big ? ' ring--lg' : ''}" style="--c:${colorVar(color)}">
      <svg class="ring__svg" viewBox="0 0 44 44" aria-hidden="true">
        <circle class="ring__track" cx="22" cy="22" r="19"/>
        <circle class="ring__bar" cx="22" cy="22" r="19" pathLength="100" style="--off:${100 - p}"/>
      </svg>
      <div class="ring__in">${inner}</div>
    </div>`;
}

function investSubHtml(p) {
  const t = investType(p.invest);
  const days = maturityDays(p);
  const bits = [t.label];
  if (potYields(p) && p.rate > 0) bits.push(`${rateText(p.rate)}/ano`);
  if (days !== null) bits.push(days < 0 ? '<span class="t-warn">venceu</span>' : days <= 7 ? `<span class="t-warn">vence ${inDaysText(days)}</span>` : `vence ${shortDate(p.maturity)}`);
  return bits.join(' · ');
}

/** Estado de uma meta em ícone + palavra. */
function goalBadge(g, goal) {
  switch (g.status) {
    case 'done': return `<b class="badge badge--good">${iconCheck}${goal.emergency ? 'Completo' : 'Conseguiste'}</b>`;
    case 'late': return `<b class="badge badge--bad">${iconOver}Prazo passou</b>`;
    case 'behind': return `<b class="badge badge--warn">${iconAlert}Atrasada</b>`;
    case 'ontrack': return `<b class="badge badge--good">${iconCheck}Vais a tempo</b>`;
    default: return '';
  }
}

/** O que fazer a seguir, numa frase curta (vazia quando já está feita). */
function goalNextText(g, goal) {
  const dl = goal.deadline ? `${MONTH_NAMES[Number(goal.deadline.slice(5, 7)) - 1].toLowerCase()} de ${goal.deadline.slice(0, 4)}` : '';
  switch (g.status) {
    case 'done': return '';
    case 'late': return `Faltam ${formatKz(g.remaining)}. O prazo era ${dl}.`;
    case 'behind': case 'ontrack': return `Guarda <b>${formatKz(g.monthly)}</b> por mês até ${dl}.`;
    default: return `Faltam ${formatKz(g.remaining)}. Sem prazo.`;
  }
}

/** Linha de uma meta: barra com o traço de "hoje" (onde devias estar), cor pelo estado. */
function goalRowHtml(goal) {
  const g = goalInfo(goal);
  const warn = goalWarnings(goal).length ? `<span class="sv-flag" aria-label="Tem avisos">${iconAlert}</span>` : '';
  const status = g.status === 'late' ? 'over' : g.status === 'behind' ? 'ahead' : 'ok';
  return `
    <button type="button" class="sv-goal" data-action="open-goal" data-id="${goal.id}">
      <span class="sv-goal__top">
        ${tileHtml(goal, 'sm')}
        <span class="sv-goal__name">${escapeHtml(goal.name)}${warn}</span>
        ${goalBadge(g, goal)}
      </span>
      ${paceBarHtml(g.value, g.target, g.status === 'late' || g.status === 'done' ? 0 : g.expected || 0, status)}
      <span class="sv-goal__foot"><span><b>${formatKz(g.value)}</b> de ${formatKz(g.target)}</span><span>${Math.floor((g.value / (g.target || 1)) * 100)}%</span></span>
      ${goalNextText(g, goal) ? `<span class="sv-goal__next">${goalNextText(g, goal)}</span>` : ''}
    </button>`;
}

/** Linha de uma aplicação. `withGoal`: mostra a que meta serve (na lista de aplicações). */
function potRowHtml(p, withGoal) {
  const s = potStats(p.id);
  const goal = goalOfPot(p);
  const goalLine = !withGoal ? '' : goal
    ? `<span class="kp-row__sub sv-row__goal">→ ${escapeHtml(goal.name)}</span>`
    : '<span class="kp-row__sub sv-row__goal t-warn">Sem meta</span>';
  return `
    <button type="button" class="kp-row sv-pot" data-action="open-pot" data-id="${p.id}">
      ${tileHtml(p)}
      <span class="kp-row__body">
        <span class="kp-row__name">${escapeHtml(p.name)}</span>
        <span class="kp-row__sub">${investSubHtml(p)}</span>
        ${goalLine}
      </span>
      <span class="sv-row__end">
        <span class="kp-row__amount">${formatKz(s.value)}</span>
        ${s.gain !== 0 ? `<span class="t-foot ${s.gain > 0 ? 't-pos' : 't-neg'}">${signed(s.gain)}${s.gainPct !== null ? ` · ${pctText(s.gainPct)}` : ''}</span>` : ''}
      </span>
      ${iconChevronRight}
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

/** Cartão de avisos (meta ou aplicação). Cada aviso abre a aplicação em causa. */
function warningsCardHtml(list, linkPots) {
  if (!list.length) return '';
  return `
    <div class="card sv-warns">
      ${list.map((w) => `
        <div class="sv-warn"${linkPots ? ` data-action="open-pot" data-id="${w.potId}" role="button"` : ''}>
          <span class="sv-warn__ic">${iconAlert}</span>
          <span class="sv-warn__text">${escapeHtml(w.text)}</span>
          ${linkPots ? iconChevronRight : ''}
        </div>`).join('')}
    </div>`;
}

/* ======================= Navegação ======================= */

export function openGoal(id) {
  closeSheet();
  UI.tab = 'futuro';
  UI.goalId = id;
  UI.potId = null;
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

export function setFutureView(view) {
  UI.futureView = view === 'aplicacoes' ? 'aplicacoes' : 'metas';
  render();
}

/* ======================= Lista ======================= */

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
  const wrap = el('<div class="stack"></div>');
  main.appendChild(wrap);

  if (!STATE.goals.length && !STATE.savings.length) {
    UI.futureView = 'metas';
    wrap.appendChild(el(`
      <div class="empty card">${emptyArtHtml('sprout')}
        <p class="display">O teu futuro começa aqui</p>
        <p>Cria a tua primeira <b>meta</b>: para quê, quanto e até quando. Um bom começo é o fundo de emergência.</p>
      </div>`));
    return;
  }

  wrap.appendChild(summaryHero());

  // Começa-se só com metas. O separador "Aplicações" só aparece quando há onde o dinheiro está de facto
  // (conta poupança, depósito, OT…) ou dinheiro sem meta; o "Dinheiro guardado" de cada meta vive dentro dela.
  const showPots = STATE.savings.some((p) => (p.invest || 'cash') !== 'cash' || !goalOfPot(p));
  if (!showPots) UI.futureView = 'metas';
  const view = UI.futureView;
  if (showPots) wrap.appendChild(el(`
    <div class="segmented" role="tablist">
      <button type="button" class="${view === 'metas' ? 'active' : ''}" data-action="future-view" data-view="metas" role="tab">Metas <span class="opt">${STATE.goals.length}</span></button>
      <button type="button" class="${view === 'aplicacoes' ? 'active' : ''}" data-action="future-view" data-view="aplicacoes" role="tab">Aplicações <span class="opt">${STATE.savings.length}</span></button>
    </div>`));

  if (view === 'aplicacoes') renderPotList(wrap); else renderGoalList(wrap);
}

/* Quanto já guardaste? — o total e, por baixo, o total no fim de cada um dos últimos 6 meses. */
function summaryHero() {
  const { total, yearGain, monthSaved } = savingsSummary();
  const cur = currentMonthKey();
  const rows = monthsBack(6, cur).map((k) => {
    const v = k === cur ? total : totalSavings(`${k}-31`);
    return { label: monthShortLabel(k).toLowerCase(), value: v, current: k === cur, tip: `${MONTH_NAMES[Number(k.slice(5, 7)) - 1]}${k === cur ? ' (hoje)' : ''}: ${formatKz(v)}` };
  });
  const showChart = rows.filter((x) => x.value > 0).length > 1;
  const bits = [
    monthSaved ? `<span><b class="${monthSaved > 0 ? 't-pos' : ''}">${signed(monthSaved)}</b> este mês</span>` : '<span>Nada guardado este mês</span>',
    yearGain ? `<span>rendeu <b class="${yearGain > 0 ? 't-pos' : 't-neg'}">${signed(yearGain)}</b> em ${todayISO().slice(0, 4)}</span>` : ''
  ].filter(Boolean).join('');
  const hero = el(`
    <section class="hero" aria-label="Resumo do futuro">
      <div class="hero__label">Quanto já guardaste?</div>
      <div class="hero__value"><span class="cur">Kz</span>${formatKz(total).replace('Kz ', '')}</div>
      <div class="sv-hero__bits">${bits}</div>
      ${showChart ? `<div class="sv-hero__chart">${divergingColumnsHtml(rows, (v) => formatKzCompact(v).replace('Kz ', ''))}</div>` : ''}
    </section>`);
  const viz = qs('[data-viz]', hero);
  if (viz) wireTips(viz);
  return hero;
}

function renderGoalList(wrap) {
  if (!STATE.goals.length) {
    wrap.appendChild(el(`
      <div class="card sv-intro">
        <p class="sv-intro__title">A meta é o destino</p>
        <p>Para quê, quanto e até quando. As aplicações são o caminho: a meta soma o dinheiro de todas as que lhe ligares.</p>
      </div>`));
  } else {
    const goals = goalsInOrder();
    const withDeadline = goals.some((goal) => { const s = goalInfo(goal).status; return s === 'ontrack' || s === 'behind'; });
    const card = el(`<section class="card"><div class="card-head"><h2>Vais chegar lá a tempo?</h2>${withDeadline ? '<span class="legend-today"><i></i>hoje</span>' : ''}</div><div class="sv-goals"></div>${withDeadline ? '<p class="card-note">O traço é onde devias estar hoje para chegar ao prazo.</p>' : ''}</section>`);
    goals.forEach((goal) => qs('.sv-goals', card).appendChild(el(goalRowHtml(goal))));
    wrap.appendChild(card);
  }
  // Dinheiro sem propósito: o "erro comum" — investir sem saber para quê.
  const loose = STATE.savings.filter((p) => !goalOfPot(p) && potStats(p.id).value > 0);
  if (loose.length) {
    const sum = loose.reduce((s, p) => s + potStats(p.id).value, 0);
    wrap.appendChild(el(`
      <button type="button" class="card sv-loose" data-action="future-view" data-view="aplicacoes">
        <span class="sv-warn__ic">${iconAlert}</span>
        <span class="sv-loose__body"><b>${formatKz(sum)} sem meta</b><span>${loose.length === 1 ? 'Uma aplicação não tem' : `${loose.length} aplicações não têm`} propósito. Para que é este dinheiro?</span></span>
        ${iconChevronRight}
      </button>`));
  }
}

function renderPotList(wrap) {
  if (!STATE.savings.length) {
    wrap.appendChild(el(`
      <div class="card sv-intro">
        <p class="sv-intro__title">A aplicação é o veículo</p>
        <p>Onde o dinheiro está de facto: guardado à parte, numa conta poupança, num depósito a prazo, em OT… Liga cada uma à meta que serve.</p>
      </div>`));
    return;
  }
  const byValue = (a, b) => potStats(b.id).value - potStats(a.id).value;
  const card = el('<div class="card"></div>');
  [...STATE.savings].sort(byValue).forEach((p) => card.appendChild(el(potRowHtml(p, true))));
  wrap.appendChild(card);
}

/* ======================= Página da meta ======================= */

function renderGoal(main, goal) {
  const g = goalInfo(goal);
  const pots = potsOfGoal(goal.id);
  const wrap = el('<div class="stack"></div>');
  main.appendChild(wrap);

  const dl = goal.deadline ? shortDate(goal.deadline) : '';
  const edit = `data-action="edit-goal" data-id="${goal.id}"`;
  const chip = {
    done: `<span class="due-chip ok">${iconCheck}${goal.emergency ? 'Fundo completo' : 'Meta atingida'}</span>`,
    late: `<button type="button" class="due-chip late" ${edit}>${iconOver}O prazo passou a ${dl}</button>`,
    behind: `<button type="button" class="due-chip soon" ${edit}>${iconAlert}Atrasada · ${formatKz(g.monthly)}/mês até ${dl}</button>`,
    ontrack: `<button type="button" class="due-chip ok" ${edit}>${iconCheck}Vais a tempo · até ${dl}</button>`,
    open: `<button type="button" class="due-chip" ${edit}>${iconCalendar}Sem prazo · faltam ${formatKz(g.remaining)}</button>`
  }[g.status];
  const ringColor = g.status === 'done' ? 'var(--pos)' : itemColor(goal);
  wrap.appendChild(el(`
    <section class="hero kp-head">
      ${ringHtml(g.pct, ringColor, `${Math.floor(g.pct)}<small>%</small>`, true)}
      ${goal.emergency ? '<p class="kp-head__line">Fundo de emergência</p>' : ''}
      <div class="kp-head__amount">${formatKz(g.value)}</div>
      <p class="kp-head__sub">de ${formatKz(g.target)}</p>
      ${chip}
    </section>`));

  const warns = warningsCardHtml(goalWarnings(goal), true);
  if (warns) wrap.appendChild(el(warns));

  // Onde está o dinheiro: as aplicações ligadas.
  const where = el(`<section class="card"><div class="card-head"><h2>Onde está o dinheiro?</h2></div></section>`);
  if (!pots.length) where.appendChild(el('<p class="t-foot sv-where-empty">Ao tocares em <b>Guardar</b>, o valor fica como dinheiro guardado desta meta. Não precisas de mais nada.</p>'));
  pots.forEach((p) => where.appendChild(el(potRowHtml(p))));
  where.appendChild(el(`
    <button type="button" class="sv-add-row" data-action="goal-link-pot" data-id="${goal.id}">
      <span class="sv-add-row__ic">${iconPlus}</span>
      <span class="sv-add-row__body">Está noutro sítio?<small>Conta poupança, depósito a prazo, OT…</small></span>
    </button>`));
  wrap.appendChild(where);

  // Histórico de todas as aplicações da meta, com a marca do dia em que foi atingida.
  const moves = goalMoves(goal);
  if (moves.length) {
    const reached = goalReachedMoveId(goal);
    const card = el(`<section class="card"><div class="card-head"><h2>Como foste guardando?</h2></div><div class="kp-timeline"></div></section>`);
    const list = qs('.kp-timeline', card);
    moves.forEach((m) => {
      if (m.id === reached) list.appendChild(el(`<div class="kp-mark">🎉 Meta atingida · ${shortDate(m.date)}</div>`));
      list.appendChild(el(moveRowHtml(m, pots.length > 1)));
    });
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
}

/* ======================= Página da aplicação ======================= */

function renderPot(main, p) {
  const s = potStats(p.id);
  const t = investType(p.invest);
  const yields = potYields(p);
  const goal = goalOfPot(p);
  const mDays = maturityDays(p);
  const wrap = el('<div class="stack"></div>');
  main.appendChild(wrap);

  const chip = s.gain !== 0
    ? `<span class="due-chip ${s.gain > 0 ? 'ok' : 'late'}">${iconTrend}${signed(s.gain)}${s.gainPct !== null ? ` · ${pctText(s.gainPct)}` : ''}</span>` : '';
  wrap.appendChild(el(`
    <section class="hero kp-head">
      ${tileHtml(p, 'lg')}
      <p class="kp-head__line">${t.label}</p>
      <div class="kp-head__amount">${formatKz(s.value)}</div>
      ${chip}
    </section>`));

  // Para que é este dinheiro?
  wrap.appendChild(el(goal ? `
    <div class="menu-list">
      <button type="button" class="menu-row" data-action="open-goal" data-id="${goal.id}">
        <span class="menu-row__label">Serve a meta<span>${escapeHtml(goal.name)} · ${Math.floor(goalInfo(goal).pct)}% de ${formatKz(goal.target)}</span></span>${iconChevronRight}
      </button>
    </div>` : `
    <button type="button" class="card sv-loose" data-action="pot-goal" data-id="${p.id}">
      <span class="sv-warn__ic">${iconAlert}</span>
      <span class="sv-loose__body"><b>Sem meta</b><span>Para que é este dinheiro? Liga-o a uma meta para acompanhares o progresso.</span></span>
      ${iconChevronRight}
    </button>`));

  const warns = warningsCardHtml(potWarnings(p), false);
  if (warns) wrap.appendChild(el(warns));

  if (yields) {
    const yieldM = monthlyYield(p);
    const facts = [
      ['Investido', formatKz(s.contributed)],
      ['Rendimento', s.gain ? `<span class="${s.gain > 0 ? 't-pos' : 't-neg'}">${signed(s.gain)}</span>` : formatKz(0)],
      p.rate > 0 ? ['Taxa', `${rateText(p.rate)} ao ano`] : null,
      yieldM ? ['Rende por mês', `≈ ${formatKz(yieldM)} <span class="opt">bruto</span>`] : null,
      p.maturity ? ['Vencimento', `${shortDate(p.maturity)}${mDays !== null ? ` <span class="${mDays <= 7 ? 't-warn' : 'opt'}">· ${mDays < 0 ? 'venceu' : inDaysText(mDays)}</span>` : ''}`] : null
    ].filter(Boolean);
    wrap.appendChild(el(`<div class="card sv-facts">${facts.map(([l, v]) => `<div class="sv-fact"><span class="l">${l}</span><span class="v">${v}</span></div>`).join('')}</div>`));
  }

  const action = (attrs, ic, label) => `
    <button type="button" class="kp-action" ${attrs}><span class="kp-action__ic">${ic}</span>${label}</button>`;
  // "Guardar" é a ação principal do ecrã (botão flutuante); aqui ficam só as secundárias.
  const secondary = [
    s.value > 0 ? action(`data-action="pot-move" data-kind="out" data-id="${p.id}"`, iconArrowOut, 'Retirar') : '',
    yields ? action(`data-action="pot-move" data-kind="value" data-id="${p.id}"`, iconTrend, 'Atualizar valor') : ''
  ].join('');
  if (secondary) wrap.appendChild(el(`<div class="kp-actions">${secondary}</div>`));

  const moves = movesFor(p.id);
  const card = el(`<section class="card"><div class="card-head"><h2>O que aconteceu?</h2></div><div class="kp-timeline"></div></section>`);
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
 * `draft` (nova meta): { name, target, deadline } já preenchidos (ex.: guardar para uma anual das Recorrentes).
 */
export function openGoalSheet(goalId, draft = {}) {
  const existing = goalId ? goalById(goalId) : null;
  let color = existing ? itemColor(existing) : nextColor(STATE.goals.length);
  let icon = existing && existing.icon ? existing.icon : null; // null = segue o nome
  const curDeadline = existing ? existing.deadline || null : draft.deadline || null;
  const emergency = !!(existing && existing.emergency);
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
  singleChoice(form, '#svType .chip', 'type', (v) => { type = v; sync(); });
  const getGoal = fromGoal ? () => presetGoal : STATE.goals.length ? singleChoice(form, '#svGoal .chip', 'goal') : () => '';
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
    + (pots.length ? ` O dinheiro não se perde: ${pots.length === 1 ? 'a aplicação fica' : `as ${pots.length} aplicações ficam`} em Aplicações, sem meta.` : '');
  if (!(await askConfirm(msg, 'Eliminar'))) return;
  for (const p of pots) await DB.put('savings', { ...p, goalId: null });
  await DB.delete('goals', goal.id);
  await loadState();
  UI.goalId = null;
  if (pots.length) UI.futureView = 'aplicacoes';
  history.replaceState(null, '', '#/futuro');
  render();
  showToast('Meta eliminada');
}
