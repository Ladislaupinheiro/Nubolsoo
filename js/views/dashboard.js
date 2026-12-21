/* =========================================================
   views/dashboard.js — Início: o essencial, com a resposta primeiro (revelação progressiva).
   Os blocos e a ordem são da pessoa (Ajustes › O teu Início, core/look.js → homeOrder()):
     saldo   — Tens agora: o saldo, a linha do mês com a previsão a tracejado e a resposta (abre "Ver o mês")
     tratar  — Para tratar: atrasos e o que vence (até 3; "Ver as N" abre o resto por grupos)
     mes     — Entrou e saiu: dois azulejos nas cores dos pilares
     onde    — Para onde foi: as categorias do mês numa barra
     futuro  — No Futuro: reserva, metas e investido
     pessoas — Kilapes por receber
     breve   — O que vem aí: os próximos 7 dias
   Avisos de passagem (categorias arrumadas, por onde começar) ficam logo a seguir ao saldo.
   ========================================================= */

import { MONTH_NAMES } from '../core/constants.js';
import { duePeople } from '../core/people.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { catColor, monthBalanceSeries } from '../core/finance-selectors.js';
import { colorVar } from '../core/colors.js';
import { monthEntries, monthForecast, monthLine, totalBalanceOn } from '../core/analysis.js';
import { balanceOn } from '../core/ledger.js';
import {
  avgMonthlyExpense, emergencyCover, goalInfo, goalValue, goalWarnings, investSummary, maturityDays, pillarTotals, potValue, savedInMonth
} from '../core/savings.js';
import { currentMonthKey, daysInMonth, formatKz, formatKzShort, formatNum, formatPct, localISO, pctOf, shiftMonth } from '../core/format.js';
import { iconAlert, iconCalendar, iconCheck, iconChevronRight, iconLock, iconOver, iconPlus, iconRepeat, iconShield } from '../core/icons.js';
import { pastOn, pastSummary } from '../core/past.js';
import { installCardHtml } from './install.js';
import { addDays, daysBetween, dueText, kilapeTotals, personBalance, personDue } from '../core/kilapes.js';
import { cashPlan, openItems, ruleName } from '../core/rec-insights.js';
import { backupAgeDays, backupLabel, backupReminderDue } from '../data-io.js';
import { STATE } from '../core/state.js';
import { homeOrder } from '../core/look.js';
import { catDotHtml, countUp } from '../ui/widgets.js';
import { foldParts, heroMonthHtml, segmentBarHtml, wireTips } from '../ui/viz.js';
import { openSheet } from '../ui/sheet.js';
import { accountDotHtml } from './accounts.js';
import { personAvatarHtml } from './people.js';
import { tileHtml } from './savings.js';
import { budgetOverview } from '../core/budget.js';
import { plural, ask, more, listText, compact as short } from '../ui/text.js';

const monthShort = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1].slice(0, 3).toLowerCase();
const monthLow = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1].toLowerCase();
const dayOf = (iso) => Number(iso.slice(8, 10));
/** Um montante que "Esconder valores" desfoca. */
const v = (s) => `<span class="v">${s}</span>`;
/** Valor grande sem "Kz" (curto ou por extenso, conforme Ajustes › Aparência). */
const big = (n) => formatKzShort(n).replace('Kz ', '');
const dec = (n) => String(n).replace('.', ',');

const ARROW_UP = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m6 11 6-6 6 6"/></svg>';
const ARROW_DOWN = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="m6 13 6 6 6-6"/></svg>';

/** Último saldo mostrado no herói — o próximo render anima a partir daqui. */
let lastHeroBalance = null;
/* ----------------------- Quanto tens? E chega até ao fim do mês? ----------------------- */

/**
 * O resto do mês dia a dia: as contas fixas por marcar (cashPlan) e o gasto do dia a dia ao ritmo de agora
 * (projVar, repartido pelos dias que faltam). Sem contas fixas, uma linha reta até à previsão.
 */
function monthAhead(mKey) {
  const days = daysInMonth(mKey);
  const today = dayOf(localISO());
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
  const bills = cp ? openItems().filter((it) => !it.income && (!it.auto || it.late)) : [];
  const marks = cp ? cp.marks.filter((m) => m.day > today).map((m) => ({ day: m.day, value: valueOn(m.day) })) : [];
  const end = future.length ? future[future.length - 1].value : f.balance;
  const low = future.reduce((m, x) => (x.value < m.value ? x : m), { day: today, value: f.balance });
  return { days, today, future, marks, end, low, bills, early: f.early, billsSum: bills.reduce((s, it) => s + it.amount, 0), cp, anchor: cp && cp.anchor };
}

/**
 * Chega até ao fim do mês? A resposta curta (a linha no herói: `pill`) e a explicação (folha "Ver o mês").
 * Sem movimentos nem recorrentes ainda não há previsão: `quiet`.
 */
