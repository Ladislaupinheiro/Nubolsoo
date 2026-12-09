/* =========================================================
   views/dashboard.js — Início: saldo (herói), contas, o que precisa de atenção, orçamento, fluxo, kilapes e metas.
   Ordem pensada por prioridade: "como estou?" → "o que tenho de fazer?" → "para onde vai o dinheiro?".
   ========================================================= */

import { MONTH_NAMES } from '../core/constants.js';
import { totalOwedByMe, totalOwedToMe } from '../core/debt-selectors.js';
import { el, escapeHtml, qs } from '../core/dom.js';
import { accountBalance, categoryBreakdown, monthExpense, monthIncome, netWorth, totalBalance, totalInvestments } from '../core/finance-selectors.js';
import { amountsHidden, currentMonthKey, formatKz, formatNum, localISO, shiftMonth, todayISO } from '../core/format.js';
import { iconCheck, iconChevronRight, iconPlus, iconShield } from '../core/icons.js';
import { monthItems } from '../core/recurring.js';
import { backupReminderDue } from '../data-io.js';
import { STATE } from '../core/state.js';
import { catDotHtml, countUp } from '../ui/widgets.js';
import { accountDotHtml } from './accounts.js';
import { goalProgressRow } from './goals.js';

/** Último saldo mostrado no herói — o próximo render anima a partir daqui. */
let lastHeroBalance = null;

