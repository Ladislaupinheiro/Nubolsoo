/* =========================================================
   views/dashboard.js — Início: o essencial, cada coisa num só sítio do app.
   Quanto tens e se chega até ao fim do mês (herói: o único sítio desta previsão; "em N contas" abre as contas)
   → o que tens de tratar (recorrentes, kilapes, aplicações a vencer, metas, saldos negativos)
   → como vai o teu mês (a linha: entrou, saiu, sobrou, reserva, poupança, investimento e quanto podes gastar por dia).
   O detalhe fica nas abas; cada linha abre a sua.
   ========================================================= */

import { MONTH_NAMES } from '../core/constants.js';
import { duePeople } from '../core/people.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { monthBalanceSeries } from '../core/finance-selectors.js';
import { monthForecast, monthLine, monthTotals, totalBalanceOn } from '../core/analysis.js';
import { balanceOn } from '../core/ledger.js';
import { goalInfo, goalWarnings, maturityDays, potValue } from '../core/savings.js';
import { currentMonthKey, daysInMonth, formatKz, formatKzCompact, formatNum, localISO, shiftMonth } from '../core/format.js';
import { iconAlert, iconCheck, iconChevronRight, iconOver, iconShield } from '../core/icons.js';
import { monthItems } from '../core/recurring.js';
import { cashPlan, ruleName } from '../core/rec-insights.js';
import { backupReminderDue } from '../data-io.js';
import { STATE } from '../core/state.js';
import { catDotHtml, countUp } from '../ui/widgets.js';
import { heroMonthHtml, wireTips } from '../ui/viz.js';
import { openSheet } from '../ui/sheet.js';
import { accountDotHtml } from './accounts.js';
import { personAvatarHtml } from './people.js';
import { tileHtml } from './savings.js';
import { budgetOverview } from '../core/budget.js';

const monthShort = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1].slice(0, 3).toLowerCase();
const monthLow = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1].toLowerCase();
const short = (v) => formatKzCompact(v).replace('Kz ', '');
const head = (q, sub = '') => `<div class="card-head card-head--stack"><h2>${q}</h2>${sub ? `<p class="card-head__sub">${sub}</p>` : ''}</div>`;
const TONE = { bad: ' flow__answer--bad', warn: ' flow__answer--warn' };
const answer = (html, tone = '') => `<p class="flow__answer${TONE[tone] || ''}">${tone === 'bad' ? iconOver : tone === 'warn' ? iconAlert : ''}<span>${html}</span></p>`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Último saldo mostrado no herói — o próximo render anima a partir daqui. */
let lastHeroBalance = null;

/* ----------------------- Quanto tens? E chega até ao fim do mês? ----------------------- */

/**
 * O resto do mês dia a dia: as contas fixas por marcar (cashPlan) e o gasto do dia a dia ao ritmo de agora
 * (projVar, repartido pelos dias que faltam). Sem contas fixas, uma linha reta até à previsão.
 */
function monthAhead(mKey) {
  const days = daysInMonth(mKey);
  const today = Number(localISO().slice(8, 10));
  const f = monthForecast();
  const cp = cashPlan();
  const left = days - today;
  const share = (d) => (left > 0 ? (f.projVar * (d - today)) / left : 0);
  const future = [];
  for (let d = today + 1; d <= days; d++) {
    const base = cp ? cp.days[d - 1].value : f.balance + ((f.forecast + f.projVar - f.balance) * (d - today)) / Math.max(1, left);
    future.push({ day: d, value: Math.round(base - share(d)) });
  }
  const valueOn = (d) => (d <= today ? f.balance : future[d - today - 1].value);
  const open = cp ? monthItems(mKey).filter((it) => !it.paid && !it.auto) : [];
  const bills = open.filter((it) => it.rule.type !== 'income');
  const marks = cp ? cp.marks.filter((m) => m.day > today).map((m) => ({ day: m.day, value: valueOn(m.day) })) : [];
  const end = future.length ? future[future.length - 1].value : f.balance;
  const low = future.reduce((m, x) => (x.value < m.value ? x : m), { day: today, value: f.balance });
  return { days, today, future, marks, end, low, bills, billsSum: bills.reduce((s, it) => s + it.rule.amount, 0), cp, anchor: cp && cp.anchor };
}

