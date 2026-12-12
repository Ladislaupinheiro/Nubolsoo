/* =========================================================
   views/dashboard.js — Início (identidade "Noite expressiva").
   Ordem: "quanto tenho?" (herói em lima, com o mês em linha e a previsão) → "o que tenho de fazer?"
   (cartões Para tratar) → "estou dentro do plano?" (barras com o traço de hoje) → metas →
   "quanto sobrou por mês?" → contas e kilapes.
   Cada cartão com gráfico tem como título a pergunta a que responde.
   ========================================================= */

import { MONTH_NAMES } from '../core/constants.js';
import { kilapeTotals, openPeople } from '../core/kilapes.js';
import { el, escapeHtml, qs } from '../core/dom.js';
import { accountBalance, monthBalanceSeries, monthExpense, monthForecast, monthIncome, netWorth, totalBalance } from '../core/finance-selectors.js';
import { goalInfo, goalWarnings, maturityDays, potValue, totalSavings } from '../core/savings.js';
import { amountsHidden, currentMonthKey, daysInMonth, formatKz, formatKzCompact, formatNum, localISO, shiftMonth } from '../core/format.js';
import { iconAlert, iconCheck, iconChevronRight, iconOver, iconPlus, iconShield } from '../core/icons.js';
import { monthItems } from '../core/recurring.js';
import { backupReminderDue } from '../data-io.js';
import { STATE } from '../core/state.js';
import { avatarHtml, catDotHtml, countUp } from '../ui/widgets.js';
import { divergingColumnsHtml, monthLineSvg, wireTips } from '../ui/viz.js';
import { colorVar } from '../core/colors.js';
import { accountDotHtml } from './accounts.js';
import { goalsInOrder, ringHtml, tileHtml } from './savings.js';
import { budgetOverview } from '../core/budget.js';
import { paceBarHtml } from './budget.js';

const monthShort = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1].slice(0, 3).toLowerCase();

/** Último saldo mostrado no herói — o próximo render anima a partir daqui. */
let lastHeroBalance = null;

/* ----------------------- Herói: quanto tens + o mês em linha ----------------------- */
function heroEl(mKey) {
  const bal = totalBalance();
  const inc = monthIncome(mKey);
  const exp = monthExpense(mKey);
  const monthName = MONTH_NAMES[Number(mKey.slice(5, 7)) - 1].toLowerCase();
  const saved = totalSavings();
  const days = daysInMonth(mKey);
  const today = Number(localISO().slice(8, 10));
  const series = monthBalanceSeries(mKey);
  const { forecast } = monthForecast();
  const line = monthLineSvg(series, days, today < days ? forecast : null, { ink: '#0b0c10', ring: 'var(--accent)', label: `Saldo de ${monthName} até hoje, com a previsão até dia ${days}` });
  const quiet = inc === 0 && exp === 0;

  const hero = el(`
    <section class="hero hero--accent" aria-label="Resumo">
      <div class="hero__top"><span>Quanto tens</span>${saved > 0 ? `<span>Com o guardado ${formatKzCompact(netWorth())}</span>` : ''}</div>
      <div class="hero__value"><span class="cur">Kz</span><span data-hero-value>${bal < 0 ? '−' : ''}${formatNum(Math.abs(bal))}</span></div>
      ${quiet ? `<div class="hero__sub">Ainda sem movimentos em ${monthName}.</div>` : `
      <div class="hero__split">
        <div class="hero__pill"><div class="l">Entrou</div><div class="v">${formatNum(inc)}</div></div>
        <div class="hero__pill"><div class="l">Saiu</div><div class="v">${formatNum(exp)}</div></div>
      </div>`}
      ${quiet ? '' : `
      <div class="hero__chart">${line.svg}</div>
      <div class="hero__axis">
        <span>1 ${monthShort(mKey)}</span>
        ${today < days ? `<span class="hero__axis-today" style="left:${line.todayPct.toFixed(1)}%">Hoje</span><span>${days} ${monthShort(mKey)} ≈ ${formatKzCompact(forecast)}</span>` : '<span>Hoje</span>'}
      </div>`}
    </section>`);

  // O saldo "conta" até ao valor novo (na primeira abertura parte de 0; depois, do último valor mostrado).
  if (!amountsHidden()) {
    const from = lastHeroBalance === null ? 0 : lastHeroBalance;
    if (from !== bal) countUp(qs('[data-hero-value]', hero), from, bal, (v) => `${v < 0 ? '−' : ''}${formatNum(Math.abs(Math.round(v)))}`);
  }
  lastHeroBalance = bal;
  return hero;
}