function heroEl(mKey) {
  const bal = totalBalance();
  const inc = monthIncome(mKey);
  const exp = monthExpense(mKey);
  const saved = inc - exp;
  const rate = inc > 0 ? Math.round((saved / inc) * 100) : null;
  const monthName = MONTH_NAMES[Number(mKey.split('-')[1]) - 1].toLowerCase();
  const inv = totalInvestments();
  const hero = el(`
    <section class="hero" aria-label="Resumo">
      <div class="hero__label">Saldo total</div>
      <div class="hero__value ${bal < 0 ? 'neg' : ''}"><span class="cur">Kz</span><span data-hero-value>${bal < 0 ? '-' : ''}${formatNum(Math.abs(bal))}</span></div>
      ${inv > 0 ? `<div class="hero__sub">Com investimentos: ${formatKz(netWorth())}</div>` : ''}
      ${inc === 0 && exp === 0 ? `<div class="hero__foot"><span>Ainda sem movimentos em ${monthName}.</span></div>` : `
      <div class="hero__split">
        <div class="hero__pill"><div class="l"><i class="bg-pos"></i>Receitas</div><div class="v pos">+${formatKz(inc)}</div></div>
        <div class="hero__pill"><div class="l"><i class="bg-muted"></i>Despesas</div><div class="v">${formatKz(exp)}</div></div>
      </div>
      <div class="hero__foot">
        <span>Sobrou em ${monthName}</span>
        <b class="${saved >= 0 ? 't-pos' : 't-neg'}">${saved >= 0 ? '+' : ''}${formatKz(saved)}${rate !== null ? ` · ${rate}%` : ''}</b>
      </div>`}
    </section>`);

  // O saldo "conta" até ao valor novo (na primeira abertura parte de 0; depois, do último valor mostrado).
  if (!amountsHidden()) {
    const from = lastHeroBalance === null ? 0 : lastHeroBalance;
    if (from !== bal) countUp(qs('[data-hero-value]', hero), from, bal, (v) => `${v < 0 ? '-' : ''}${formatNum(Math.abs(Math.round(v)))}`);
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

function accountsSection() {
  const frag = document.createDocumentFragment();
  frag.appendChild(el(`<div class="section-head"><span>Contas</span><a href="#" data-action="open-accounts-sheet">Gerir</a></div>`));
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

/** Itens que pedem ação: contas por pagar (atrasadas primeiro) e kilapes a vencer/vencidos. */
function todoItems(mKey) {
  const today = new Date().getDate();
  const items = [];
  monthItems(mKey).filter((it) => !it.paid && !it.auto).forEach((it) => {
    const { rule, date, overdue } = it;
    const income = rule.type === 'income';
    const dayNum = Number(date.slice(8, 10));
    const dueIn = dayNum - today;
    items.push({
      rank: overdue ? 0 : 2 + dueIn,
      html: `
      <div class="todo-row">
        ${catDotHtml(rule.category || 'Outros', rule.type, '', rule.description)}
        <div class="todo-row__body">
          <div class="todo-row__title">${escapeHtml(rule.description || rule.category)} · ${formatKz(rule.amount)}</div>
          <div class="todo-row__sub ${overdue ? 'overdue' : ''}">${overdue ? `Atrasada desde o dia ${dayNum}` : dueIn === 0 ? 'Vence hoje' : `${income ? 'Recebes' : 'Vence'} dia ${dayNum}`}</div>
        </div>
        <button type="button" class="pay-btn ${overdue ? 'overdue' : income ? 'income' : ''}" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}">${income ? 'Receber' : 'Pagar'}</button>
      </div>`
    });
  });
  const todayStr = todayISO();
  const inAWeek = localISO(new Date(Date.now() + 7 * 864e5));
  const fmtDate = (iso) => iso.split('-').reverse().slice(0, 2).join('/');
  STATE.debts.filter((d) => !d.settled && d.dueDate && d.dueDate <= inAWeek).forEach((d) => {
    const overdue = d.dueDate < todayStr;
    const mine = d.direction === 'devo';
    items.push({
      rank: overdue ? 1 : 4,
      html: `
      <div class="todo-row" data-action="nav" data-tab="dividas" role="button">
        <div class="cat-dot debt-dot ${mine ? '' : 'in'}">${escapeHtml((d.person || '?').charAt(0).toUpperCase())}</div>
        <div class="todo-row__body">
          <div class="todo-row__title">${mine ? `Deves ${formatKz(d.remainingAmount)} a ${escapeHtml(d.person)}` : `${escapeHtml(d.person)} deve-te ${formatKz(d.remainingAmount)}`}</div>
          <div class="todo-row__sub ${overdue ? 'overdue' : ''}">${overdue ? 'Venceu a' : 'Vence a'} ${fmtDate(d.dueDate)}</div>
        </div>
        ${iconChevronRight}
      </div>`
    });
  });
  return items.sort((a, b) => a.rank - b.rank);
}

function budgetWarnings(mKey) {
  const warn = categoryBreakdown(mKey)
    .filter((c) => c.budget > 0 && c.value / c.budget >= 0.8)
    .sort((a, b) => b.value / b.budget - a.value / a.budget)
    .slice(0, 3);
  const totalBudget = STATE.budgets.__total__ || 0;
  if (totalBudget > 0 && monthExpense(mKey) / totalBudget >= 0.8) warn.unshift({ cat: 'Orçamento do mês', value: monthExpense(mKey), budget: totalBudget });
  return warn;
}

/** Primeiros passos: guia discreto até o essencial estar configurado (some quando tudo está feito). */
function firstStepsCard() {
  const steps = [
    { done: STATE.transactions.length > 0, title: 'Regista o primeiro movimento', sub: 'Um gasto de hoje, por exemplo.', attrs: 'data-action="open-tx-sheet"' },
    { done: STATE.recurring.length > 0, title: 'Junta as contas fixas', sub: 'Renda, internet, salário… a app lembra-te.', attrs: 'data-action="nav-more" data-tab="contas"' },
    { done: Object.values(STATE.budgets).some((v) => v > 0), title: 'Define o orçamento do mês', sub: 'Quanto queres gastar, no máximo.', attrs: 'data-action="nav" data-tab="orcamento"' }
  ];
  if (steps.every((s) => s.done) || STATE.transactions.length >= 15) return null;
  const n = steps.filter((s) => s.done).length;
  return el(`
    <div class="card">
      <p class="section-title">Primeiros passos <span class="t-foot">${n} de 3</span></p>
      <div class="progress steps-progress"><div class="progress__fill" style="width:${Math.max(4, Math.round((n / 3) * 100))}%"></div></div>
      ${steps.map((s, i) => `
        <div class="todo-row step-row${s.done ? ' is-done' : ''}" ${s.done ? '' : s.attrs}>
          <span class="step-num">${s.done ? iconCheck : i + 1}</span>
          <div class="todo-row__body"><div class="todo-row__title">${s.title}</div><div class="todo-row__sub">${s.sub}</div></div>
          ${s.done ? '' : iconChevronRight}
        </div>`).join('')}
    </div>`);
}

export function renderDashboard(main) {
  const mKey = currentMonthKey();
  const wrap = el(`<div class="stack"></div>`);
  main.appendChild(wrap);

  wrap.appendChild(heroEl(mKey));
  if (backupReminderDue()) wrap.appendChild(backupNotice());
  wrap.appendChild(accountsSection());
  const steps = firstStepsCard();
  if (steps) wrap.appendChild(steps);

  // Para tratar
  const todos = todoItems(mKey);
  if (todos.length) {
    const card = el(`<div class="card"><p class="section-title">Para tratar <a href="#" data-action="nav-more" data-tab="contas">Ver contas</a></p></div>`);
    todos.slice(0, 4).forEach((t) => card.appendChild(el(t.html)));
    wrap.appendChild(card);
  }

  // Orçamento: só o que merece atenção (≥ 80 % do limite)
  const warn = budgetWarnings(mKey);
  if (warn.length) {
    const card = el(`<div class="card"><p class="section-title">Orçamento em risco <a href="#" data-action="nav" data-tab="orcamento">Ver tudo</a></p></div>`);
    warn.forEach((c) => {
      const pct = Math.min(100, Math.round((c.value / c.budget) * 100));
      const over = c.value > c.budget;
      card.appendChild(el(`
        <div class="alert-row">
          ${catDotHtml(c.cat, 'expense')}
          <div class="alert-row__body">
            <div class="alert-row__title"><span>${escapeHtml(c.cat)}</span><span class="${over ? 'over' : 't-foot'}">${over ? `excedeu ${formatKz(c.value - c.budget)}` : `${pct}%`}</span></div>
            <div class="progress"><div class="progress__fill" style="width:${pct}%;${over ? 'background:var(--neg)' : pct >= 90 ? 'background:var(--warn)' : ''}"></div></div>
          </div>
        </div>`));
    });
    wrap.appendChild(card);
  }

  // Tudo em dia (estado vazio positivo)
  if (!todos.length && !warn.length && STATE.transactions.length) {
    wrap.appendChild(el(`<div class="card allgood"><span class="allgood__icon">${iconCheck}</span><p><b class="t-strong">Tudo em dia.</b> Sem contas por pagar nem orçamentos em risco.</p></div>`));
  }

  // Fluxo dos últimos 6 meses
  const months = [5, 4, 3, 2, 1, 0].map((i) => shiftMonth(mKey, -i));
  const flowData = months.map((k) => ({ label: MONTH_NAMES[Number(k.split('-')[1]) - 1].slice(0, 3), income: monthIncome(k), expense: monthExpense(k) }));
  if (flowData.some((d) => d.income || d.expense)) {
    const flowCard = el(`<div class="card"><p class="section-title">Últimos 6 meses <a href="#" data-action="nav" data-tab="bi">Análises</a></p><div id="flowChartHolder"></div>
      <div class="legend"><span><i class="bg-pos"></i>Receitas</span><span><i class="bg-neg"></i>Despesas</span></div>
    </div>`);
    wrap.appendChild(flowCard);
    Charts.renderBarChart(qs('#flowChartHolder', flowCard), flowData);
  }

  // Kilapes em aberto
  if (STATE.debts.some((d) => !d.settled)) {
    wrap.appendChild(el(`
      <div class="card" data-action="nav" data-tab="dividas" role="button">
        <p class="section-title">Kilapes <span class="link">Ver</span></p>
        <div class="grid-2">
          <div><div class="t-foot">Eu devo</div><div class="kv-num t-neg">${formatKz(totalOwedByMe())}</div></div>
          <div><div class="t-foot">Devem-me</div><div class="kv-num t-pos">${formatKz(totalOwedToMe())}</div></div>
        </div>
      </div>`));
  }

  // Metas em progresso
  if (STATE.goals.length) {
    const goalsCard = el(`<div class="card"><p class="section-title">Metas <a href="#" data-action="nav-more" data-tab="metas">Ver todas</a></p><div class="stack" id="goalsPreview"></div></div>`);
    const holder = qs('#goalsPreview', goalsCard);
    STATE.goals.slice(0, 3).forEach((g) => holder.appendChild(goalProgressRow(g)));
    wrap.appendChild(goalsCard);
  }
}