function heroEl(mKey) {
  const bal = totalBalanceOn();
  const { in: inc, out: exp } = monthTotals(mKey);
  const nAcc = STATE.accounts.length;
  const ahead = monthAhead(mKey);
  const quiet = !STATE.transactions.length && !STATE.recurring.length;
  const dayLast = ahead.days;

  let chart = '', text = '', icon = iconCheck;
  if (!quiet) {
    const real = monthBalanceSeries(mKey);
    chart = `
      <div class="hero__chart hero__chart--tall">${heroMonthHtml(real, ahead.future, ahead.marks, {
        days: dayLast, ink: 'var(--accent-ink)', fill: 'var(--accent)',
        endLabel: ahead.future.length ? `≈ ${short(ahead.end)}` : '',
        aria: `Saldo de ${monthLow(mKey)}: ${formatKz(bal)} hoje${ahead.future.length ? `; previsto ${formatKz(ahead.end)} a ${dayLast}` : ''}`
      })}</div>
      <div class="hero__axis">
        <span>1 ${monthShort(mKey)}</span>
        ${ahead.today < dayLast ? `<span class="hero__axis-today" style="left:${((ahead.today / dayLast) * 100).toFixed(1)}%">hoje</span><span>${dayLast} ${monthShort(mKey)}</span>` : '<span>hoje</span>'}
      </div>`;
    const fixed = ahead.bills.length ? `Ainda saem ${formatKz(ahead.billsSum)} em ${plural(ahead.bills.length, 'recorrente por pagar', 'recorrentes por pagar')} (os pontos)` : '';
    const short1 = ahead.cp && ahead.cp.accounts.find((a) => a.short > 0);
    if (ahead.today >= dayLast) {
      text = `<b>Último dia do mês.</b> Amanhã começa ${monthLow(shiftMonth(mKey, 1))}.`;
    } else if (ahead.low.value < 0) {
      icon = iconAlert;
      text = `<b>Não chega.</b> Por volta de dia ${ahead.low.day} o saldo fica em <b>−${formatKz(-ahead.low.value)}</b>.${fixed ? ` ${fixed}.` : ''} Adia um gasto ou junta uma entrada antes disso.`;
    } else if (short1) {
      icon = iconAlert;
      const who = short1.culprit ? ` para ${escapeHtml(short1.culprit.rule.description || short1.culprit.rule.category)}` : '';
      text = `<b>No total chega, mas</b> ${escapeHtml(short1.name)} fica sem ${formatKz(short1.short)}${who} (dia ${short1.minDay}). Passa dinheiro de outra conta antes.`;
    } else {
      text = `<b>Chega até ao fim do mês.</b> ${fixed ? `${fixed}; ficas` : 'Ao ritmo de agora, ficas'} com cerca de <b>${short(ahead.end)}</b> a ${dayLast}.`;
      if (ahead.anchor && ahead.low.day < ahead.anchor.day && ahead.low.value < ahead.end * 0.85) text += ` O mais baixo é dia ${ahead.low.day} (${short(ahead.low.value)}), antes de entrar ${escapeHtml(ahead.anchor.name)}.`;
    }
  } else {
    text = 'Ainda não sabemos se chega até ao fim do mês. Regista o que gastas e junta as recorrentes (salário, renda), e esta linha passa a dizer-te.';
    icon = '';
  }

  const hero = el(`
    <section class="hero hero--accent" aria-label="Quanto tens">
      <div class="hero__top"><span>Quanto tens</span><button type="button" class="hero__accs" data-action="open-accounts-sheet">em ${plural(nAcc, 'conta', 'contas')}${iconChevronRight}</button></div>
      <div class="hero__value"><span class="cur">Kz</span><span data-hero-value>${bal < 0 ? '−' : ''}${formatNum(Math.abs(bal))}</span></div>
      ${inc || exp ? `<p class="hero__sub">Este mês entrou <b>${formatNum(inc)}</b> e saiu <b>${formatNum(exp)}</b></p>` : ''}
      ${chart}
      <p class="hero__answer">${icon}<span>${text}</span></p>
    </section>`);

  // O saldo "conta" até ao valor novo (na primeira abertura parte de 0; depois, do último valor mostrado).
  const from = lastHeroBalance === null ? 0 : lastHeroBalance;
  if (from !== bal) countUp(qs('[data-hero-value]', hero), from, bal, (v) => `${v < 0 ? '−' : ''}${formatNum(Math.abs(Math.round(v)))}`);
  lastHeroBalance = bal;
  return hero;
}