function backupNotice() {
  return el(`
    <div class="card notice">
      <div class="notice__icon">${iconShield}</div>
      <div class="notice__body">
        <div class="notice__title">Guarda uma cópia de segurança</div>
        <p class="notice__text">Os teus dados só existem neste iPhone. Guarda uma cópia em Ficheiros (iCloud Drive) para nunca os perder.</p>
        <div class="row">
          <button type="button" class="btn btn-accent btn-sm" data-action="export-data">Guardar cópia</button>
          <button type="button" class="btn btn-sm" data-action="backup-snooze">Depois</button>
        </div>
      </div>
    </div>`);
}

/* ----------------------- Para tratar: cartões que deslizam ----------------------- */
const badge = (text, kind) => `<span class="badge${kind ? ' badge--' + kind : ''}">${text}</span>`;
const inDays = (d) => (d === 1 ? 'AMANHÃ' : `EM ${d} DIAS`);

/** Itens que pedem ação, do mais urgente para o menos. */
function todoItems(mKey) {
  const today = Number(localISO().slice(8, 10));
  const items = [];
  monthItems(mKey).filter((it) => !it.paid && !it.auto).forEach((it) => {
    const { rule, date, overdue } = it;
    const income = rule.type === 'income';
    const dayNum = Number(date.slice(8, 10));
    const dueIn = dayNum - today;
    items.push({
      rank: overdue ? 0 : 2 + dueIn,
      tile: catDotHtml(rule.category || 'Outros', rule.type, '', rule.description),
      badge: overdue ? badge('ATRASADA', 'bad') : dueIn === 0 ? badge('HOJE', 'warn') : badge(`DIA ${dayNum}`),
      title: escapeHtml(rule.description || rule.category),
      value: `${income ? '+' : ''}${formatKz(rule.amount)}`,
      button: `<button type="button" class="btn btn-accent btn-sm btn-block" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}">${income ? 'Recebi' : 'Paguei'}</button>`
    });
  });
  // Kilapes com prazo nos próximos 7 dias (ou já atrasados)
  openPeople().filter((x) => x.days !== null && x.days <= 7).forEach(({ person: p, balance, days }) => {
    const owesMe = balance > 0;
    items.push({
      rank: days < 0 ? 1 : 4,
      tile: avatarHtml(p.photo, p.name),
      badge: days < 0 ? badge('ATRASADO', 'bad') : days === 0 ? badge('HOJE', 'warn') : badge(inDays(days)),
      title: owesMe ? `${escapeHtml(p.name)} deve-te` : `Deves a ${escapeHtml(p.name)}`,
      value: formatKz(Math.abs(balance)),
      button: `<button type="button" class="btn btn-sm btn-block" data-action="open-kilape-person" data-id="${p.id}">Ver kilape</button>`
    });
  });
  // Aplicações a vencer (7 dias) ou vencidas há pouco
  STATE.savings.forEach((p) => {
    const days = maturityDays(p);
    if (days === null || days > 7 || days < -30) return;
    items.push({
      rank: days < 0 ? 1 : 3,
      tile: tileHtml(p),
      badge: days < 0 ? badge('VENCEU', 'warn') : days === 0 ? badge('HOJE', 'warn') : badge(inDays(days)),
      title: `${escapeHtml(p.name)} ${days < 0 ? 'venceu' : 'vence'}`,
      value: formatKz(potValue(p.id)),
      button: `<button type="button" class="btn btn-sm btn-block" data-action="open-pot" data-id="${p.id}">Renovar ou retirar</button>`
    });
  });
  // Metas: prazo passado há menos de um mês, ou dinheiro num sítio que não serve o prazo
  STATE.goals.forEach((goal) => {
    const g = goalInfo(goal);
    if (goal.deadline && g.status === 'late' && g.daysLeft >= -30) {
      items.push({ rank: 5, tile: tileHtml(goal), badge: badge('PRAZO PASSOU', 'bad'), title: escapeHtml(goal.name), value: `faltam ${formatKz(g.remaining)}`, button: `<button type="button" class="btn btn-sm btn-block" data-action="open-goal" data-id="${goal.id}">Ver meta</button>` });
    }
    const w = goalWarnings(goal);
    if (w.length) {
      items.push({ rank: 6, tile: tileHtml(goal), badge: badge('REVER', 'warn'), title: escapeHtml(goal.name), value: '', sub: w.length === 1 ? 'Onde está o dinheiro não serve o prazo' : `${w.length} avisos sobre onde está o dinheiro`, button: `<button type="button" class="btn btn-sm btn-block" data-action="open-goal" data-id="${goal.id}">Ver meta</button>` });
    }
  });
  return items.sort((a, b) => a.rank - b.rank);
}