function forecastText(mKey) {
  const ahead = monthAhead(mKey);
  const quiet = !STATE.transactions.length && !STATE.recurring.length;
  const last = ahead.days;
  if (quiet) return { ahead, quiet, icon: '', title: '', pill: '', more: '' };
  const fixed = ahead.bills.length ? `Ainda saem ${v(short(ahead.billsSum))} em ${plural(ahead.bills.length, 'recorrente por marcar', 'recorrentes por marcar')}.` : 'Não há recorrentes por marcar.';
  const short1 = ahead.cp && ahead.cp.accounts.find((a) => a.short > 0);
  if (ahead.today >= last) {
    return { ahead, icon: iconCheck, title: 'Hoje é o último dia do mês.', pill: `Hoje é o último dia. Amanhã começa ${monthLow(shiftMonth(mKey, 1))}.`, more: '' };
  }
  if (ahead.low.value < 0) {
    return {
      ahead, icon: iconAlert, title: 'Não chega ao fim do mês.', pill: `Não chega: no dia ${ahead.low.day} ficas em <b>${v('−' + short(-ahead.low.value))}</b>`,
      more: `Por volta do dia ${ahead.low.day} ficas em ${v('−' + short(-ahead.low.value))}. ${fixed} Adiar um gasto ou juntar uma entrada antes do dia ${ahead.low.day} resolve.`
    };
  }
  if (short1) {
    const who = short1.culprit ? ` para ${escapeHtml(short1.culprit.rule.description || short1.culprit.rule.category)}` : '';
    return {
      ahead, icon: iconAlert, title: 'Chega, mas falta numa conta.', pill: `Falta ${v(short(short1.short))} em ${escapeHtml(short1.name)} no dia ${short1.minDay}`,
      more: `No total chega, mas ${escapeHtml(short1.name)} não tem os ${v(formatKz(short1.short))}${who}. Passa dinheiro de outra conta antes do dia ${short1.minDay}.`
    };
  }
  if (ahead.early) {
    return {
      ahead, icon: '', title: 'Ainda é cedo para prever o mês.', pill: 'Ainda é cedo para prever o mês',
      more: `Com mais uns dias de movimentos, digo-te se chega. ${fixed} Sem contar com o dia a dia, ficas com <b>${v(formatKz(ahead.end))}</b> a ${last}.`
    };
  }
  let extra = '';
  if (ahead.anchor && ahead.low.day < ahead.anchor.day && ahead.low.value < ahead.end * 0.85) extra = ` O mais baixo é no dia ${ahead.low.day} (${v(short(ahead.low.value))}), antes de entrar ${escapeHtml(ahead.anchor.name)}.`;
  return {
    ahead, icon: iconCheck, title: 'Chega até ao fim do mês.', pill: `Chega ao dia ${last} com <b>${v('~' + short(ahead.end))}</b>`,
    more: `${fixed} Ao ritmo de agora, ficas com cerca de <b>${v(formatKz(ahead.end))}</b> a ${last}.${extra}`
  };
}

/** A linha do mês (real até hoje, previsão a tracejado, um ponto por conta fixa) e o eixo por baixo. */
function monthChartHtml(mKey, ahead, endText) {
  const bal = totalBalanceOn();
  return `
    <div class="in-chart">${heroMonthHtml(monthBalanceSeries(mKey), ahead.future, ahead.marks, {
      days: ahead.days, ink: 'var(--ink)', fill: 'var(--accent-fill)',
      aria: `Saldo de ${monthLow(mKey)}: ${formatKz(bal)} hoje${ahead.future.length ? `; previsto ${formatKz(ahead.end)} a ${ahead.days}` : ''}`
    })}</div>
    <div class="in-axis" aria-hidden="true">
      <span>1 ${monthShort(mKey)}</span>
      <span class="in-axis__today" style="left:${((ahead.today / ahead.days) * 100).toFixed(1)}%">hoje</span>
      <span>${endText || `${ahead.days} ${monthShort(mKey)}`}</span>
    </div>`;
}

function heroEl(mKey) {
  const bal = totalBalanceOn();
  const nAcc = STATE.accounts.length;
  const f = forecastText(mKey);
  const lastDay = !f.quiet && f.ahead.today >= f.ahead.days;
  const answer = f.quiet ? `<p class="in-hero__lead">Regista o que entra e sai e o app mostra se chega ao fim do mês.</p>`
    : lastDay ? `<p class="in-hero__answer">${f.icon}<span>${f.pill}</span></p>`
      : `<button type="button" class="in-hero__answer" data-action="month-ahead" aria-label="Ver o mês">${f.icon}<span>${f.pill}</span>${iconChevronRight}</button>`;
  const hero = el(`
    <section class="hero hero--accent in-hero" aria-label="Tens agora">
      <div class="hero__top"><span>Tens agora</span>${nAcc > 1 ? `<button type="button" class="hero__accs" data-action="open-accounts-sheet">em ${plural(nAcc, 'conta', 'contas')}${iconChevronRight}</button>` : ''}</div>
      <div class="hero__value"><span class="cur">Kz</span><span class="v" data-hero-value>${bal < 0 ? '−' : ''}${formatNum(Math.abs(bal))}</span></div>
      ${f.quiet ? '' : monthChartHtml(mKey, f.ahead)}
      ${answer}
    </section>`);

  // O saldo "conta" até ao valor novo (na primeira abertura parte de 0; depois, do último valor mostrado).
  const from = lastHeroBalance === null ? 0 : lastHeroBalance;
  if (from !== bal) countUp(qs('[data-hero-value]', hero), from, bal, (x) => `${x < 0 ? '−' : ''}${formatNum(Math.abs(x === bal ? x : Math.round(x)))}`);
  lastHeroBalance = bal;
  return hero;
}

