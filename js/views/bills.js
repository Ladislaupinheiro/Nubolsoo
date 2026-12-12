/* =========================================================
   views/bills.js — Recorrentes (identidade "Noite expressiva").
   Resumo "Está tudo em dia?" (resposta + barras do que já foi feito), a linha do mês
   "Quando entra e quando sai?" e as listas: Por marcar, Automáticas, Feitas, Pausadas.
   Alimentado pelas regras recorrentes (core/recurring.js).
   ========================================================= */

import { MONTH_NAMES } from '../core/constants.js';
import { el, escapeHtml, qs } from '../core/dom.js';
import { currentMonthKey, daysInMonth, formatKz, localISO, monthLabel } from '../core/format.js';
import { iconCalendar, iconCheck, iconChevronRight, iconOver } from '../core/icons.js';
import { monthItems } from '../core/recurring.js';
import { STATE, UI } from '../core/state.js';
import { catDotHtml, emptyArtHtml, monthNavHtml } from '../ui/widgets.js';
import { wireTips } from '../ui/viz.js';

const day = (iso) => Number(iso.slice(8, 10));
const monthName = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const sum = (list) => list.reduce((s, i) => s + i.amount, 0);
const name = (rule) => rule.description || rule.category;
const FREQ = { weekly: 'semanal', yearly: 'anual' };

/** Ocorrências do mês com o valor real (o do movimento, se já foi marcado) e o estado de hoje. */
function itemsFor(mKey) {
  const today = localISO();
  return monthItems(mKey).map((i) => {
    const tx = i.paid ? STATE.transactions.find((t) => t.recurringId === i.rule.id && t.recurringDate === i.date) : null;
    return { ...i, amount: tx ? tx.amount : i.rule.amount, income: i.rule.type === 'income', today: i.date === today };
  });
}

/* ----------------------- Está tudo em dia? ----------------------- */
function summaryCard(mKey, items) {
  const now = currentMonthKey();
  const past = mKey < now, future = mKey > now;
  const out = items.filter((i) => !i.income), inc = items.filter((i) => i.income);
  const outLeft = out.filter((i) => !i.paid), incLeft = inc.filter((i) => !i.paid);
  const late = items.filter((i) => i.overdue && !i.auto);

  let title, answer;
  if (future) {
    title = `O que vem em ${monthName(mKey).toLowerCase()}?`;
    const parts = [];
    if (out.length) parts.push(`vais pagar <b>${formatKz(sum(out))}</b> em ${plural(out.length, 'conta', 'contas')}`);
    if (inc.length) parts.push(`receber <b>${formatKz(sum(inc))}</b>`);
    const text = parts.join(' e ');
    answer = `<p class="flow__answer flow__answer--info">${iconCalendar}<span>${text.charAt(0).toUpperCase()}${text.slice(1)}.</span></p>`;
  } else {
    title = past ? 'Ficou tudo em dia?' : 'Está tudo em dia?';
    if (late.length) {
      const what = late.length === 1
        ? `${escapeHtml(name(late[0].rule))} ${past ? 'ficou por marcar' : 'está atrasada'} (<b>${formatKz(late[0].amount)}</b>)`
        : `${late.length} ${past ? 'ficaram por marcar' : 'estão atrasadas'}: <b>${formatKz(sum(late))}</b>`;
      answer = `<p class="flow__answer flow__answer--bad">${iconOver}<span><b>Não.</b> ${what}.</span></p>`;
    } else if (outLeft.length || incLeft.length) {
      const bits = [];
      if (outLeft.length) bits.push(`faltam <b>${formatKz(sum(outLeft))}</b> em ${plural(outLeft.length, 'conta', 'contas')}`);
      if (incLeft.length) bits.push(`${outLeft.length ? 'e ' : ''}esperas receber <b>${formatKz(sum(incLeft))}</b>`);
      answer = `<p class="flow__answer flow__answer--info">${iconCalendar}<span><b>Até agora, sim.</b> Ainda ${bits.join(' ')}.</span></p>`;
    } else {
      answer = `<p class="flow__answer">${iconCheck}<span><b>Sim.</b> ${past ? 'Ficou' : 'Está'} tudo ${out.length ? 'pago' : 'recebido'}${out.length && inc.length ? ' e recebido' : ''}.</span></p>`;
    }
  }

  // Barras: quanto já foi feito (lima), o que está atrasado (vermelho) e o que falta (fundo).
  const bar = (label, list, verb) => {
    if (!list.length) return '';
    const total = sum(list) || 1;
    const done = sum(list.filter((i) => i.paid));
    const overdue = sum(list.filter((i) => i.overdue && !i.auto));
    return `
      <div class="flow__row">
        <div class="flow__top"><span>${label}</span><b>${formatKz(done)} <small>de ${formatKz(sum(list))}</small></b></div>
        <div class="flow__bar rc-bar" role="img" aria-label="${label}: ${verb} ${formatKz(done)} de ${formatKz(sum(list))}">
          <i class="flow__fill flow__fill--in" style="width:${(done / total) * 100}%"></i>
          ${overdue ? `<i class="flow__fill rc-bar__late" style="width:${(overdue / total) * 100}%"></i>` : ''}
        </div>
      </div>`;
  };
  const bars = future ? '' : `<div class="flow">${bar('Pagaste', out, 'pagaste')}${bar('Recebeste', inc, 'recebeste')}</div>`;

  return el(`
    <section class="card">
      <div class="card-head"><h2>${title}</h2></div>
      ${bars}
      ${answer}
    </section>`);
}

