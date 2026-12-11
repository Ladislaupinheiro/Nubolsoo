/* =========================================================
   views/dashboard.js — Início: saldo (herói), contas, o que precisa de atenção, orçamento, fluxo, kilapes e metas.
   Ordem pensada por prioridade: "como estou?" → "o que tenho de fazer?" → "para onde vai o dinheiro?".
   ========================================================= */

import { MONTH_NAMES } from '../core/constants.js';
import { dueText, kilapeTotals, openPeople } from '../core/kilapes.js';
import { el, escapeHtml, qs } from '../core/dom.js';
import { accountBalance, monthExpense, monthIncome, netWorth, totalBalance } from '../core/finance-selectors.js';
import { goalInfo, inDaysText, isGoal, maturityDays, potValue, totalSavings } from '../core/savings.js';
import { amountsHidden, currentMonthKey, formatKz, formatNum, shiftMonth } from '../core/format.js';
import { iconCheck, iconChevronRight, iconPie, iconPlus, iconShield } from '../core/icons.js';
import { monthItems } from '../core/recurring.js';
import { backupReminderDue } from '../data-io.js';
import { STATE } from '../core/state.js';
import { avatarHtml, catDotHtml, countUp } from '../ui/widgets.js';
import { accountDotHtml } from './accounts.js';
import { goalsInOrder, potRowHtml, tileHtml } from './savings.js';
import { budgetOverview } from '../core/budget.js';
import { paceBarHtml } from './budget.js';

/** Último saldo mostrado no herói — o próximo render anima a partir daqui. */
let lastHeroBalance = null;