/** O detalhe do herói: o saldo dia a dia até ao fim do mês e as recorrentes que ainda vão mexer nele. */
export function openMonthAheadSheet() {
  const mKey = currentMonthKey();
  const f = forecastText(mKey);
  const { ahead } = f;
  const bills = ahead.bills.slice(0, 5).map((it) => `
    <div class="list-item">
      ${catDotHtml(it.rule.category || 'Outros', it.rule.type, '', it.rule.description)}
      <span class="list-item__body"><b class="list-item__title">${escapeHtml(ruleName(it.rule))}</b>${it.date < localISO() ? `<span class="list-item__sub in-todo__when--bad">${iconOver}em atraso · ${dayOf(it.date)}&nbsp;${monthShort(it.date)}</span>` : `<span class="list-item__sub">dia ${dayOf(it.date)}</span>`}</span>
      <b class="list-item__amount">${v(`−${formatNum(it.amount)}`)}</b>
    </div>`).join('');
  const body = el(`
    <div class="stack in-month">
      ${f.title ? `<div><p class="card__a">${f.title}</p>${f.more ? `<p class="card__b">${f.more}</p>` : ''}</div>` : ''}
      <div class="in-month__chart">${monthChartHtml(mKey, ahead, ahead.future.length ? v(`≈ ${short(ahead.end)}`) : '')}</div>
      ${bills ? `<div><p class="card__q">Ainda por marcar</p><div class="in-month__rows">${bills}</div>
        ${more(ahead.bills.length > 5 ? `Ver as ${ahead.bills.length} recorrentes` : 'Ver as recorrentes', 'data-action="nav-more" data-now="1" data-tab="recorrentes"')}</div>` : ''}
    </div>`);
  openSheet(`Até ${ahead.days} de ${monthLow(mKey)}`, body);
  qsa('[data-viz]', body).forEach(wireTips);
}

/* ----------------------- Para tratar ----------------------- */

const soft = (label, attrs) => `<button type="button" class="btn-soft" ${attrs} data-close-sheet>${label}</button>`;

