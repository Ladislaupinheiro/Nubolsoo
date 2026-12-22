/* =========================================================
   features/inicio/hero.js — Quanto tens, e se chega até ao fim do mês.
   ========================================================= */

import { monthForecast, totalBalanceOn } from '../../core/analysis.js';
import { monthBalanceSeries } from '../../core/balances.js';
import { currentMonthKey, dayOf, daysInMonth, localISO, mon3, monthLow, shiftMonth } from '../../core/dates.js';
import { formatKz, formatNum } from '../../core/format.js';
import { cashPlan } from '../../core/rec-insights.js';
import { openItems, ruleName } from '../../core/recurring.js';
import { STATE } from '../../core/state.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { iconAlert, iconCheck, iconChevronRight, iconOver } from '../../shared/icons.js';
import { openSheet } from '../../shared/sheet.js';
import { compact, money, more, plural } from '../../shared/text.js';
import { heroMonthHtml, wireTips } from '../../shared/viz.js';
import { catDotHtml, countUp } from '../../shared/widgets.js';

export const ARROW_UP = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m6 11 6-6 6 6"/></svg>';
export const ARROW_DOWN = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="m6 13 6 6 6-6"/></svg>';
/** Último saldo mostrado no herói — o próximo render anima a partir daqui. */
let lastHeroBalance = null;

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
  const fixed = ahead.bills.length ? `Ainda saem ${money(compact(ahead.billsSum))} em ${plural(ahead.bills.length, 'recorrente por marcar', 'recorrentes por marcar')}.` : 'Não há recorrentes por marcar.';
  const short1 = ahead.cp && ahead.cp.accounts.find((a) => a.short > 0);
  if (ahead.today >= last) {
    return { ahead, icon: iconCheck, title: 'Hoje é o último dia do mês.', pill: `Hoje é o último dia. Amanhã começa ${monthLow(shiftMonth(mKey, 1))}.`, more: '' };
  }
  if (ahead.low.value < 0) {
    return {
      ahead, icon: iconAlert, title: 'Não chega ao fim do mês.', pill: `Não chega: no dia ${ahead.low.day} ficas em <b>${money('−' + compact(-ahead.low.value))}</b>`,
      more: `Por volta do dia ${ahead.low.day} ficas em ${money('−' + compact(-ahead.low.value))}. ${fixed} Adiar um gasto ou juntar uma entrada antes do dia ${ahead.low.day} resolve.`
    };
  }
  if (short1) {
    const who = short1.culprit ? ` para ${escapeHtml(short1.culprit.rule.description || short1.culprit.rule.category)}` : '';
    return {
      ahead, icon: iconAlert, title: 'Chega, mas falta numa conta.', pill: `Falta ${money(compact(short1.short))} em ${escapeHtml(short1.name)} no dia ${short1.minDay}`,
      more: `No total chega, mas ${escapeHtml(short1.name)} não tem os ${money(formatKz(short1.short))}${who}. Passa dinheiro de outra conta antes do dia ${short1.minDay}.`
    };
  }
  if (ahead.early) {
    return {
      ahead, icon: '', title: 'Ainda é cedo para prever o mês.', pill: 'Ainda é cedo para prever o mês',
      more: `Com mais uns dias de movimentos, digo-te se chega. ${fixed} Sem contar com o dia a dia, ficas com <b>${money(formatKz(ahead.end))}</b> a ${last}.`
    };
  }
  let extra = '';
  if (ahead.anchor && ahead.low.day < ahead.anchor.day && ahead.low.value < ahead.end * 0.85) extra = ` O mais baixo é no dia ${ahead.low.day} (${money(compact(ahead.low.value))}), antes de entrar ${escapeHtml(ahead.anchor.name)}.`;
  return {
    ahead, icon: iconCheck, title: 'Chega até ao fim do mês.', pill: `Chega ao dia ${last} com <b>${money('~' + compact(ahead.end))}</b>`,
    more: `${fixed} Ao ritmo de agora, ficas com cerca de <b>${money(formatKz(ahead.end))}</b> a ${last}.${extra}`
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
      <span>1 ${mon3(mKey)}</span>
      <span class="in-axis__today" style="left:${((ahead.today / ahead.days) * 100).toFixed(1)}%">hoje</span>
      <span>${endText || `${ahead.days} ${mon3(mKey)}`}</span>
    </div>`;
}

export function heroEl(mKey) {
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
      <span class="list-item__body"><b class="list-item__title">${escapeHtml(ruleName(it.rule))}</b>${it.date < localISO() ? `<span class="list-item__sub in-todo__when--bad">${iconOver}em atraso · ${dayOf(it.date)}&nbsp;${mon3(it.date)}</span>` : `<span class="list-item__sub">dia ${dayOf(it.date)}</span>`}</span>
      <b class="list-item__amount">${money(`−${formatNum(it.amount)}`)}</b>
    </div>`).join('');
  const body = el(`
    <div class="stack in-month">
      ${f.title ? `<div><p class="card__a">${f.title}</p>${f.more ? `<p class="card__b">${f.more}</p>` : ''}</div>` : ''}
      <div class="in-month__chart">${monthChartHtml(mKey, ahead, ahead.future.length ? money(`≈ ${compact(ahead.end)}`) : '')}</div>
      ${bills ? `<div><p class="card__q">Ainda por marcar</p><div class="in-month__rows">${bills}</div>
        ${more(ahead.bills.length > 5 ? `Ver as ${ahead.bills.length} recorrentes` : 'Ver as recorrentes', 'data-action="nav-more" data-now="1" data-tab="recorrentes"')}</div>` : ''}
    </div>`);
  openSheet(`Até ${ahead.days} de ${monthLow(mKey)}`, body);
  qsa('[data-viz]', body).forEach(wireTips);
}
