/* =========================================================
   views/dashboard.js — Início: saldo (herói), contas, o que precisa de atenção, orçamento, fluxo, kilapes e metas.
   Ordem pensada por prioridade: "como estou?" → "o que tenho de fazer?" → "para onde vai o dinheiro?".
   ========================================================= */

import { MONTH_NAMES } from '../core/constants.js';
import { totalOwedByMe, totalOwedToMe } from '../core/debt-selectors.js';
import { el, escapeHtml, qs } from '../core/dom.js';
import { accountBalance, categoryBreakdown, monthExpense, monthIncome, netWorth, totalBalance, totalInvestments } from '../core/finance-selectors.js';
import { currentMonthKey, formatKz, formatNum, localISO, shiftMonth, todayISO } from '../core/format.js';
import { iconCheck, iconChevronRight, iconPlus } from '../core/icons.js';
import { monthItems } from '../core/recurring.js';
import { backupReminderDue } from '../data-io.js';
import { STATE } from '../core/state.js';
import { catDotHtml } from '../ui/widgets.js';
import { accountDotHtml } from './accounts.js';
import { goalProgressRow } from './goals.js';

function heroHtml(mKey) {
  const bal = totalBalance();
  const inc = monthIncome(mKey);
  const exp = monthExpense(mKey);
  const saved = inc - exp;
  const rate = inc > 0 ? Math.round((saved / inc) * 100) : null;
  const monthName = MONTH_NAMES[Number(mKey.split('-')[1]) - 1].toLowerCase();
  const inv = totalInvestments();
  return `
    <section class="hero" aria-label="Resumo">
      <div class="hero__label">Saldo total</div>
      <div class="hero__value ${bal < 0 ? 'neg' : ''}"><span class="cur">Kz</span>${bal < 0 ? '-' : ''}${formatNum(Math.abs(bal))}</div>
      ${inv > 0 ? `<div class="hero__sub">Com investimentos: ${formatKz(netWorth())}</div>` : ''}
      <div class="hero__split">
        <div class="hero__pill"><div class="l"><i style="background:var(--emerald)"></i>Receitas</div><div class="v pos">+${formatKz(inc)}</div></div>
        <div class="hero__pill"><div class="l"><i style="background:var(--text-dim)"></i>Despesas</div><div class="v">${formatKz(exp)}</div></div>
      </div>
      <div class="hero__foot">
        <span>Sobrou em ${monthName}</span>
        <b class="${saved >= 0 ? 'pos' : 'neg'}">${saved >= 0 ? '+' : ''}${formatKz(saved)}${rate !== null ? ` · ${rate}%` : ''}</b>
      </div>
    </section>`;
}