function todoCardHtml(t) {
  return `
    <article class="todo-card">
      <div class="todo-card__top">${t.tile}${t.badge}</div>
      <div class="todo-card__body">
        <div class="todo-card__title">${t.title}</div>
        ${t.value ? `<div class="todo-card__value">${t.value}</div>` : ''}
        ${t.sub ? `<div class="todo-card__sub">${t.sub}</div>` : ''}
      </div>
      ${t.button}
    </article>`;
}

/* ----------------------- Orçamento: estás dentro do plano? ----------------------- */
function budgetCard(mKey) {
  const o = budgetOverview(mKey);
  const rows = o.rows.filter((r) => r.limit > 0);
  if (!rows.length) return null;
  const rank = { over: 0, ahead: 1, ok: 2, none: 3 };
  const top = rows.sort((a, b) => rank[a.status] - rank[b.status] || (b.pct || 0) - (a.pct || 0)).slice(0, 4);
  const day = Number(localISO().slice(8, 10));
  const fig = (r) => (r.status === 'over'
    ? `<span class="meter__fig meter__fig--bad">${iconOver}passou ${formatKz(-r.left)}</span>`
    : r.status === 'ahead'
      ? `<span class="meter__fig meter__fig--warn">${iconAlert}acima do ritmo</span>`
      : `<span class="meter__fig">${formatKz(r.left)} livres</span>`);
  const row = (name, r) => `
    <div class="meter">
      <div class="meter__top"><span class="meter__name">${name}</span>${fig(r)}</div>
      ${paceBarHtml(r.spent, r.limit, o.progress, r.status)}
    </div>`;
  const total = o.total > 0 ? { left: o.left, spent: o.spentAll, limit: o.total, status: o.status } : null;
  return el(`
    <section class="card" data-action="nav" data-tab="orcamento" role="button" aria-label="Abrir orçamento">
      <div class="card-head">
        <h2>Estás dentro do plano?</h2>
        ${o.progress > 0 && o.progress < 1 ? `<span class="legend-today"><i></i>hoje (dia ${day})</span>` : ''}
      </div>
      <div class="meters">
        ${total && rows.length > 1 ? row('<b>No total</b>', total) : ''}
        ${top.map((r) => row(escapeHtml(r.name), r)).join('')}
      </div>
      <div class="card-foot">Ver orçamento ${iconChevronRight}</div>
    </section>`);
}

/* ----------------------- Metas ----------------------- */
function goalsSection() {
  const goals = goalsInOrder().slice(0, 4);
  if (!goals.length) return null;
  const frag = document.createDocumentFragment();
  frag.appendChild(el(`<div class="section-head"><h2>Metas</h2><a href="#" data-action="nav-more" data-tab="futuro">Futuro</a></div>`));
  frag.appendChild(el(`
    <div class="goal-grid">
      ${goals.map((goal) => {
        const g = goalInfo(goal);
        const color = g.status === 'done' ? 'var(--pos)' : colorVar(goal.color);
        return `
        <button type="button" class="goal-mini" data-action="open-goal" data-id="${goal.id}">
          ${ringHtml(g.pct, color, `<b>${Math.floor(g.pct)}%</b>`)}
          <span class="goal-mini__body">
            <span class="goal-mini__name">${escapeHtml(goal.name)}</span>
            <span class="goal-mini__sub">${g.status === 'done' ? 'Conseguiste' : formatKzCompact(g.value)}</span>
          </span>
        </button>`;
      }).join('')}
    </div>`));
  return frag;
}

/* ----------------------- Quanto sobrou por mês? ----------------------- */
function leftoverCard(mKey) {
  const months = [5, 4, 3, 2, 1, 0].map((i) => shiftMonth(mKey, -i));
  const rows = months.map((k) => {
    const inc = monthIncome(k), exp = monthExpense(k), v = inc - exp;
    const name = MONTH_NAMES[Number(k.slice(5, 7)) - 1];
    return {
      label: monthShort(k), value: v, current: k === mKey,
      tip: `${name}${k === mKey ? ' (até hoje)' : ''}: ${v >= 0 ? 'sobrou' : 'faltou'} ${formatKz(Math.abs(v))}`,
      any: inc || exp
    };
  });
  if (!rows.some((r) => r.any)) return null;
  const card = el(`
    <section class="card">
      <div class="card-head"><h2>Quanto sobrou por mês?</h2><a href="#" data-action="nav" data-tab="bi">Análises</a></div>
      ${divergingColumnsHtml(rows, (v) => formatKzCompact(v, true).replace('Kz ', ''))}
      <p class="card-note">Acima da linha sobrou; abaixo, gastaste mais do que entrou. Toca num mês para ver o valor.</p>
    </section>`);
  wireTips(qs('[data-viz]', card));
  return card;
}