/** Tudo o que pede ação, do mais urgente para o menos. days: < 0 em atraso, 0 hoje, null sem data. */
function todoItems() {
  const iso = localISO(), today = dayOf(iso);
  const items = [];
  openItems(iso, 7).filter((it) => !it.auto || it.late).forEach((it) => {
    const { rule, date, income, late } = it;
    const days = daysBetween(iso, date);
    items.push({
      rank: late ? 0 : 2 + days, days,
      tile: catDotHtml(rule.category || 'Outros', rule.type, '', rule.description),
      title: escapeHtml(rule.description || rule.category),
      when: late ? 'em atraso' : days === 0 ? 'hoje' : days === 1 ? 'amanhã' : `dia ${dayOf(date)}${date.slice(0, 7) === iso.slice(0, 7) ? '' : ` de ${monthLow(date)}`}`,
      tone: late ? 'bad' : '',
      value: `${rule.variable ? '≈ ' : ''}${income ? '+' : ''}${formatNum(it.amount)}`,
      button: soft(income ? 'Recebi' : 'Paguei', `data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}"`)
    });
  });
  // Kilapes com prazo (ou prestação) nos próximos 7 dias, ou já em atraso
  duePeople(7).forEach(({ person: p, due }) => {
    const owesMe = due.entry.kind === 'lend';
    const days = due.days;
    const name = escapeHtml(p.name);
    items.push({
      rank: days < 0 ? 1 : 2 + days, days,
      tile: personAvatarHtml(p),
      title: due.plan ? (owesMe ? `Prestação de ${name}` : `A tua prestação a ${name}`) : owesMe ? `${name} deve-te` : `Deves a ${name}`,
      when: days < 0 ? (days === -1 ? 'há 1 dia' : `há ${-days} dias`) : days === 0 ? 'hoje' : days === 1 ? 'amanhã' : `daqui a ${days} dias`,
      tone: days < 0 ? 'bad' : '',
      value: formatNum(due.plan ? due.plan.nextAmount : due.remaining),
      button: soft(owesMe ? 'Recebi' : 'Paguei', `data-action="pp-settle" data-id="${p.id}" data-kind="${due.entry.kind}"`)
    });
  });
  // Dinheiro vivo e carteiras não ficam abaixo de zero: falta registar algo. Conferir resolve.
  STATE.accounts.forEach((a) => {
    const bal = balanceOn(a.id);
    if (bal >= 0 || (a.type !== 'cash' && a.type !== 'wallet')) return;
    items.push({
      rank: 1, days: null,
      tile: accountDotHtml(a),
      title: escapeHtml(a.name),
      when: 'abaixo de zero: falta registar algo?',
      tone: '',
      value: `−${formatNum(-bal)}`,
      button: soft('Conferir', `data-action="tx-check" data-id="${a.id}"`)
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
      rank: 1, days: x.minDay - today,
      tile: accountDotHtml(acc),
      title: escapeHtml(acc.name),
      when: `faltam ${v(formatNum(x.short))} no dia ${x.minDay}${x.culprit ? ` · ${escapeHtml(ruleName(x.culprit.rule))}` : ''}`,
      tone: 'warn',
      value: '',
      button: from
        ? soft('Passar', `data-action="rec-transfer" data-from="${from.id}" data-to="${x.id}" data-amount="${amount}"`)
        : soft('Ver', 'data-action="nav-more" data-now="1" data-tab="recorrentes"')
    });
  });
  // Aplicações a vencer (7 dias) ou vencidas há pouco
  STATE.savings.forEach((p) => {
    const days = maturityDays(p);
    if (days === null || days > 7 || days < -30 || potValue(p.id) <= 0) return;
    items.push({
      rank: days < 0 ? 1 : 3 + days, days: days < 0 ? null : days,
      tile: tileHtml(p),
      title: escapeHtml(p.name),
      when: days < 0 ? 'venceu: o que fazer?' : days === 0 ? 'vence hoje' : days === 1 ? 'vence amanhã' : `vence daqui a ${days} dias`,
      tone: '',
      value: formatNum(potValue(p.id)),
      button: soft('Decidir', `data-action="open-pot" data-id="${p.id}"`)
    });
  });
  // Metas: prazo passado há menos de um mês, ou dinheiro num sítio que não serve o prazo
  STATE.goals.forEach((goal) => {
    const g = goalInfo(goal);
    const late = goal.deadline && g.status === 'late' && g.daysLeft >= -30;
    const w = goalWarnings(goal);
    if (!late && !w.length) return;
    items.push({
      rank: 40, days: null,
      tile: tileHtml(goal),
      title: escapeHtml(goal.name),
      when: late ? `o prazo passou · faltam ${v(formatNum(g.remaining))}` : 'onde está o dinheiro não serve o prazo',
      tone: 'warn',
      value: '',
      button: soft('Ver', `data-action="open-goal" data-id="${goal.id}"`)
    });
  });
  // A cópia de segurança: os dados só existem neste aparelho. Fica no fim, sem pressa.
  if (backupReminderDue()) {
    const last = backupLabel();
    items.push({
      rank: 50, days: null,
      tile: `<span class="in-todo__ic">${iconShield}</span>`,
      title: 'Cópia de segurança',
      when: last === 'nunca' ? `${plural(STATE.transactions.length, 'movimento só existe', 'movimentos só existem')} neste aparelho` : (backupAgeDays() >= 30 ? `a última foi ${last}: já passou um mês` : `a última foi ${last}`),
      tone: '',
      value: '',
      button: soft('Guardar', 'data-action="export-data"')
    });
  }
  return items.sort((a, b) => a.rank - b.rank);
}

/** Um problema real leva ícone e palavra, nunca só a cor: em atraso (vermelho) ou a pedir atenção (âmbar). */
const WHEN = { bad: ['in-todo__when--bad', iconOver], warn: ['in-todo__when--warn', iconAlert] };

const todoRowHtml = (t) => {
  const [cls, ic] = WHEN[t.tone] || ['', ''];
  return `
  <div class="in-todo">
    ${t.tile}
    <span class="in-todo__body"><b>${t.title}</b><small>${t.value ? `<span class="in-todo__value v">${t.value}</span> · ` : ''}<span class="${cls}">${ic}${t.when}</span></small></span>
    ${t.button}
  </div>`;
};

function todoCard(items) {
  if (!items.length) return null;
  const late = items.filter((t) => t.days !== null && t.days < 0).length;
  const soon = items.filter((t) => t.days !== null && t.days >= 0 && t.days <= 7).length;
  const pill = late ? `<span class="badge badge--bad">${iconOver}${late} em atraso</span>`
    : soon ? `<span class="badge">${plural(soon, 'para esta semana', 'para esta semana')}</span>` : '';
  return el(`
    <section class="card in-card" aria-label="Para tratar">
      <div class="in-head"><h2 class="in-head__q">Para tratar</h2>${pill}</div>
      <div class="in-todos">${items.slice(0, 3).map(todoRowHtml).join('')}</div>
      ${items.length > 3 ? more(`Ver as ${items.length}`, 'data-action="todo-all"') : ''}
    </section>`);
}

