/* =========================================================
   features/recorrentes/parts.js — As peças comuns às Recorrentes.
   ========================================================= */

import { dayOf, MONTH_NAMES, monthLow, monthName, shiftMonth } from '../../core/dates.js';
import { formatNum } from '../../core/format.js';
import { ruleName, usualAmount } from '../../core/recurring.js';
import { escapeHtml } from '../../shared/dom.js';
import { iconChevronLeft, iconChevronRight } from '../../shared/icons.js';

export const dateText = (iso) => `${dayOf(iso)} de ${monthLow(iso.slice(0, 7))}`;
export const signedKz = (v, income) => `${income ? '+' : '−'}${formatNum(v)}`;
export const nameHtml = (rule) => escapeHtml(ruleName(rule));
export const sumAmounts = (l) => l.reduce((s, i) => s + i.amount, 0);
/** "dia 25", "às sextas", "a 15 de março" — quando cai, numa linha curta. */
export function whenShort(rule) {
  const [y, m, d] = rule.startDate.split('-').map(Number);
  if (rule.frequency === 'weekly') return ['aos domingos', 'às segundas', 'às terças', 'às quartas', 'às quintas', 'às sextas', 'aos sábados'][new Date(y, m - 1, d).getDay()];
  if (rule.frequency === 'yearly') return `a ${d} de ${MONTH_NAMES[m - 1].toLowerCase()}`;
  return `dia ${d}`;
}

/** Como pesa num mês normal, numa linha: "10.000 por semana", "120.000 por ano, em março", "média de 3 vezes"… */
export function weightNote(rule, today) {
  const bits = [];
  if (rule.frequency === 'weekly') bits.push(`${formatNum(usualAmount(rule))} por semana`);
  else if (rule.frequency === 'yearly') bits.push(`${formatNum(usualAmount(rule))} por ano, em ${monthLow(rule.startDate.slice(0, 7))}`);
  else bits.push(rule.variable ? 'o valor varia · pela média' : whenShort(rule));
  if (rule.endDate && rule.endDate.slice(0, 7) <= shiftMonth(today.slice(0, 7), 12)) bits.push(`até ${monthLow(rule.endDate.slice(0, 7))}`);
  return bits.join(' · ');
}

export const navHtml = (mKey, today) => `
  <div class="mv-nav">
    <button type="button" class="icon-btn" data-action="bills-month-prev" aria-label="Mês anterior">${iconChevronLeft}</button>
    <div class="mv-nav__label"><b>${monthName(mKey)}${mKey.slice(0, 4) !== today.slice(0, 4) ? ` ${mKey.slice(0, 4)}` : ''}</b><span>${mKey === today.slice(0, 7) ? `hoje é dia ${dayOf(today)}` : mKey < today.slice(0, 7) ? 'já passou' : 'ainda não chegou'}</span></div>
    <button type="button" class="icon-btn" data-action="bills-month-next" aria-label="Mês seguinte">${iconChevronRight}</button>
  </div>`;

/** Legenda em linhas: quadrado da cor, nome e valor (duas colunas). items: [[classe, nome, valor]]. */
export const legend2 = (items) => `<div class="rc-legend2">${items.map(([c, n, v]) => `<span><i class="${c}"></i><em>${n}</em><b class="v">${v}</b></span>`).join('')}</div>`;