function accountsStrip() {
  const strip = el(`<div class="acc-strip"></div>`);
  STATE.accounts.forEach((a) => {
    const bal = accountBalance(a.id);
    strip.appendChild(el(`
      <button type="button" class="acc-card" data-action="open-accounts-sheet">
        <div class="acc-card__top">${accountDotHtml(a)}<span>${escapeHtml(a.name)}</span></div>
        <div class="acc-card__bal ${bal < 0 ? 'neg' : ''}">${formatKz(bal)}</div>
      </button>`));
  });
  strip.appendChild(el(`<button type="button" class="acc-card acc-card--add" data-action="open-account-sheet">${iconPlus}Nova conta</button>`));
  return strip;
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
        ${catDotHtml(rule.category || 'Outros', rule.type)}
        <div class="todo-row__body">
          <div class="todo-row__title">${escapeHtml(rule.description || rule.category)} · ${formatKz(rule.amount)}</div>
          <div class="todo-row__sub ${overdue ? 'late' : ''}">${overdue ? `Atrasada desde o dia ${dayNum}` : dueIn === 0 ? 'Vence hoje' : `${income ? 'Recebes' : 'Vence'} dia ${dayNum}`}</div>
        </div>
        <button type="button" class="pay-btn ${overdue ? 'overdue' : ''}" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}">${income ? 'Receber' : 'Pagar'}</button>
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
      <div class="todo-row" data-action="nav" data-tab="dividas" style="cursor:pointer">
        <div class="cat-dot" style="background:${mine ? 'var(--rust-soft)' : 'var(--emerald-soft)'};color:${mine ? 'var(--rust)' : 'var(--emerald)'}">${escapeHtml((d.person || '?').charAt(0).toUpperCase())}</div>
        <div class="todo-row__body">
          <div class="todo-row__title">${mine ? `Deves ${formatKz(d.remainingAmount)} a ${escapeHtml(d.person)}` : `${escapeHtml(d.person)} deve-te ${formatKz(d.remainingAmount)}`}</div>
          <div class="todo-row__sub ${overdue ? 'late' : ''}">${overdue ? 'Venceu a' : 'Vence a'} ${fmtDate(d.dueDate)}</div>
        </div>
        ${iconChevronRight}
      </div>`
    });
  });
  return items.sort((a, b) => a.rank - b.rank);
}

export function renderDashboard(main) {
  const mKey = currentMonthKey();
  const wrap = el(`<div class="stack"></div>`);
  main.appendChild(wrap);

  wrap.appendChild(el(heroHtml(mKey)));

  if (backupReminderDue()) {
    wrap.appendChild(el(`
      <div class="card" style="border-color:var(--accent)">
        <div style="font-size:16px;font-weight:600">Guarda uma cópia de segurança</div>
        <p style="margin:4px 0 12px;font-size:14px;color:var(--text-muted);line-height:1.4">Os teus dados só existem neste telemóvel. Se o app for apagado ou o Safari limpar o armazenamento, perdem-se. Guarda em Ficheiros (iCloud Drive).</p>
        <div class="row" style="gap:8px"><button type="button" class="btn btn-accent" style="flex:1" data-action="export-data">Guardar cópia</button><button type="button" class="btn" data-action="backup-snooze">Depois</button></div>
      </div>`));
  }
  wrap.appendChild(accountsStrip());

  // Para tratar
  const todos = todoItems(mKey);
  if (todos.length) {
    const card = el(`<div class="card"><p class="section-title">Para tratar <a href="#" data-action="nav-more" data-tab="contas">Contas ›</a></p></div>`);
    todos.slice(0, 4).forEach((t) => card.appendChild(el(t.html)));
    wrap.appendChild(card);
  }

  // Orçamento: só o que merece atenção (≥ 80 % do limite)
  const warn = categoryBreakdown(mKey)
    .filter((c) => c.budget > 0 && c.value / c.budget >= 0.8)
    .sort((a, b) => b.value / b.budget - a.value / a.budget)
    .slice(0, 3);
  const totalBudget = STATE.budgets.__total__ || 0;
  if (totalBudget > 0 && monthExpense(mKey) / totalBudget >= 0.8) warn.unshift({ cat: 'Orçamento do mês', value: monthExpense(mKey), budget: totalBudget });
  if (warn.length) {
    const card = el(`<div class="card"><p class="section-title">Orçamento em risco <a href="#" data-action="nav" data-tab="orcamento">Ver tudo ›</a></p></div>`);
    warn.forEach((c) => {
      const pct = Math.min(100, Math.round((c.value / c.budget) * 100));
      const over = c.value > c.budget;
      card.appendChild(el(`
        <div class="alert-row">
          ${catDotHtml(c.cat, 'expense')}
          <div class="alert-row__body">
            <div class="alert-row__title"><span>${escapeHtml(c.cat)}</span><span style="color:${over ? 'var(--rust)' : ''}">${over ? `excedeu ${formatKz(c.value - c.budget)}` : `${pct}%`}</span></div>
            <div class="progress"><div class="progress__fill" style="width:${pct}%;background:${over ? 'var(--rust)' : 'var(--accent)'}"></div></div>
          </div>
        </div>`));
    });
    wrap.appendChild(card);
  }

  // Fluxo dos últimos 6 meses
  const months = [5, 4, 3, 2, 1, 0].map((i) => shiftMonth(mKey, -i));
  const flowData = months.map((k) => ({ label: MONTH_NAMES[Number(k.split('-')[1]) - 1].slice(0, 3), income: monthIncome(k), expense: monthExpense(k) }));
  const flowCard = el(`<div class="card"><p class="section-title">Últimos 6 meses <a href="#" data-action="nav" data-tab="bi">Análises ›</a></p><div id="flowChartHolder"></div>
    <div class="row" style="justify-content:center;gap:18px;margin-top:10px;font-size:13px;color:var(--text-muted)">
      <span><span style="display:inline-block;width:9px;height:9px;background:var(--emerald);border-radius:3px;margin-right:6px"></span>Receitas</span>
      <span><span style="display:inline-block;width:9px;height:9px;background:var(--rust);border-radius:3px;margin-right:6px"></span>Despesas</span>
    </div>
  </div>`);
  wrap.appendChild(flowCard);
  Charts.renderBarChart(qs('#flowChartHolder', flowCard), flowData);

  // Kilapes em aberto
  if (STATE.debts.some((d) => !d.settled)) {
    wrap.appendChild(el(`
      <div class="card" data-action="nav" data-tab="dividas" style="cursor:pointer">
        <p class="section-title">Kilapes <span>Ver ›</span></p>
        <div class="grid-2">
          <div class="stat"><div class="label">Eu devo</div><div class="value neg" style="font-size:18px">${formatKz(totalOwedByMe())}</div></div>
          <div class="stat"><div class="label">Me devem</div><div class="value pos" style="font-size:18px">${formatKz(totalOwedToMe())}</div></div>
        </div>
      </div>`));
  }

  // Metas em progresso
  if (STATE.goals.length) {
    const goalsCard = el(`<div class="card"><p class="section-title">Metas <a href="#" data-action="nav-more" data-tab="metas">Ver todas ›</a></p><div class="stack" id="goalsPreview" style="gap:16px"></div></div>`);
    const holder = qs('#goalsPreview', goalsCard);
    STATE.goals.slice(0, 3).forEach((g) => holder.appendChild(goalProgressRow(g)));
    wrap.appendChild(goalsCard);
  }

  // Tudo em dia (estado vazio positivo)
  if (!todos.length && !warn.length) {
    wrap.appendChild(el(`<div class="card" style="display:flex;align-items:center;gap:12px"><span class="paid-tag" style="min-height:32px">${iconCheck}</span><span style="font-size:15px;color:var(--text-muted)">Tudo em dia: sem contas por pagar nem orçamentos em risco.</span></div>`));
  }
}