/* ----------------------- Contas e kilapes ----------------------- */
function accountsSection() {
  const frag = document.createDocumentFragment();
  frag.appendChild(el(`<div class="section-head"><h2>Contas</h2><a href="#" data-action="open-accounts-sheet">Gerir</a></div>`));
  const strip = el(`<div class="acc-strip"></div>`);
  STATE.accounts.forEach((a) => {
    const bal = accountBalance(a.id);
    strip.appendChild(el(`
      <button type="button" class="acc-card" data-action="open-accounts-sheet">
        <div class="acc-card__top">${accountDotHtml(a, 'sm')}<span>${escapeHtml(a.name)}</span></div>
        <div class="acc-card__bal ${bal < 0 ? 'neg' : ''}">${formatKz(bal)}</div>
      </button>`));
  });
  strip.appendChild(el(`<button type="button" class="acc-card acc-card--add" data-action="open-account-sheet">${iconPlus}Nova conta</button>`));
  frag.appendChild(strip);
  return frag;
}

function kilapesCard() {
  if (!openPeople().length) return null;
  const { toMe, byMe } = kilapeTotals();
  return el(`
    <section class="card" data-action="nav" data-tab="kilapes" role="button" aria-label="Abrir kilapes">
      <div class="card-head"><h2>Kilapes</h2><span class="card-head__link">Ver</span></div>
      <div class="grid-2">
        <div><div class="t-foot">Devem-te</div><div class="kv-num">${formatKz(toMe)}</div></div>
        <div><div class="t-foot">Deves</div><div class="kv-num">${formatKz(byMe)}</div></div>
      </div>
    </section>`);
}

/** Primeiros passos: guia discreto até o essencial estar configurado (some quando tudo está feito). */
function firstStepsCard() {
  const steps = [
    { done: STATE.transactions.length > 0, title: 'Regista o primeiro movimento', sub: 'Um gasto de hoje, por exemplo.', attrs: 'data-action="open-tx-sheet"' },
    { done: STATE.recurring.length > 0, title: 'Junta o que se repete', sub: 'Salário, renda, internet… marcas só quando acontece.', attrs: 'data-action="nav-more" data-tab="contas"' },
    { done: STATE.budgetPlans.length > 0, title: 'Planeia o mês', sub: 'Quanto queres gastar em cada categoria.', attrs: 'data-action="nav" data-tab="orcamento"' }
  ];
  if (steps.every((s) => s.done) || STATE.transactions.length >= 15) return null;
  const n = steps.filter((s) => s.done).length;
  return el(`
    <section class="card">
      <div class="card-head"><h2>Primeiros passos</h2><span class="t-foot">${n} de 3</span></div>
      <div class="progress steps-progress"><div class="progress__fill" style="width:${Math.max(4, Math.round((n / 3) * 100))}%"></div></div>
      ${steps.map((s, i) => `
        <div class="todo-row step-row${s.done ? ' is-done' : ''}" ${s.done ? '' : s.attrs}>
          <span class="step-num">${s.done ? iconCheck : i + 1}</span>
          <div class="todo-row__body"><div class="todo-row__title">${s.title}</div><div class="todo-row__sub">${s.sub}</div></div>
          ${s.done ? '' : iconChevronRight}
        </div>`).join('')}
    </section>`);
}

export function renderDashboard(main) {
  const mKey = currentMonthKey();
  const wrap = el(`<div class="stack stack--home"></div>`);
  main.appendChild(wrap);

  wrap.appendChild(heroEl(mKey));
  if (backupReminderDue()) wrap.appendChild(backupNotice());
  const steps = firstStepsCard();
  if (steps) wrap.appendChild(steps);

  // Para tratar
  const todos = todoItems(mKey);
  if (todos.length) {
    wrap.appendChild(el(`<div class="section-head"><h2>Para tratar <span class="section-head__n">${todos.length}</span></h2><a href="#" data-action="nav-more" data-tab="contas">Recorrentes</a></div>`));
    wrap.appendChild(el(`<div class="hscroll todo-strip">${todos.slice(0, 8).map(todoCardHtml).join('')}</div>`));
  }

  const budget = budgetCard(mKey);
  if (budget) wrap.appendChild(budget);

  // Tudo em dia (estado vazio positivo)
  const budgetRisk = budgetOverview(mKey).rows.some((r) => r.status === 'over' || r.status === 'ahead');
  if (!todos.length && !budgetRisk && STATE.transactions.length) {
    wrap.appendChild(el(`<div class="card allgood"><span class="allgood__icon">${iconCheck}</span><p><b class="t-strong">Tudo em dia.</b> Sem contas por pagar nem orçamentos em risco.</p></div>`));
  }

  const goals = goalsSection();
  if (goals) wrap.appendChild(goals);

  const left = leftoverCard(mKey);
  if (left) wrap.appendChild(left);

  wrap.appendChild(accountsSection());
  const kp = kilapesCard();
  if (kp) wrap.appendChild(kp);
}
