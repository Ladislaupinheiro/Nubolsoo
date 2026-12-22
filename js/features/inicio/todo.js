/* =========================================================
   features/inicio/todo.js — Para tratar: o que pede uma decisão tua.
   ========================================================= */

import { potValue } from '../../core/balances.js';
import { dayOf, daysBetween, localISO, monthLow } from '../../core/dates.js';
import { formatNum } from '../../core/format.js';
import { goalInfo, goalWarnings } from '../../core/goals.js';
import { balanceOn } from '../../core/ledger.js';
import { duePeople } from '../../core/people.js';
import { cashPlan } from '../../core/rec-insights.js';
import { openItems, ruleName } from '../../core/recurring.js';
import { maturityDays } from '../../core/savings.js';
import { STATE } from '../../core/state.js';
import { backupAgeDays, backupLabel, backupReminderDue } from '../../data/backup.js';
import { el, escapeHtml } from '../../shared/dom.js';
import { iconAlert, iconOver, iconShield } from '../../shared/icons.js';
import { accountDotHtml, personAvatarHtml, tileHtml } from '../../shared/marks.js';
import { openSheet } from '../../shared/sheet.js';
import { money, more, plural } from '../../shared/text.js';
import { catDotHtml } from '../../shared/widgets.js';

const soft = (label, attrs) => `<button type="button" class="btn-soft" ${attrs} data-close-sheet>${label}</button>`;
/** Tudo o que pede ação, do mais urgente para o menos. days: < 0 em atraso, 0 hoje, null sem data. */
export function todoItems() {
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
      when: `faltam ${money(formatNum(x.short))} no dia ${x.minDay}${x.culprit ? ` · ${escapeHtml(ruleName(x.culprit.rule))}` : ''}`,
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
      when: late ? `o prazo passou · faltam ${money(formatNum(g.remaining))}` : 'onde está o dinheiro não serve o prazo',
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

export function todoCard(items) {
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