/** Cópia de segurança: uma linha, não um cartão. */
function backupNotice() {
  return el(`
    <div class="card in-backup">
      <span class="in-backup__ic">${iconShield}</span>
      <p><b>Guarda uma cópia.</b> Os dados só estão neste iPhone.</p>
      <button type="button" class="btn btn-accent btn-sm" data-action="export-data">Guardar</button>
      <button type="button" class="in-backup__later" data-action="backup-snooze" aria-label="Lembrar depois">Depois</button>
    </div>`);
}

/* ----------------------- O que tens de tratar? ----------------------- */

const WHEN_TONE = { bad: ' in-todo__when--bad', warn: ' in-todo__when--warn' };

/** Tudo o que pede ação, do mais urgente para o menos. days: < 0 atrasado, 0 hoje, null sem data. */
function todoItems(mKey) {
  const today = Number(localISO().slice(8, 10));
  const items = [];
  monthItems(mKey).filter((it) => !it.paid && !it.auto).forEach((it) => {
    const { rule, date, overdue } = it;
    const income = rule.type === 'income';
    const dayNum = Number(date.slice(8, 10));
    const days = overdue ? Math.min(-1, dayNum - today) : dayNum - today;
    items.push({
      rank: overdue ? 0 : 2 + days, days, kind: 'bill',
      tile: catDotHtml(rule.category || 'Outros', rule.type, '', rule.description),
      title: escapeHtml(rule.description || rule.category),
      when: overdue ? `atrasada · era dia ${dayNum}` : days === 0 ? 'hoje' : days === 1 ? 'amanhã' : `dia ${dayNum}${income ? ' · entrada' : ''}`,
      tone: overdue ? 'bad' : days <= 1 ? 'warn' : '',
      value: `${income ? '+' : ''}${formatNum(rule.amount)}`,
      button: `<button type="button" class="btn btn-accent btn-sm" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}" data-close-sheet>${income ? 'Recebi' : 'Paguei'}</button>`
    });
  });
  // Kilapes com prazo (ou prestação) nos próximos 7 dias, ou já atrasados
  duePeople(7).forEach(({ person: p, balance, due }) => {
    const owesMe = balance > 0;
    const days = due.days;
    items.push({
      rank: days < 0 ? 1 : 2 + days, days, kind: 'person',
      tile: personAvatarHtml(p),
      title: due.plan ? (owesMe ? `Prestação de ${escapeHtml(p.name)}` : `Tua prestação a ${escapeHtml(p.name)}`) : owesMe ? `${escapeHtml(p.name)} deve-te` : `Deves a ${escapeHtml(p.name)}`,
      when: days < 0 ? `atrasado há ${plural(-days, 'dia', 'dias')}` : days === 0 ? (owesMe ? 'prometeu pagar hoje' : 'combinaste pagar hoje') : days === 1 ? 'amanhã' : `daqui a ${days} dias`,
      tone: days < 0 ? 'bad' : days <= 1 ? 'warn' : '',
      value: formatNum(due.plan ? due.plan.nextAmount : Math.abs(balance)),
      button: `<button type="button" class="btn btn-accent btn-sm" data-action="pp-settle" data-id="${p.id}" data-close-sheet>${owesMe ? 'Recebi' : 'Paguei'}</button>`
    });
  });
  // Dinheiro vivo e carteiras não ficam abaixo de zero: falta registar algo. Conferir resolve.
  STATE.accounts.forEach((a) => {
    const bal = balanceOn(a.id);
    if (bal >= 0 || (a.type !== 'cash' && a.type !== 'wallet')) return;
    items.push({
      rank: 1, days: null, kind: 'account',
      tile: accountDotHtml(a),
      title: escapeHtml(a.name),
      when: 'saldo negativo: falta registar algo?',
      tone: 'warn',
      value: `−${formatNum(-bal)}`,
      button: `<button type="button" class="btn btn-sm rc-soft" data-action="tx-check" data-id="${a.id}" data-close-sheet>Conferir</button>`
    });
  });
  // Uma conta que fica sem dinheiro antes do fim do mês (pelas recorrentes por marcar): passar de outra que chega.
  const cp = cashPlan();
  if (cp) cp.accounts.filter((x) => x.short).forEach((x) => {
    const acc = STATE.accounts.find((a) => a.id === x.id);
    if (!acc) return;
    const from = cp.accounts.filter((o) => o !== x && o.min >= x.short).sort((a, b) => b.min - a.min)[0]
      || STATE.accounts.find((a) => a.id !== x.id && !cp.accounts.some((o) => o.id === a.id) && balanceOn(a.id) >= x.short);
    const amount = Math.ceil(x.short / 100) * 100;
    items.push({
      rank: 1, days: x.minDay - today, kind: 'short',
      tile: accountDotHtml(acc),
      title: escapeHtml(acc.name),
      when: `vão faltar ${formatNum(x.short)} a dia ${x.minDay}${x.culprit ? ` · ${escapeHtml(ruleName(x.culprit.rule))}` : ''}`,
      tone: 'bad',
      value: '',
      button: from
        ? `<button type="button" class="btn btn-accent btn-sm" data-action="rec-transfer" data-from="${from.id}" data-to="${x.id}" data-amount="${amount}" data-close-sheet>Passar</button>`
        : `<button type="button" class="btn btn-sm rc-soft" data-action="nav-more" data-tab="contas" data-close-sheet>Ver</button>`
    });
  });
  // Aplicações a vencer (7 dias) ou vencidas há pouco
  STATE.savings.forEach((p) => {
    const days = maturityDays(p);
    if (days === null || days > 7 || days < -30 || potValue(p.id) <= 0) return;
    items.push({
      rank: days < 0 ? 1 : 3 + days, days, kind: 'pot',
      tile: tileHtml(p),
      title: escapeHtml(p.name),
      when: days < 0 ? 'venceu: decide o que fazer' : days === 0 ? 'vence hoje' : days === 1 ? 'vence amanhã' : `vence daqui a ${days} dias`,
      tone: 'warn',
      value: formatNum(potValue(p.id)),
      button: `<button type="button" class="btn btn-sm rc-soft" data-action="open-pot" data-id="${p.id}" data-close-sheet>Decidir</button>`
    });
  });
  // Metas: prazo passado há menos de um mês, ou dinheiro num sítio que não serve o prazo
  STATE.goals.forEach((goal) => {
    const g = goalInfo(goal);
    const late = goal.deadline && g.status === 'late' && g.daysLeft >= -30;
    const w = goalWarnings(goal);
    if (!late && !w.length) return;
    items.push({
      rank: 40, days: null, kind: 'goal',
      tile: tileHtml(goal),
      title: escapeHtml(goal.name),
      when: late ? `o prazo passou · faltam ${formatNum(g.remaining)}` : w.length === 1 ? 'onde está o dinheiro não serve o prazo' : `${w.length} avisos sobre onde está o dinheiro`,
      tone: late ? 'bad' : 'warn',
      value: '',
      button: `<button type="button" class="btn btn-sm rc-soft" data-action="open-goal" data-id="${goal.id}" data-close-sheet>Ver</button>`
    });
  });
  return items.sort((a, b) => a.rank - b.rank);
}