/* ----------------------- Quando entra e quando sai? ----------------------- */
/** Linha do mês: entradas por cima, saídas por baixo; cheio = feito, anel = por fazer, vermelho = atrasado. */
function timelineCard(mKey, items) {
  const dim = daysInMonth(mKey);
  const STEP = 16;
  const pos = (d) => ((d - 0.5) / dim) * 100;
  const lane = (list) => {
    const stack = {};
    const dots = list.map((i) => {
      const d = day(i.date);
      const k = stack[d] = (stack[d] || 0) + 1;
      const state = i.paid ? 'is-done' : i.overdue && !i.auto ? 'is-late' : '';
      const what = i.paid ? (i.income ? 'entrou' : 'paga') : i.overdue && !i.auto ? 'atrasada' : i.auto ? 'automática' : (i.income ? 'por receber' : 'por pagar');
      return `<i class="tl__dot ${i.income ? 'tl__dot--in' : ''} ${state}" style="left:${pos(d).toFixed(2)}%;--k:${k - 1}" data-tip="${escapeHtml(name(i.rule))} · dia ${d} · ${formatKz(i.amount)} · ${what}"></i>`;
    });
    return { html: dots.join(''), rows: Math.max(1, ...Object.values(stack)) };
  };
  const inc = lane(items.filter((i) => i.income));
  const out = lane(items.filter((i) => !i.income));
  const hasIn = items.some((i) => i.income);
  const today = localISO();
  const showToday = today.slice(0, 7) === mKey;
  const tDay = day(today);
  const aria = items.map((i) => `${name(i.rule)}, dia ${day(i.date)}`).join('; ');
  const anyLate = items.some((i) => i.overdue && !i.auto);

  // Uma frase útil: o que sai antes de o dinheiro entrar; senão, a maior conta.
  const outs = items.filter((i) => !i.income);
  let note = '';
  const firstIn = items.find((i) => i.income);
  if (firstIn && outs.length) {
    const before = outs.filter((i) => i.date < firstIn.date);
    note = before.length
      ? `Antes do dia ${day(firstIn.date)} (${escapeHtml(name(firstIn.rule))}) saem <b>${formatKz(sum(before))}</b> em ${plural(before.length, 'conta', 'contas')}.`
      : `${escapeHtml(name(firstIn.rule))} entra no dia ${day(firstIn.date)}, antes de todas as contas.`;
  } else if (outs.length) {
    const big = outs.reduce((a, b) => (b.amount > a.amount ? b : a));
    note = `A maior é ${escapeHtml(name(big.rule))}: <b>${formatKz(big.amount)}</b>, dia ${day(big.date)}.`;
  }

  const card = el(`
    <section class="card">
      <div class="card-head card-head--stack"><h2>Quando entra e quando sai?</h2>${note ? `<p class="card-head__sub">${note}</p>` : ''}</div>
      <div class="viz tl" data-viz role="img" aria-label="${escapeHtml(aria)}">
        ${showToday ? `<div class="tl__now"><div class="tl__today" style="left:${pos(tDay).toFixed(2)}%"></div></div>` : ''}
        ${hasIn ? `<span class="tl__lab" style="grid-row:1">Entra</span><div class="tl__lane tl__lane--in" style="height:${inc.rows * STEP + 6}px">${inc.html}</div>` : ''}
        <div class="tl__axis"></div>
        <span class="tl__lab" style="grid-row:3">Sai</span>
        <div class="tl__lane tl__lane--out" style="height:${out.rows * STEP + 6}px">${out.html}</div>
        <div class="tl__x">
          ${showToday && tDay <= 3 ? '' : '<span style="left:0">1</span>'}
          ${showToday ? `<span class="is-now" style="left:${pos(tDay).toFixed(2)}%">hoje</span>` : ''}
          ${showToday && tDay >= dim - 2 ? '' : `<span style="right:0">${dim}</span>`}
        </div>
      </div>
      <div class="tl__legend">
        ${items.some((i) => i.paid) ? '<span><i class="tl__key is-done"></i>feita</span>' : ''}
        ${items.some((i) => !i.paid && !(i.overdue && !i.auto)) ? '<span><i class="tl__key"></i>por fazer</span>' : ''}
        ${anyLate ? `<span class="tl__legend-bad">${iconOver}atrasada</span>` : ''}
      </div>
    </section>`);
  wireTips(qs('[data-viz]', card));
  return card;
}