/** Tudo o que há para tratar, por grupos (abre por cima do Início). */
export function openTodoSheet() {
  const items = todoItems();
  const groups = [
    ['Em atraso', items.filter((t) => t.days !== null && t.days < 0)],
    ['Hoje e esta semana', items.filter((t) => t.days !== null && t.days >= 0 && t.days <= 7)],
    ['Mais tarde este mês', items.filter((t) => t.days !== null && t.days > 7)],
    ['Para rever', items.filter((t) => t.days === null)]
  ].filter(([, xs]) => xs.length);
  openSheet('Para tratar', el(`
    <div class="stack">
      <p class="card__b">Marca quando acontecer: a previsão acerta-se sozinha.</p>
      ${groups.map(([title, xs]) => `<div><p class="card__q">${title}</p><div class="in-todos">${xs.map(todoRowHtml).join('')}</div></div>`).join('')}
    </div>`));
}

/* ----------------------- Entrou e saiu ----------------------- */
/* Dois azulejos nas cores dos pilares; cada um abre o ecrã onde está o detalhe. */
function monthTiles(mKey) {
  const l = monthLine(mKey);
  if (!l.count) return null;
  const from = l.names.inFixed.slice(0, 2).map(escapeHtml);
  const inSub = l.in.total ? (from.length ? listText(from) : 'este mês') : 'ainda nada';
  // "tudo" só quando é mesmo tudo: 99,7% mostra-se 99% (formatPct), nunca 100%.
  const pct = pctOf(l.out.total, l.in.total);
  const outSub = !l.out.total ? 'ainda nada' : pct === null ? 'sem entradas ainda'
    : l.out.total > l.in.total ? 'mais do que entrou' : l.out.total === l.in.total ? 'tudo o que entrou' : `${formatPct(pct)} do que entrou`;
  const tile = (cls, icon, label, value, sub, tab, aria) => `
    <button type="button" class="tile ${cls} in-tile" data-action="nav" data-now="1" data-tab="${tab}" aria-label="${aria}">
      <span class="in-tile__label">${icon}${label}</span>
      <span class="tile__value">${v(value)}</span>
      <span class="in-tile__sub">${sub}</span>
    </button>`;
  return el(`
    <div class="tiles in-mes" role="group" aria-label="Entrou e saiu em ${monthLow(mKey)}">
      ${tile('tile--in', ARROW_UP, 'Entrou', big(l.in.total), inSub, 'transacoes', `Entrou ${formatKz(l.in.total)}: ver os movimentos`)}
      ${tile('tile--out', ARROW_DOWN, 'Saiu', big(l.out.total), outSub, 'analises', `Saiu ${formatKz(l.out.total)}: ver as análises`)}
    </div>`);
}

/* ----------------------- Para onde foi ----------------------- */
function whereCard(mKey) {
  const by = {};
  monthEntries(mKey).forEach((e) => { if (e.spend) by[e.rec.category] = (by[e.rec.category] || 0) + e.spend; });
  const sorted = Object.entries(by).filter(([, x]) => x > 0).sort((a, b) => b[1] - a[1]);
  if (!sorted.length) return null;
  const keep = sorted.length > 4 ? sorted.slice(0, 3) : sorted;
  const rest = sorted.slice(keep.length);
  const legend = keep.map(([c, x]) => ({ key: c, label: escapeHtml(c), value: x, color: colorVar(catColor(c, 'expense')) }));
  if (rest.length) legend.push({ key: null, label: `Outras ${rest.length}`, value: rest.reduce((s, [, x]) => s + x, 0), color: 'var(--c0)' });
  const parts = foldParts(legend, 6);
  // O plano do mês (se houver): quanto ainda podes gastar por dia.
  const o = budgetOverview(mKey);
  const plan = o.hasPlan && o.total > 0;
  const tight = plan && (o.left < 0 || o.status === 'ahead');
  const pill = plan ? `<span class="badge${tight ? ' badge--warn' : ''}" aria-label="Podes gastar ${formatKz(o.left < 0 ? 0 : o.perDay)} por dia">${tight ? iconAlert : ''}${v(formatNum(o.left < 0 ? 0 : o.perDay))} por dia</span>` : '';
  return el(`
    <section class="card in-card" aria-label="Para onde foi o dinheiro em ${monthLow(mKey)}">
      <div class="in-head"><h2 class="in-head__q">Para onde foi</h2>${pill}</div>
      ${segmentBarHtml(parts, formatKz)}
      <div class="in-legend">
        ${legend.map((p) => `<span class="in-legend__item"><i style="background:${p.color}"></i><span>${p.label}</span><b>${v(short(p.value))}</b></span>`).join('')}
      </div>
      ${more('Ver as análises', 'data-action="nav" data-now="1" data-tab="analises"')}
    </section>`);
}