function heroEl(mKey) {
  const bal = totalBalance();
  const inc = monthIncome(mKey);
  const exp = monthExpense(mKey);
  const left = inc - exp;
  const rate = inc > 0 ? Math.round((left / inc) * 100) : null;
  const monthName = MONTH_NAMES[Number(mKey.split('-')[1]) - 1].toLowerCase();
  const saved = totalSavings();
  const hero = el(`
    <section class="hero" aria-label="Resumo">
      <div class="hero__label">Saldo total</div>
      <div class="hero__value ${bal < 0 ? 'neg' : ''}"><span class="cur">Kz</span><span data-hero-value>${bal < 0 ? '-' : ''}${formatNum(Math.abs(bal))}</span></div>
      ${saved > 0 ? `<div class="hero__sub">Com a poupança: ${formatKz(netWorth())}</div>` : ''}
      ${inc === 0 && exp === 0 ? `<div class="hero__foot"><span>Ainda sem movimentos em ${monthName}.</span></div>` : `
      <div class="hero__split">
        <div class="hero__pill"><div class="l"><i class="bg-pos"></i>Receitas</div><div class="v pos">+${formatKz(inc)}</div></div>
        <div class="hero__pill"><div class="l"><i class="bg-muted"></i>Despesas</div><div class="v">${formatKz(exp)}</div></div>
      </div>
      <div class="hero__foot">
        <span>Sobrou em ${monthName}</span>
        <b class="${left >= 0 ? 't-pos' : 't-neg'}">${left >= 0 ? '+' : ''}${formatKz(left)}${rate !== null ? ` · ${rate}%` : ''}</b>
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
        <button type="button" class="pay-btn ${overdue ? 'overdue' : income ? 'income' : ''}" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}">${income ? 'Recebi' : 'Paguei'}</button>
      </div>`
    });
  });
  // Kilapes com prazo nos próximos 7 dias (ou já atrasados)
  openPeople().filter((x) => x.days !== null && x.days <= 7).forEach(({ person: p, balance, days }) => {
    const owesMe = balance > 0;
    items.push({
      rank: days < 0 ? 1 : 4,
      html: `
      <div class="todo-row" data-action="open-kilape-person" data-id="${p.id}" role="button">
        ${avatarHtml(p.photo, p.name)}
        <div class="todo-row__body">
          <div class="todo-row__title">${owesMe ? `${escapeHtml(p.name)} deve-te ${formatKz(balance)}` : `Deves ${formatKz(-balance)} a ${escapeHtml(p.name)}`}</div>
          <div class="todo-row__sub ${days < 0 ? 'overdue' : ''}">Kilape · ${dueText(days, p.dueDate)}</div>
        </div>
        ${iconChevronRight}
      </div>`
    });
  });
  // Aplicações a vencer (7 dias) ou vencidas há pouco, e metas cujo prazo passou há menos de um mês
  STATE.savings.forEach((p) => {
    const days = maturityDays(p);
    if (days !== null && days <= 7 && days >= -30) {
      items.push({
        rank: days < 0 ? 1 : 3,
        html: potTodoHtml(p, escapeHtml(p.name), `${days < 0 ? `Venceu há ${-days} ${days === -1 ? 'dia' : 'dias'} · renova ou retira` : `Vence ${inDaysText(days)}`} · ${formatKz(potValue(p.id))}`, days < 0)
      });
    }
    if (isGoal(p) && p.deadline) {
      const g = goalInfo(p);
      if (g.status === 'late' && g.daysLeft >= -30) items.push({ rank: 5, html: potTodoHtml(p, `Meta: ${escapeHtml(p.name)}`, `O prazo passou · faltam ${formatKz(g.remaining)}`, true) });
    }
  });
  return items.sort((a, b) => a.rank - b.rank);
}

function potTodoHtml(p, title, sub, overdue) {
  return `
      <div class="todo-row" data-action="open-pot" data-id="${p.id}" role="button">
        ${tileHtml(p)}
        <div class="todo-row__body">
          <div class="todo-row__title">${title}</div>
          <div class="todo-row__sub${overdue ? ' overdue' : ''}">${sub}</div>
        </div>
        ${iconChevronRight}
      </div>`;
}

/** Categorias (e o plano todo) que passaram o limite ou estão a gastar acima do ritmo do mês. */
function budgetWarnings(mKey) {
  const o = budgetOverview(mKey);
  const warn = o.rows.filter((r) => r.status === 'over' || r.status === 'ahead')
    .sort((a, b) => (b.status === 'over') - (a.status === 'over') || b.pct - a.pct)
    .slice(0, 3)
    .map((r) => ({ name: r.name, spent: r.spent, limit: r.limit, status: r.status }));
  if (o.status === 'over' || o.status === 'ahead') warn.unshift({ name: 'Plano do mês', spent: o.spentAll, limit: o.total, status: o.status, total: true });
  return { warn, progress: o.progress };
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

  // Orçamento: só o que merece atenção (limite passado ou a gastar acima do ritmo)
  const { warn, progress } = budgetWarnings(mKey);
  if (warn.length) {
    const card = el(`<div class="card"><p class="section-title">Orçamento em risco <a href="#" data-action="nav" data-tab="orcamento">Ver tudo</a></p></div>`);
    warn.forEach((c) => {
      const over = c.status === 'over';
      const cat = STATE.categories.find((x) => x.type === 'expense' && x.name === c.name);
      card.appendChild(el(`
        <div class="alert-row" data-action="nav" data-tab="orcamento" role="button">
          ${c.total ? `<div class="cat-dot" style="background:var(--accent-soft);color:var(--accent)">${iconPie}</div>` : catDotHtml(c.name, 'expense')}
          <div class="alert-row__body">
            <div class="alert-row__title"><span>${escapeHtml(c.name)}</span><span class="${over ? 'over' : 't-warn'}">${over ? `excedeu ${formatKz(c.spent - c.limit)}` : `${Math.round((c.spent / c.limit) * 100)}% · acima do ritmo`}</span></div>
            ${paceBarHtml(c.spent, c.limit, progress, c.status, cat ? cat.color : null)}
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
  if (openPeople().length) {
    const { toMe, byMe } = kilapeTotals();
    wrap.appendChild(el(`
      <div class="card" data-action="nav-more" data-tab="kilapes" role="button">
        <p class="section-title">Kilapes <span class="link">Ver</span></p>
        <div class="grid-2">
          <div><div class="t-foot">Devem-te</div><div class="kv-num t-pos">${formatKz(toMe)}</div></div>
          <div><div class="t-foot">Deves</div><div class="kv-num${byMe ? ' t-neg' : ''}">${formatKz(byMe)}</div></div>
        </div>
      </div>`));
  }

  // Metas em progresso
  const goals = goalsInOrder();
  if (goals.length) {
    const card = el(`<div class="card"><p class="section-title">Metas <a href="#" data-action="nav-more" data-tab="poupanca">Ver poupança</a></p></div>`);
    goals.slice(0, 3).forEach((p) => card.appendChild(el(potRowHtml(p))));
    wrap.appendChild(card);
  }
}