/* ----------------------- Listas ----------------------- */
function amountHtml(i) {
  return `<b class="${i.income ? 'pos' : ''}">${i.income ? '+' : '−'}${formatKz(i.amount)}</b>`;
}

function itemRow(i) {
  const { rule, date, paid, auto, overdue, income } = i;
  const freq = FREQ[rule.frequency] ? ` · ${FREQ[rule.frequency]}` : '';
  let when = `dia ${day(date)}${freq}`;
  if (!paid && overdue && !auto) when = `<span class="rc-late">${iconOver}atrasada</span>`;
  else if (!paid && i.today) when = `<span class="rc-today">hoje</span>${freq}`;
  let action;
  if (paid) {
    action = `<button class="paid-tag" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}" aria-label="Desfazer: ${escapeHtml(name(rule))}">${iconCheck}${income ? 'entrou' : 'paga'}</button>`;
  } else if (auto) {
    action = '<span class="rc-auto">automática</span>';
  } else {
    action = `<button class="pay-btn" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}">${income ? 'Recebi' : 'Paguei'}</button>`;
  }
  return `
    <div class="rc-row${paid ? ' is-done' : ''}">
      ${catDotHtml(rule.category || 'Outros', rule.type, '', rule.description)}
      <div class="rc-row__body" data-action="open-recurring-form" data-id="${rule.id}" role="button" tabindex="0">
        <span class="rc-row__name">${escapeHtml(name(rule))}</span>
        <span class="rc-row__sub">${amountHtml(i)} · ${when}</span>
      </div>
      ${action}
    </div>`;
}

function listSection(title, list, sub) {
  if (!list.length) return null;
  const frag = document.createDocumentFragment();
  frag.appendChild(el(`<div class="section-head"><h2>${title} <span class="section-head__n">${list.length}</span></h2>${sub ? `<span class="section-head__sub">${sub}</span>` : ''}</div>`));
  frag.appendChild(el(`<div class="card rc-list">${list.map(itemRow).join('')}</div>`));
  return frag;
}

export function renderBills(main) {
  const wrap = el(`<div class="stack"></div>`);
  wrap.appendChild(el(monthNavHtml('bills-month-prev', 'bills-month-next', monthLabel(UI.billsMonth))));

  if (!STATE.recurring.length) {
    wrap.appendChild(el(`<div class="empty card">${emptyArtHtml('calendar')}<p class="display">Nada recorrente</p><p>Regista o salário, a renda, a internet… Cada mês só tocas em “Recebi” ou “Paguei”, sem escrever tudo de novo.</p></div>`));
    main.appendChild(wrap);
    return;
  }

  const mKey = UI.billsMonth;
  const items = itemsFor(mKey);
  if (items.length) {
    wrap.appendChild(summaryCard(mKey, items));
    wrap.appendChild(timelineCard(mKey, items));
    [
      listSection('Por marcar', items.filter((i) => !i.paid && !i.auto), 'toca quando acontecer'),
      listSection('Automáticas', items.filter((i) => !i.paid && i.auto), 'registam-se sozinhas'),
      listSection('Feitas', items.filter((i) => i.paid))
    ].forEach((s) => s && wrap.appendChild(s));
  } else {
    wrap.appendChild(el(`<div class="empty card">${emptyArtHtml('calendar')}<p class="display">Nada neste mês</p><p>Nenhuma recorrente cai em ${monthName(mKey).toLowerCase()}.</p></div>`));
  }

  // Regras pausadas ou terminadas ficam acessíveis, sem poluir o mês.
  const inactive = STATE.recurring.filter((r) => r.active === false);
  if (inactive.length) {
    wrap.appendChild(el(`<div class="section-head"><h2>Pausadas <span class="section-head__n">${inactive.length}</span></h2></div>`));
    wrap.appendChild(el(`
      <div class="card rc-list">
        ${inactive.map((r) => `
          <div class="rc-row is-paused" data-action="open-recurring-form" data-id="${r.id}" role="button" tabindex="0">
            ${catDotHtml(r.category, r.type, '', r.description)}
            <div class="rc-row__body">
              <span class="rc-row__name">${escapeHtml(name(r))}</span>
              <span class="rc-row__sub">${r.type === 'income' ? '+' : '−'}${formatKz(r.amount)} · ${r.endDate && r.endDate < localISO() ? 'terminou' : 'pausada'}</span>
            </div>
            ${iconChevronRight}
          </div>`).join('')}
      </div>`));
  }
  main.appendChild(wrap);
}