const todoRowHtml = (t) => `
  <div class="in-todo">
    ${t.tile}
    <span class="in-todo__body"><b>${t.title}</b><small class="in-todo__when${WHEN_TONE[t.tone] || ''}">${t.when}</small></span>
    ${t.value ? `<b class="in-todo__value">${t.value}</b>` : ''}
    ${t.button}
  </div>`;

function todoCard(items) {
  if (!items.length) return null;
  const late = items.filter((t) => t.days !== null && t.days < 0);
  const lateBills = late.filter((t) => t.kind === 'bill');
  let text, tone = '';
  if (late.length) {
    tone = 'warn';
    const sum = lateBills.reduce((s, t) => s + Number(t.value.replace(/[^\d]/g, '')), 0);
    text = lateBills.length === late.length
      ? `<b>${plural(late.length, 'conta atrasada', 'contas atrasadas')}</b>${sum ? ` ${late.length === 1 ? 'de' : 'somam'} ${formatKz(sum)}` : ''}. Marca quando pagares: a previsão de cima fica certa.`
      : `<b>${plural(late.length, 'coisa atrasada', 'coisas atrasadas')}.</b> Marca quando acontecer: a previsão de cima fica certa.`;
  } else {
    const next = items.find((t) => t.days !== null);
    text = next ? `Nada atrasado. ${next.days === 0 ? 'Hoje' : next.days === 1 ? 'Amanhã' : `Daqui a ${next.days} dias`}: ${next.title}.` : 'Nada atrasado.';
  }
  return el(`
    <section class="card" aria-label="O que tens de tratar">
      <div class="in-head">${head('O que tens de tratar?', 'Do mais urgente para o menos')}<b class="in-head__n">${items.length}</b></div>
      <div class="in-todos">${items.slice(0, 4).map(todoRowHtml).join('')}</div>
      ${items.length > 4 ? `<button type="button" class="btn btn-block rc-soft" data-action="todo-all">Ver as ${items.length}</button>` : ''}
      ${answer(text, tone)}
    </section>`);
}