/* ----------------------- No Futuro ----------------------- */
/** Anel de progresso (0–100) na cor de um pilar. */
function ringHtml(pct, color, label) {
  const size = 56, w = 7, r = (size - w) / 2, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct || 0));
  return `<svg class="in-ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${label}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-opacity=".28" stroke-width="${w}"/>
    ${p > 0 ? `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${((c * p) / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>` : ''}
  </svg>`;
}

function futureCard() {
  if (!STATE.goals.length && !STATE.savings.length) return null;
  const t = pillarTotals();
  const saved = savedInMonth(currentMonthKey());
  // Reserva: meses de gastos que cobre (o anel é o caminho até ao alvo).
  const em = STATE.goals.find((g) => g.emergency);
  let res = { value: 'Sem reserva', pct: 0 };
  if (em) {
    const c = emergencyCover(em);
    const val = goalValue(em);
    res = { value: c ? `${dec(c.months)} ${c.months === 1 ? 'mês' : 'meses'}` : v(big(val)), pct: em.target > 0 ? (val / em.target) * 100 : 0 };
  }
  // Metas: quantas vão a tempo (o anel é o que já juntaste de todas).
  const goals = STATE.goals.filter((g) => !g.emergency);
  let met = { value: 'Sem metas', pct: 0 };
  if (goals.length) {
    const infos = goals.map(goalInfo);
    const attention = infos.filter((g) => g.status === 'late' || g.status === 'behind').length;
    const ok = infos.filter((g) => g.status === 'ontrack' || g.status === 'done').length;
    const target = infos.reduce((s, g) => s + g.target, 0);
    met = {
      value: attention ? `${attention} ${attention === 1 ? 'atrasada' : 'atrasadas'}` : ok ? `${ok} a tempo` : plural(goals.length, 'meta', 'metas'),
      pct: target > 0 ? (infos.reduce((s, g) => s + Math.min(g.value, g.target), 0) / target) * 100 : 0
    };
  }
  // Investido: quanto rendeu (o anel é a parte do Futuro que está investida).
  const s = investSummary();
  const inv = !s.pots.length ? { value: 'Sem investir', pct: 0 } : {
    value: s.gainPct !== null && s.gain ? `${s.gainPct >= 0 ? '+' : '−'}${dec(Math.abs(s.gainPct).toFixed(1))}%` : v(big(s.value)),
    pct: t.total > 0 ? (t.invest / t.total) * 100 : 0
  };
  const col = (color, name, x) => `
    <span class="in-fut__col">${ringHtml(x.pct, color, `${name}: ${formatPct(x.pct)}`)}<b>${x.value}</b><small>${name}</small></span>`;
  return el(`
    <section class="card in-card" data-action="nav" data-tab="futuro" role="button" tabindex="0" aria-label="No Futuro: ver reserva, metas e investimentos">
      <div class="in-head"><h2 class="in-head__q">No Futuro · ${v(big(t.total))}</h2>${saved ? `<span class="in-head__aside">${v(formatKzShort(saved, true).replace('Kz ', ''))} este mês</span>` : ''}</div>
      <div class="in-fut">
        ${col('var(--p-res)', 'Reserva', res)}
        ${col('var(--p-pou)', 'Metas', met)}
        ${col('var(--p-inv)', 'Investido', inv)}
      </div>
    </section>`);
}

/* ----------------------- Pessoas: kilapes por receber ----------------------- */
function peopleCard() {
  const { toMe, byMe } = kilapeTotals();
  if (toMe <= 0 && byMe <= 0) return null;
  const rows = STATE.people
    .map((p) => ({ p, bal: personBalance(p.id), due: personDue(p.id, 'lend') }))
    .filter((x) => x.bal > 0)
    .sort((a, b) => (a.due ? a.due.days : 1e9) - (b.due ? b.due.days : 1e9) || b.bal - a.bal);
  const row = ({ p, bal, due }) => {
    const late = due && due.days < 0;
    return `
    <button type="button" class="list-item in-row" data-action="open-person" data-id="${p.id}">
      ${personAvatarHtml(p)}
      <span class="list-item__body"><b class="list-item__title">${escapeHtml(p.name)}</b><span class="list-item__sub${late ? ' in-todo__when--bad' : ''}">${late ? iconOver : ''}${due ? dueText(due.days, due.nextDate) : 'sem data combinada'}</span></span>
      <b class="list-item__amount">${v(formatNum(bal))}</b>
    </button>`;
  };
  return el(`
    <section class="card in-card" aria-label="Kilapes por receber">
      <div class="in-head"><h2 class="in-head__q">Kilapes por receber</h2>${toMe > 0 ? `<b class="in-head__total">${v(big(toMe))}</b>` : ''}</div>
      ${rows.length ? `<div class="in-rows">${rows.slice(0, 3).map(row).join('')}</div>` : '<p class="card__b">Ninguém te deve agora.</p>'}
      ${byMe > 0 ? `<p class="card-note">E tu deves ${v(formatKz(byMe))}.</p>` : ''}
      ${more(rows.length > 3 ? `Ver as ${rows.length} pessoas` : 'Ver as pessoas', 'data-action="nav" data-tab="pessoas"')}
    </section>`);
}

/* ----------------------- O que vem aí (7 dias) ----------------------- */
function soonCard() {
  if (!STATE.recurring.length) return null;
  const iso = localISO(), until = addDays(iso, 7);
  const items = openItems(iso, 7).filter((it) => !it.late && it.date >= iso && it.date <= until).sort((a, b) => a.date.localeCompare(b.date));
  const when = (d) => { const n = daysBetween(iso, d); return n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `dia ${dayOf(d)}${d.slice(0, 7) === iso.slice(0, 7) ? '' : ` de ${monthLow(d)}`}`; };
  const row = (it) => `
    <div class="list-item">
      ${catDotHtml(it.rule.category || 'Outros', it.rule.type, '', it.rule.description)}
      <span class="list-item__body"><b class="list-item__title">${escapeHtml(ruleName(it.rule))}</b><span class="list-item__sub">${when(it.date)}${it.auto ? ' · automática' : ''}</span></span>
      <b class="list-item__amount${it.income ? ' pos' : ''}">${v(`${it.rule.variable ? '≈ ' : ''}${it.income ? '+' : '−'}${formatNum(it.amount)}`)}</b>
    </div>`;
  return el(`
    <section class="card in-card" aria-label="O que vem aí">
      <div class="in-head"><h2 class="in-head__q">O que vem aí</h2><span class="in-head__aside">${iconCalendar}7 dias</span></div>
      ${items.length ? `<div class="in-rows">${items.slice(0, 4).map(row).join('')}</div>` : '<p class="card__b">Nada marcado para os próximos 7 dias.</p>'}
      ${more(items.length > 4 ? `Ver as ${items.length}` : 'Ver as recorrentes', 'data-action="nav" data-now="1" data-tab="recorrentes"')}
    </section>`);
}

/* ----------------------- Categorias arrumadas (uma vez, depois da atualização) ----------------------- */
const noticeTotal = (n) => n.lines.reduce((s, l) => s + l.count, 0);

function catNoticeCard() {
  const n = STATE.catNotice;
  if (!n || !Array.isArray(n.lines) || !n.lines.length) return null;
  const total = noticeTotal(n);
  return el(`
    <section class="card" aria-label="Categorias arrumadas">
      ${ask('Arrumámos as tuas categorias', `${plural(total, 'movimento mudou', 'movimentos mudaram')} de categoria.`, 'Os valores, as datas e as contas ficam iguais.')}
      <div class="cn-acts">
        <button type="button" class="btn-soft" data-action="cat-notice">Ver o que mudou</button>
        <button type="button" class="btn-soft" data-action="cat-notice-ok">Percebi</button>
      </div>
    </section>`);
}

/** O que mudou de sítio, linha a linha. */
export function openCatNoticeSheet() {
  const n = STATE.catNotice;
  if (!n || !Array.isArray(n.lines)) return;
  openSheet('Arrumámos as tuas categorias', el(`
    <div class="stack">
      <p class="card__b">Os teus valores, datas e contas ficam iguais. Só mudou onde cada gasto está arrumado.</p>
      <div class="cn-list">${n.lines.map((l) => `
        <div class="cn-row">
          <b>${l.count > 1 ? `${l.count} × ` : ''}${escapeHtml(l.desc || l.from)}</b>
          <span>${l.desc ? `${escapeHtml(l.from)} → ` : '→ '}${escapeHtml(l.to)}</span>
        </div>`).join('')}</div>
      <p class="t-foot">Orçamentos e recorrentes acompanharam a mudança. Podes mudar tudo em Ajustes › Categorias.</p>
      <button type="button" class="btn btn-accent btn-block" data-action="cat-notice-ok" data-close-sheet>Percebi</button>
    </div>`));
}

/* ----------------------- O que já passou ----------------------- */
/** A registar os movimentos de antes de começar o app: o saldo do fim de ontem fica fixo (core/past.js). */
function pastCard() {
  if (!pastOn()) return null;
  const until = STATE.past.until;
  const { n, from } = pastSummary();
  const dm = (iso) => `${dayOf(iso)}&nbsp;${monthShort(iso)}`;
  const first = !STATE.transactions.length;
  return el(`
    <section class="card in-card in-past"${first ? ' data-first-use' : ''} aria-labelledby="inPastT">
      <div class="in-head"><h2 class="in-head__q" id="inPastT">O que já passou</h2>${n ? `<span class="in-head__aside">${plural(n, 'registado', 'registados')}</span>` : ''}</div>
      <div class="in-past__track" aria-hidden="true">
        <span class="in-past__from">${from ? `desde ${dm(from)}` : 'antes'}</span>
        <i class="in-past__rail${n ? ' has-some' : ''}"></i>
        <span class="in-past__lock">${iconLock}${dm(until)}</span>
      </div>
      <p class="in-past__txt">Regista o que gastaste e recebeste antes de hoje. Entra nas análises, mas o saldo do fim de ${dm(until)} fica: <b class="v">${formatKz(totalBalanceOn(until))}</b>.</p>
      <button type="button" class="btn btn-accent btn-block" data-action="open-tx-sheet" data-date="${until}">${iconPlus}Registar um movimento de antes</button>
      <button type="button" class="btn btn-ghost btn-block in-past__end" data-action="past-end">${n ? 'Já registei tudo' : 'Afinal, começar só a partir de hoje'}</button>
    </section>`);
}

/* ----------------------- Por onde começar ----------------------- */
/** Guia discreto até o essencial estar feito: um passo de cada vez ("agora"), os outros esperam ("depois"). */
function firstStepsCard() {
  const reserve = Math.ceil((avgMonthlyExpense() * 3) / 1000) * 1000;
  const steps = [
    { done: STATE.transactions.length > 0, icon: iconPlus, tone: 'var(--p-in)', title: 'Regista um movimento', sub: 'Um gasto ou uma entrada de hoje', cta: 'Registar o primeiro', attrs: 'data-action="open-tx-sheet"' },
    { done: STATE.recurring.length > 0, icon: iconRepeat, tone: 'var(--p-out)', title: 'Junta o que se repete', sub: 'Salário, renda, internet', cta: 'Juntar o que se repete', attrs: 'data-action="nav" data-tab="recorrentes"' },
    { done: STATE.goals.some((g) => g.emergency), icon: iconShield, tone: 'var(--p-res)', title: 'Começa a reserva', sub: 'Para um imprevisto', cta: 'Começar a reserva', attrs: `data-action="new-emergency" data-amount="${reserve}"` }
  ];
  if (steps.every((s) => s.done) || STATE.transactions.length >= 15) return null;
  const nDone = steps.filter((s) => s.done).length;
  const now = steps.find((s) => !s.done);
  return el(`
    <section class="card in-card in-steps"${STATE.transactions.length ? '' : ' data-first-use'} aria-label="Por onde começar">
      <div class="in-head"><h2 class="in-head__q">Por onde começar</h2><span class="in-head__aside">${nDone} de ${steps.length}</span></div>
      <div class="bar in-steps__bar" role="img" aria-label="${nDone} de ${steps.length} passos feitos"><i style="--w:${Math.max(4, (nDone / steps.length) * 100)}%;--tc:var(--accent-fill)"></i></div>
      <div class="in-rows">
      ${steps.map((s) => {
        const state = s.done ? 'feito' : s === now ? 'agora' : 'depois';
        return `
        <div class="in-step is-${s.done ? 'done' : s === now ? 'now' : 'later'}" ${s.done ? '' : `${s.attrs} role="button" tabindex="0"`}>
          <span class="in-step__ic" style="--tc:${s.tone}">${s.done ? iconCheck : s.icon}</span>
          <span class="in-step__body"><b>${s.title}</b><small>${s.sub}</small></span>
          <span class="in-step__state">${state}</span>
        </div>`;
      }).join('')}
      </div>
      <button type="button" class="btn btn-accent btn-block" ${now.attrs}>${iconPlus}${now.cta}</button>
      ${!STATE.past && STATE.transactions.length ? more('Tens movimentos de antes de usares o app?', 'data-action="past-start"') : ''}
    </section>`);
}

/* ----------------------- O Início ----------------------- */
const BLOCKS = {
  tratar: () => todoCard(todoItems()),
  mes: (mKey) => monthTiles(mKey),
  onde: (mKey) => whereCard(mKey),
  futuro: () => futureCard(),
  pessoas: () => peopleCard(),
  breve: () => soonCard()
};

export function renderDashboard(main) {
  const mKey = currentMonthKey();
  const wrap = el(`<div class="stack in-home"></div>`);
  main.appendChild(wrap);
  const add = (node) => { if (node) wrap.appendChild(node); };
  add(heroEl(mKey));
  // Avisos de passagem: logo a seguir ao saldo, até estarem resolvidos.
  add(catNoticeCard());
  // A registar o que já passou, sem movimentos ainda: é essa a única ação (o resto aparece quando houver dados).
  const past = pastCard();
  add(past);
  if (past && past.hasAttribute('data-first-use')) return;
  const steps = firstStepsCard();
  add(steps);
  // Na primeira utilização, só o passo de agora: os blocos aparecem quando houver o que mostrar.
  if (steps && steps.hasAttribute('data-first-use')) return;
  // Instalar no ecrã principal (só no navegador, até instalares ou dizeres "Agora não").
  const install = installCardHtml();
  if (install) add(el(install));
  homeOrder().forEach((id) => { if (BLOCKS[id]) add(BLOCKS[id](mKey)); });
  qsa('[data-viz]', wrap).forEach(wireTips);
}
