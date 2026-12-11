/* =========================================================
   views/bills.js — Recorrentes do mês: o que falta pagar/receber, o que é automático e o que já foi feito.
   Alimentado pelas regras recorrentes (core/recurring.js).
   ========================================================= */

import { el, escapeHtml } from '../core/dom.js';
import { formatKz, monthLabel } from '../core/format.js';
import { iconCheck } from '../core/icons.js';
import { monthItems } from '../core/recurring.js';
import { STATE, UI } from '../core/state.js';
import { catDotHtml, monthNavHtml, emptyArtHtml } from '../ui/widgets.js';

const day = (iso) => Number(iso.slice(8, 10));

function itemRow(it) {
  const { rule, date, paid, auto, overdue } = it;
  const income = rule.type === 'income';
  const sub = [
    overdue ? 'Atrasada' : '',
    `Dia ${day(date)}`,
    `${income ? '+' : ''}${formatKz(rule.amount)}`,
    auto && !paid ? 'Automático' : ''
  ].filter(Boolean).join(' · ');
  let action = '';
  if (paid) {
    action = `<button class="paid-tag" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}" aria-label="Desfazer">${iconCheck}${income ? 'Entrou' : 'Paga'}</button>`;
  } else if (!auto) {
    action = `<button class="pay-btn ${overdue ? 'overdue' : ''}" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}">${income ? 'Recebi' : 'Paguei'}</button>`;
  }
  return el(`
    <div class="list-item">
      ${catDotHtml(rule.category || 'Outros', rule.type, '', rule.description)}
      <div class="list-item__body" data-action="open-recurring-form" data-id="${rule.id}">
        <div class="list-item__title">${escapeHtml(rule.description || rule.category)}</div>
        <div class="list-item__sub${overdue ? ' t-neg' : ''}">${sub}</div>
      </div>
      ${action}
    </div>`);
}

export function renderBills(main) {
  const wrap = el(`<div class="stack"></div>`);
  wrap.appendChild(el(monthNavHtml('bills-month-prev', 'bills-month-next', monthLabel(UI.billsMonth))));

  if (!STATE.recurring.length) {
    wrap.appendChild(el(`<div class="empty card">${emptyArtHtml('calendar')}<p class="display">Nada recorrente</p><p>Regista o salário, o apoio familiar, a renda, a internet… Cada mês só marcas “Recebi” ou “Paguei”, sem digitar de novo.</p></div>`));
    main.appendChild(wrap);
    return;
  }

  const items = monthItems(UI.billsMonth);
  const todo = items.filter((i) => !i.paid && !i.auto);
  const scheduled = items.filter((i) => !i.paid && i.auto);
  const done = items.filter((i) => i.paid);
  const toPay = items.filter((i) => !i.paid && i.rule.type === 'expense').reduce((s, i) => s + i.rule.amount, 0);
  const toReceive = items.filter((i) => !i.paid && i.rule.type === 'income').reduce((s, i) => s + i.rule.amount, 0);
  const late = items.filter((i) => i.overdue && !i.auto).length;

  wrap.appendChild(el(`
    <div class="grid-2">
      <div class="stat"><div class="label">Por pagar</div><div class="value">${formatKz(toPay)}</div></div>
      <div class="stat">
        <div class="label">${late ? 'Atrasadas' : toReceive ? 'Por receber' : 'Feitas'}</div>
        <div class="value ${late ? 'neg' : toReceive ? 'pos' : ''}">${late ? late : toReceive ? formatKz(toReceive) : `${done.length} de ${items.length}`}</div>
      </div>
    </div>`));

  const section = (title, list) => {
    if (!list.length) return;
    const card = el(`<div class="card"><p class="section-title">${title}</p></div>`);
    list.forEach((it) => card.appendChild(itemRow(it)));
    wrap.appendChild(card);
  };
  section('Por receber', todo.filter((i) => i.rule.type === 'income'));
  section('Por pagar', todo.filter((i) => i.rule.type !== 'income'));
  section('Agendados', scheduled);
  section('Concluídos', done);
  if (!items.length) {
    wrap.appendChild(el(`<div class="empty card">${emptyArtHtml('calendar')}<p class="display">Nada neste mês</p><p>Nada recorrente cai em ${monthLabel(UI.billsMonth)}.</p></div>`));
  }

  // Regras pausadas ou terminadas ficam acessíveis, sem poluir o mês.
  const inactive = STATE.recurring.filter((r) => r.active === false);
  if (inactive.length) {
    const card = el(`<div class="card"><p class="section-title">Pausadas</p></div>`);
    inactive.forEach((r) => card.appendChild(el(`
      <div class="list-item is-muted" data-action="open-recurring-form" data-id="${r.id}">
        ${catDotHtml(r.category, r.type, '', r.description)}
        <div class="list-item__body"><div class="list-item__title">${escapeHtml(r.description || r.category)}</div><div class="list-item__sub">${formatKz(r.amount)}</div></div>
      </div>`)));
    wrap.appendChild(card);
  }
  main.appendChild(wrap);
}