/** Tudo o que há para tratar, por grupos (abre por cima do Início). */
export function openTodoSheet() {
  const items = todoItems(currentMonthKey());
  const groups = [
    ['Atrasado', items.filter((t) => t.days !== null && t.days < 0)],
    ['Hoje e esta semana', items.filter((t) => t.days !== null && t.days >= 0 && t.days <= 7)],
    ['Mais tarde este mês', items.filter((t) => t.days !== null && t.days > 7)],
    ['Para rever', items.filter((t) => t.days === null)]
  ].filter(([, xs]) => xs.length);
  openSheet('O que tens de tratar', el(`
    <div class="stack">
      <p class="t-foot">Marca quando acontecer: o saldo previsto e o orçamento acertam-se sozinhos.</p>
      ${groups.map(([title, xs]) => `<div><p class="in-group">${title}</p><div class="in-todos">${xs.map(todoRowHtml).join('')}</div></div>`).join('')}
    </div>`));
}

/* ----------------------- Como vai o teu mês? ----------------------- */
/* A linha do mês (a mesma das Análises): entrou → saiu → sobrou → reserva, poupança e investimento, e o que
   o plano deixa gastar por dia. Cada linha abre o ecrã onde está o detalhe. */
const PILLAR_ROWS = [['reserve', 'Reserva'], ['saving', 'Poupança'], ['invest', 'Investimento']];
function monthCard(mKey, withSteps) {
  const l = monthLine(mKey);
  const o = budgetOverview(mKey);
  const plan = o.hasPlan && o.total > 0;
  if (!l.count && !plan) return null;
  const row = (label, value, attrs, cls = '') => `
    <button type="button" class="in-line${cls}" ${attrs}><span>${label}</span><b>${value}</b>${iconChevronRight}</button>`;
  const signed = (v) => `${v >= 0 ? '+' : '−'}${formatNum(Math.abs(v))}`;
  const saved = PILLAR_ROWS.filter(([k]) => l.saved[k] !== 0);
  // Um mês normal: a média do que sobrou nos 5 meses anteriores com movimentos.
  const past = [5, 4, 3, 2, 1].map((i) => monthTotals(shiftMonth(mKey, -i))).filter((x) => x.in || x.out).map((x) => x.left);
  const avg = past.length ? Math.round(past.reduce((t, v) => t + v, 0) / past.length / 1000) * 1000 : null;
  const so = l.left >= 0 ? `Até hoje sobraram <b>${formatKz(l.left)}</b>` : `Até hoje saiu mais <b>${formatKz(-l.left)}</b> do que entrou`;
  const text = `${so}${avg != null ? `; num mês normal ${avg >= 0 ? `sobram ${formatKz(avg)}` : `faltam ${formatKz(-avg)}`}` : ''}.`;
  return el(`
    <section class="card" aria-label="Como vai o teu mês">
      ${head('Como vai o teu mês?', `Até hoje, em ${monthLow(mKey)}`)}
      <div class="in-lines">
        ${row('Entrou', `<span class="t-pos">+${formatNum(l.in.total)}</span>`, 'data-action="nav" data-tab="transacoes"')}
        ${row('Saiu', `−${formatNum(l.out.total)}`, 'data-action="nav-more" data-tab="bi"')}
        ${row('Sobrou', signed(l.left), 'data-action="nav-more" data-tab="bi"', ' in-line--sum')}
        ${saved.map(([k, n]) => row(n, signed(l.saved[k]), 'data-action="nav" data-tab="futuro"')).join('')}
        ${plan ? row('Podes gastar', `${formatNum(o.left < 0 ? 0 : o.perDay)} <small>por dia</small>`, 'data-action="nav" data-tab="orcamento"', o.left < 0 || o.status === 'ahead' ? ' in-line--warn' : '')
          : !withSteps && l.count ? row('Quanto podes gastar?', '<small>faz o plano</small>', 'data-action="nav" data-tab="orcamento"') : ''}
      </div>
      ${l.count ? answer(text, l.left < 0 ? 'warn' : '') : ''}
    </section>`);
}

/** Por onde começar: guia discreto até o essencial estar configurado (some quando tudo está feito). */
function firstStepsCard() {
  const steps = [
    { done: STATE.transactions.length > 0, title: 'Regista o primeiro movimento', sub: 'Um gasto de hoje, por exemplo.', attrs: 'data-action="open-tx-sheet"' },
    { done: STATE.recurring.length > 0, title: 'Junta o que se repete', sub: 'Salário, renda, internet: diz-te se chega até ao fim do mês.', attrs: 'data-action="nav-more" data-tab="contas"' },
    { done: STATE.budgetPlans.length > 0, title: 'Planeia o mês', sub: 'Quanto podes gastar por dia, sem fazer contas.', attrs: 'data-action="nav" data-tab="orcamento"' }
  ];
  if (steps.every((s) => s.done) || STATE.transactions.length >= 15) return null;
  const n = steps.filter((s) => s.done).length;
  return el(`
    <section class="card">
      <div class="in-head">${head('Por onde começar?', '3 passos, menos de 5 minutos')}<b class="in-head__n">${n} de 3</b></div>
      <div class="progress steps-progress"><div class="progress__fill" style="width:${Math.max(4, Math.round((n / 3) * 100))}%"></div></div>
      ${steps.map((s, i) => `
        <div class="todo-row step-row${s.done ? ' is-done' : ''}" ${s.done ? '' : `${s.attrs} role="button"`}>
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
  [steps, todoCard(todoItems(mKey)), monthCard(mKey, !!steps)].filter(Boolean).forEach((c) => wrap.appendChild(c));
  qsa('[data-viz]', wrap).forEach(wireTips);
}
