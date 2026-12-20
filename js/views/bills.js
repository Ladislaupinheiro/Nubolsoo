/* =========================================================
   views/bills.js — Recorrentes: o equilíbrio entre o que entra e o que sai todos os meses.
   O mês: "Entra mais do que sai?" (com a linha de um mês normal, que abre todas as recorrentes) → Para marcar
   (Recebi/Paguei) → "O que vem aí?" → "Isto parece recorrente" → Pausadas. Se o dinheiro chega é no Início;
   o que mudou de valor está na página de cada recorrente.
   Uma recorrente (UI.recRule): estado e Recebi/Paguei, "entra/pagas a tempo?", os valores e, numa entrada,
   quanto dela já tem destino. Sem recorrentes: o que encontrei nos movimentos e ideias para começar.
   Os cálculos vivem em core/rec-insights.js.
   ========================================================= */

import { MONTH_NAMES, SUPPORT_CAT } from '../core/constants.js';
import { el, escapeHtml } from '../core/dom.js';
import { accountById } from '../core/finance-selectors.js';
import { formatKz, formatNum, shiftMonth, todayISO } from '../core/format.js';
import { iconCheck, iconChevronLeft, iconChevronRight, iconOver, iconPlus } from '../core/icons.js';
import {
  isIncome, isLive, monthBalance, monthlyValue, nextMonths, openItems, recItems, recurringSplit, ruleHistory, ruleName, ruleYearTotal, suggestions, usualAmount, valueChanges
} from '../core/rec-insights.js';
import { isAuto, ruleRhythm } from '../core/recurring.js';
import { STATE, UI } from '../core/state.js';
import { openSheet } from '../ui/sheet.js';
import { catDotHtml } from '../ui/widgets.js';
import { divergingColumnsHtml, inOutColumnsHtml, wireTips } from '../ui/viz.js';
import { plural, listText, head, answer, ask, more, monthName, monthLow as low, mon3, compact as short } from '../ui/text.js';

const day = (iso) => Number(iso.slice(8, 10));
const dateText = (iso) => `${day(iso)} de ${low(iso.slice(0, 7))}`;
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const signedKz = (v, income) => `${income ? '+' : '−'}${formatNum(v)}`;
const nameHtml = (rule) => escapeHtml(ruleName(rule));

/** "dia 25", "às sextas", "a 15 de março" — quando cai, numa linha curta. */
function whenShort(rule) {
  const [y, m, d] = rule.startDate.split('-').map(Number);
  if (rule.frequency === 'weekly') return ['aos domingos', 'às segundas', 'às terças', 'às quartas', 'às quintas', 'às sextas', 'aos sábados'][new Date(y, m - 1, d).getDay()];
  if (rule.frequency === 'yearly') return `a ${d} de ${MONTH_NAMES[m - 1].toLowerCase()}`;
  return `dia ${d}`;
}

/** Como pesa num mês normal, numa linha: "10.000 por semana", "120.000 por ano, em março", "média de 3 vezes"… */
function weightNote(rule, today) {
  const bits = [];
  if (rule.frequency === 'weekly') bits.push(`${formatNum(usualAmount(rule))} por semana`);
  else if (rule.frequency === 'yearly') bits.push(`${formatNum(usualAmount(rule))} por ano, em ${low(rule.startDate.slice(0, 7))}`);
  else bits.push(rule.variable ? 'o valor varia · pela média' : whenShort(rule));
  if (rule.endDate && rule.endDate.slice(0, 7) <= shiftMonth(today.slice(0, 7), 12)) bits.push(`até ${low(rule.endDate.slice(0, 7))}`);
  return bits.join(' · ');
}

const navHtml = (mKey, today) => `
  <div class="mv-nav">
    <button type="button" class="icon-btn" data-action="bills-month-prev" aria-label="Mês anterior">${iconChevronLeft}</button>
    <div class="mv-nav__label"><b>${monthName(mKey)}${mKey.slice(0, 4) !== today.slice(0, 4) ? ` ${mKey.slice(0, 4)}` : ''}</b><span>${mKey === today.slice(0, 7) ? `hoje é dia ${day(today)}` : mKey < today.slice(0, 7) ? 'já passou' : 'ainda não chegou'}</span></div>
    <button type="button" class="icon-btn" data-action="bills-month-next" aria-label="Mês seguinte">${iconChevronRight}</button>
  </div>`;

/* ======================= Entra mais do que sai? ======================= */

function balanceCard(mKey, items, today) {
  const cur = today.slice(0, 7);
  const past = mKey < cur, future = mKey > cur;
  const b = monthBalance(items);
  const max = Math.max(b.inTotal, b.outTotal) || 1;
  const late = items.filter((i) => i.late);
  const title = balanceTitle(mKey, today);

  // Barras na mesma escala: o comprimento compara o que entra com o que sai.
  const bar = (list, total, kind) => {
    const done = list.filter((i) => i.paid).reduce((s, i) => s + i.amount, 0);
    const lateV = list.filter((i) => i.late).reduce((s, i) => s + i.amount, 0);
    const rest = Math.max(0, total - done - lateV);
    const parts = [
      done ? `<i class="${kind === 'in' ? 'rc-seg rc-seg--in' : 'rc-seg rc-seg--out'}" style="flex:${done} 1 0"></i>` : '',
      lateV ? `<i class="rc-seg rc-seg--late" style="flex:${lateV} 1 0"></i>` : '',
      rest ? `<i class="${kind === 'in' ? 'rc-seg rc-seg--in-rest' : 'rc-seg rc-seg--out-rest'}" style="flex:${rest} 1 0"></i>` : ''
    ].join('');
    return `<span class="rc-bar" style="width:${((total / max) * 100).toFixed(1)}%">${parts}</span>`;
  };
  const ins = items.filter((i) => i.income), outs = items.filter((i) => !i.income);
  const row = (label, list, total, doneV, kind) => `
    <div class="rc-bal__row">
      <div class="rc-bal__top"><b>${label}</b><span><b>${formatNum(doneV)}</b> de ${formatNum(total)}</span></div>
      <div class="rc-bal__track" role="img" aria-label="${label}: ${formatKz(doneV)} de ${formatKz(total)}">
        ${total ? bar(list, total, kind) : '<span class="rc-bal__none">nenhuma</span>'}
        ${kind === 'out' && b.net > 0 && b.outTotal / max < 0.75 ? `<span class="rc-bal__left">sobra ${formatNum(b.net)}</span>` : ''}
      </div>
    </div>`;

  // A resposta: sim/não e quanto sobra; depois, o que falta receber e pagar, e o que está atrasado.
  const kz = formatKz(Math.abs(b.net));
  let a, more = [];
  if (!b.inTotal) {
    a = 'Ainda não tens entradas recorrentes.';
    more.push('Junta o salário (ou o que recebes todos os meses) para veres quanto sobra.');
  } else {
    const yes = b.net >= 0;
    a = future ? (yes ? `Vão sobrar ${kz}.` : `Vão faltar ${kz}.`)
      : past ? (yes ? `Sim, sobrou ${kz}.` : `Não: faltou ${kz}.`)
      : (yes ? `Sim, sobram ${kz}.` : `Não: faltam ${kz}.`);
    more.push(future ? `Entram ${formatKz(b.inTotal)} e saem ${formatKz(b.outTotal)}.`
      : past ? `Entrou ${formatKz(b.inTotal)} e saiu ${formatKz(b.outTotal)}.` : `Entram ${formatKz(b.inTotal)} e saem ${formatKz(b.outTotal)}.`);
    const inLeft = ins.filter((i) => !i.paid), outLeft = outs.filter((i) => !i.paid);
    if (!past && !future && (inLeft.length || outLeft.length)) {
      const bits = [];
      if (inLeft.length) bits.push(`receber ${formatKz(inLeft.reduce((s, i) => s + i.amount, 0))}`);
      if (outLeft.length) bits.push(`pagar ${formatKz(outLeft.reduce((s, i) => s + i.amount, 0))}`);
      more.push(`Ainda falta ${bits.join(' e ')}.`);
    } else if (!past && !future) more.push('Está tudo recebido e pago.');
    if (late.length) {
      more.push(late.length === 1
        ? `${nameHtml(late[0].rule)} ${past ? 'ficou por marcar' : late[0].income ? 'ainda não entrou' : 'está em atraso'}.`
        : `${late.length} ${past ? 'ficaram por marcar' : 'estão em atraso'}.`);
    }
  }

  return el(`
    <section class="card rc-bal" aria-label="${title}">
      ${ask(`Só com as recorrentes de ${low(mKey)}`, a, more.join(' '))}
      ${row('Entra', ins, b.inTotal, b.inDone, 'in')}
      ${row('Sai', outs, b.outTotal, b.outDone, 'out')}
      <div class="rc-legend">
        <span><i class="rc-key rc-seg--in"></i>${past || !future ? 'recebido' : 'entra'}</span>
        <span><i class="rc-key rc-seg--out"></i>pago</span>
        ${late.length ? '<span><i class="rc-key rc-seg--late"></i>em atraso</span>' : ''}
        ${future || items.some((i) => !i.paid && !i.late) ? '<span><i class="rc-key rc-seg--out-rest"></i>ainda não</span>' : ''}
      </div>
    </section>`);
}

/** A pergunta do equilíbrio, conforme o mês já passou, é este ou ainda vem. */
const balanceTitle = (mKey, today) => (mKey > today.slice(0, 7) ? `O que entra e sai em ${low(mKey)}?` : mKey < today.slice(0, 7) ? 'Entrou mais do que saiu?' : 'Entra mais do que sai?');

/* ======================= Uma linha para marcar ======================= */


/** O dia em que o movimento ligado a uma ocorrência marcada foi registado (pode ser depois de hoje: ainda não aconteceu). */
const settledOn = (i) => { const t = STATE.transactions.find((x) => x.recurringId === i.rule.id && x.recurringDate === i.date); return t ? t.date : i.date; };
const notYet = (i) => i.paid && settledOn(i) > todayISO();

function itemRow(i) {
  const { rule, date, paid, auto, income } = i;
  let when = `${rule.frequency === 'weekly' ? `${whenShort(rule).replace(/^(às|aos) /, '').replace(/s$/, '')}, ` : ''}dia ${day(date)}`;
  const old = i.late && date.slice(0, 7) < todayISO().slice(0, 7) ? ` desde dia ${day(date)}` : '';
  if (!paid && i.late) when = `<span class="rc-late">${iconOver}${income ? 'ainda não entrou' : 'em atraso'}${old}</span>`;
  else if (!paid && i.isToday) when = '<span class="rc-today">hoje</span>';
  const acc = STATE.accounts.length > 1 && rule.accountId ? accountById(rule.accountId) : null;
  if (acc && !paid && !i.late) when += ` · ${escapeHtml(acc.name)}`;
  if (rule.variable && !paid) when += ' · o valor varia';
  let action;
  if (paid) action = `<button type="button" class="paid-tag" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}" aria-label="Desfazer: ${nameHtml(rule)}">${iconCheck}${notYet(i) ? 'agendada' : income ? 'entrou' : 'paga'}</button>`;
  else if (auto && !i.late) action = '<span class="rc-auto">automática</span>';
  else action = `<button type="button" class="${income ? 'pay-btn' : 'pay-btn pay-btn--out'}" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}">${income ? 'Recebi' : 'Paguei'}</button>`;
  return `
    <div class="rc-row${paid ? ' is-done' : ''}">
      <button type="button" class="rc-row__main" data-action="rec-open" data-id="${rule.id}">
        ${catDotHtml(rule.category || 'Outros', rule.type, '', rule.description)}
        <span class="rc-row__body">
          <span class="rc-row__name">${nameHtml(rule)}</span>
          <span class="rc-row__sub"><b class="${income ? 'pos' : ''}">${rule.variable && !paid ? '≈ ' : ''}${signedKz(i.amount, income)}</b> · ${when}</span>
        </span>
      </button>
      ${action}
    </div>`;
}

/* ======================= O que falta este mês? ======================= */

function todoCard(mKey, items, today) {
  const cur = today.slice(0, 7);
  const past = mKey < cur, future = mKey > cur;
  const open = items.filter((i) => !i.paid).sort((a, b) => (b.late - a.late) || a.date.localeCompare(b.date));
  const done = items.filter((i) => i.paid);
  const inLeft = open.filter((i) => i.income).reduce((s, i) => s + i.amount, 0);
  const outLeft = open.filter((i) => !i.income).reduce((s, i) => s + i.amount, 0);
  const late = open.filter((i) => i.late).length;
  const title = past ? (mKey === UI.billsMonth ? 'O que ficou por marcar?' : `O que ficou por marcar em ${low(mKey)}?`) : future ? `O que vem em ${low(mKey)}?` : 'O que falta este mês?';
  const money = [inLeft ? `receber ${formatKz(inLeft)}` : '', outLeft ? `pagar ${formatKz(outLeft)}` : ''].filter(Boolean).join(' e ');
  let text;
  if (future) text = `${plural(items.length, 'recorrente', 'recorrentes')}: ${money}.`;
  else if (!open.length) {
    // A frase acompanha o estado: o que ainda vai acontecer (marcado para mais tarde) diz-se; senão, só o que há (entradas, saídas ou ambas).
    const later = done.filter(notYet).sort((a, b) => settledOn(a).localeCompare(settledOn(b)));
    const hasIn = done.some((i) => i.income), hasOut = done.some((i) => !i.income);
    const all = hasIn && hasOut ? 'recebido e pago' : hasIn ? 'recebido' : 'pago';
    if (past) text = 'Ficou tudo marcado.';
    else if (!later.length) text = `Está tudo ${all}.`;
    else {
      const first = later[0], d = settledOn(first);
      text = later.length === 1
        ? `Tudo marcado. No dia ${day(d)} ${first.income ? 'entra' : 'sai'}: ${nameHtml(first.rule)}, ${formatKz(first.amount)}.`
        : `Tudo marcado. Ainda chegam ${later.length} datas: a próxima é ${nameHtml(first.rule)}, no dia ${day(d)}.`;
    }
  }
  else text = `${past ? `Ficaram ${open.length}` : `Faltam ${open.length}`}: ${money}.${late && !past ? ` ${late} em atraso.` : ''}`;
  // O que já aconteceu (registado até hoje) conta como entrou/saiu; o registado para mais tarde fica à parte, como agendado.
  const sum = (l) => l.reduce((s, i) => s + i.amount, 0);
  const doneIn = sum(done.filter((i) => i.income && !notYet(i)));
  const doneOut = sum(done.filter((i) => !i.income && !notYet(i)));
  const laterIn = sum(done.filter((i) => i.income && notYet(i)));
  const laterOut = sum(done.filter((i) => !i.income && notYet(i)));
  const doneRow = done.length ? `
    <button type="button" class="rc-row rc-done" data-action="rec-done-toggle" aria-expanded="${UI.recDoneOpen}">
      <span class="rc-done__ico">${iconCheck}</span>
      <span class="rc-row__body">
        <span class="rc-row__name">${plural(done.length, 'já marcada', 'já marcadas')}</span>
        <span class="rc-row__sub">${[doneIn ? `entrou ${formatNum(doneIn)}` : '', doneOut ? `saiu ${formatNum(doneOut)}` : '', laterIn ? `agendado a entrar ${formatNum(laterIn)}` : '', laterOut ? `agendado a sair ${formatNum(laterOut)}` : ''].filter(Boolean).join(' · ')}</span>
      </span>
      <span class="rc-done__chev${UI.recDoneOpen ? ' is-open' : ''}">${iconChevronRight}</span>
    </button>
    ${UI.recDoneOpen ? done.map(itemRow).join('') : ''}` : '';
  return el(`
    <section class="card" aria-label="${title}">
      ${ask(title, text)}
      <div class="rc-list">${open.map(itemRow).join('')}${doneRow}</div>
      ${future || mKey !== UI.billsMonth ? '' : more(balanceTitle(mKey, today), 'data-action="rec-balance"')}
    </section>`);
}

/** O equilíbrio do mês (folha): o que entra e o que sai, com o que já foi marcado. */
export function openBalanceSheet() {
  const today = todayISO();
  const mKey = UI.billsMonth;
  const items = recItems(mKey, today);
  if (!items.length) return;
  const card = balanceCard(mKey, items, today);
  card.classList.add('card--flat');
  const body = el('<div class="stack"></div>');
  body.appendChild(card);
  openSheet(balanceTitle(mKey, today), body);
}

/* ======================= Todos os meses, quanto fica livre? ======================= */

function freeCard(today) {
  const sp = recurringSplit(today);
  if (!sp.ins.length && !sp.outs.length) return null;
  const text = !sp.ins.length ? `Saem ${formatKz(sp.outTotal)} por mês e ainda não há entradas.`
    : sp.free >= 0 ? `Ficam ${formatKz(sp.free)} livres depois das recorrentes.` : `Faltam ${formatKz(-sp.free)} por mês.`;
  const row = (label, n, v, income) => `
    <button type="button" class="in-line" data-action="rec-all"><span>${label} · ${plural(n, 'recorrente', 'recorrentes')}</span><b class="${income ? 't-pos' : ''}">${income ? '+' : ''}${formatNum(v)}</b>${iconChevronRight}</button>`;
  return el(`
    <section class="card" aria-label="Todos os meses, quanto fica livre">
      ${ask('Todos os meses, quanto fica livre?', text)}
      <div class="in-lines">
        ${sp.ins.length ? row('Entram', sp.ins.length, sp.inTotal, true) : ''}
        ${sp.outs.length ? row('Saem', sp.outs.length, sp.outTotal, false) : ''}
      </div>
      ${!sp.ins.length ? '<button type="button" class="btn btn-block rc-soft" data-action="rec-idea" data-name="Salário" data-type="income">Juntar o salário</button>' : ''}
    </section>`);
}

/* ======================= Todas as recorrentes (um mês normal) ======================= */

/** Folha com todas as recorrentes ativas e quanto pesa cada uma num mês normal (aberta a partir do primeiro cartão). */
export function openAllRulesSheet() {
  const today = todayISO();
  const sp = recurringSplit(today);
  if (!sp.ins.length && !sp.outs.length) return;
  const max = Math.max(sp.inTotal, sp.outTotal) || 1;
  const inBar = sp.ins.map((x) => `<i class="rc-seg rc-seg--in" style="flex:${x.value} 1 0"></i>`).join('');
  const outBar = `<i class="rc-seg rc-seg--out" style="flex:${sp.outTotal} 1 0"></i>${sp.free > 0 ? `<i class="rc-seg rc-seg--free" style="flex:${sp.free} 1 0"></i>` : ''}`;
  const row = (x, income) => `
    <button type="button" class="an-list__row rc-wrow" data-action="rec-open" data-id="${x.rule.id}" data-close-sheet>
      <span><b>${nameHtml(x.rule)}</b><small>${weightNote(x.rule, today)}</small></span>
      <b class="${income ? 'pos' : ''}">${signedKz(x.value, income)}</b>
    </button>`;
  let text;
  if (!sp.ins.length) text = `Saem <b>${formatKz(sp.outTotal)}</b> por mês e ainda não tens entradas recorrentes. Junta o salário para veres quanto fica livre.`;
  else if (sp.free < 0) text = `O que sai todos os meses é mais do que o que entra: <b>faltam ${formatKz(-sp.free)} por mês</b>.`;
  else {
    const top = sp.outs[0];
    text = `Do que entra todos os meses, <b>${sp.share}% já tem destino</b>. Ficam livres <b>${formatKz(sp.free)}</b>: é com isso que contas para o dia a dia e para guardar.`;
    if (top && pct(top.value, sp.inTotal) >= 30) text += ` ${nameHtml(top.rule)} sozinha leva ${pct(top.value, sp.inTotal)}%.`;
  }
  openSheet('Um mês normal', el(`
    <div class="stack">
      <p class="t-foot">As semanais vezes 4,3; as anuais a dividir por 12.</p>
      <div class="rc-split" role="img" aria-label="Entram ${formatKz(sp.inTotal)} por mês; saem ${formatKz(sp.outTotal)}${sp.free > 0 ? `; ficam livres ${formatKz(sp.free)}` : ''}">
        <span class="rc-split__lab">Entra</span><span class="rc-bar" style="width:${((sp.inTotal / max) * 100).toFixed(1)}%">${inBar || ''}</span>
        <span class="rc-split__lab">Sai</span><span class="rc-bar" style="width:${(((sp.outTotal + Math.max(0, sp.free)) / max) * 100).toFixed(1)}%">${outBar}</span>
      </div>
      ${sp.ins.length && sp.outs.length ? `<div class="rc-split__foot"><span>${sp.share}% já tem destino</span>${sp.free > 0 ? `<span class="rc-pos">livre ${formatNum(sp.free)}</span>` : `<span class="rc-neg">faltam ${formatNum(-sp.free)}</span>`}</div>` : ''}
      <div class="an-list">
        ${sp.ins.length ? `<p class="rc-group">Entra · ${formatNum(sp.inTotal)}</p>${sp.ins.map((x) => row(x, true)).join('')}` : ''}
        ${sp.outs.length ? `<p class="rc-group">Sai · ${formatNum(sp.outTotal)}</p>${sp.outs.map((x) => row(x, false)).join('')}` : ''}
      </div>
      ${answer(text, sp.free < 0)}
    </div>`));
}

/* ======================= O que vem aí? ======================= */

/** Os próximos 6 meses: o mês mais apertado, o que acaba e quanto guardar para a maior anual. null se nada. */
function nextParts(today) {
  const nx = nextMonths(6, today);
  if (!nx.months.some((m) => m.in || m.out)) return null;
  const t = nx.tight;
  const rows = nx.months.map((m) => ({
    label: mon3(m.key), in: m.in, out: m.out, yearly: m.yearly, net: m.net, current: m === t && (m.yearly > 0 || nx.months.some((x) => x.net !== m.net)),
    tip: `${monthName(m.key)}: entram ${formatKz(m.in)}, saem ${formatKz(m.out)}${m.yearly ? ` (${m.yearlyItems.map((y) => nameHtml(y.rule)).join(', ')})` : ''}; sobram ${formatKz(m.net)}`
  }));
  const bits = [];
  const yi = t.yearlyItems.length ? t.yearlyItems.reduce((a, b) => (b.amount > a.amount ? b : a)) : null;
  if (yi) bits.push(`${monthName(t.key)} é o mais apertado: sai ${nameHtml(yi.rule)} (${formatKz(yi.amount)}) e ${t.net >= 0 ? `sobram ${formatKz(t.net)}` : `faltam ${formatKz(-t.net)}`}.`);
  else if (t.net < 0) bits.push(`Em ${low(t.key)} sai mais do que entra: faltam ${formatKz(-t.net)}.`);
  nx.ends.forEach((e) => bits.push(`Em ${low(e.from)} acaba ${nameHtml(e.rule)}: passam a entrar menos ${formatKz(e.value)} por mês.`));
  // Guardar para a maior anual que vem: um tanto por mês até lá.
  const big = nx.months.flatMap((m) => m.yearlyItems).sort((a, b) => b.amount - a.amount)[0];
  let save = '', tip = '';
  if (big) {
    const n = Math.max(1, (Number(big.date.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(big.date.slice(5, 7)) - Number(today.slice(5, 7)));
    const per = Math.ceil(big.amount / n / 1000) * 1000;
    tip = `Guardando ${formatKz(per)} por mês até lá, ${low(big.date.slice(0, 7))} fica igual aos outros.`;
    save = `<button type="button" class="btn btn-block rc-soft" data-action="rec-goal" data-name="${nameHtml(big.rule)}" data-amount="${big.amount}" data-date="${big.date}" data-close-sheet>Criar uma meta para isso</button>`;
  }
  if (!bits.length) {
    const now = monthBalance(recItems(today.slice(0, 7), today));
    const first = nx.months[0], same = nx.months.every((m) => m.in === first.in && m.out === first.out);
    const lo = Math.min(...nx.months.map((m) => m.net)), hi = Math.max(...nx.months.map((m) => m.net));
    bits.push(same && first.in === now.inTotal && first.out === now.outTotal ? 'Os próximos meses são iguais a este.'
      : lo === hi ? `Em cada um dos próximos meses sobram ${formatKz(lo)}.` : `Conforme o mês, sobram entre ${formatKz(lo)} e ${formatKz(hi)}.`);
  }
  return { nx, rows, answerText: bits[0], more: bits.slice(1).join(' '), tip, save };
}

function nextCard(today) {
  const x = nextParts(today);
  if (!x) return null;
  return el(`
    <section class="card" aria-label="O que vem aí">
      ${ask('O que vem aí?', x.answerText, [x.more, x.tip].filter(Boolean).join(' '))}
      ${more('Ver os próximos 6 meses', 'data-action="rec-next"')}
      ${x.save}
    </section>`);
}

/** Os próximos 6 meses (folha): entra por cima, sai por baixo, e o que sobra em cada mês. */
export function openNextSheet() {
  const x = nextParts(todayISO());
  if (!x) return;
  const body = el(`
    <div class="stack">
      <div><p class="card__a">${x.answerText}</p>${x.more || x.tip ? `<p class="card__b">${[x.more, x.tip].filter(Boolean).join(' ')}</p>` : ''}</div>
      <div>
        ${inOutColumnsHtml(x.rows, short)}
        <div class="rc-legend">
          <span><i class="rc-key rc-seg--in"></i>entra</span>
          <span><i class="rc-key rc-key--out"></i>sai</span>
          ${x.nx.months.some((m) => m.yearly) ? '<span><i class="rc-key rc-key--yr"></i>anual</span>' : ''}
          <span>número: o que sobra</span>
        </div>
      </div>
      ${x.save}
    </div>`);
  openSheet('Os próximos 6 meses', body);
  wireTips(body.querySelector('[data-viz]'));
}

/* ======================= Isto parece recorrente ======================= */

function suggestRows(list) {
  return list.map((s) => {
    const income = s.type === 'income';
    const months = s.months.slice(-3).map(mon3);
    return `
      <div class="an-list__row rc-sug">
        <span class="rc-sug__ico ${income ? 'rc-pos' : ''}">${income ? '↑' : '↓'}</span>
        <span><b>${escapeHtml(s.name)}</b><small><b class="${income ? 'pos' : ''}">${signedKz(s.amount, income)}</b> · ${s.months.length > 3 ? `há ${s.months.length} meses` : listText(months)} · dia ${s.day}</small></span>
        <button type="button" class="rc-use" data-action="rec-suggest-add" data-key="${escapeHtml(s.key)}">Juntar</button>
        <button type="button" class="rc-x" data-action="rec-suggest-no" data-key="${escapeHtml(s.key)}" aria-label="Não é recorrente: ${escapeHtml(s.name)}">×</button>
      </div>`;
  }).join('');
}

function suggestCard(today) {
  const list = suggestions(today);
  if (!list.length) return null;
  return el(`
    <section class="card" aria-label="Parece repetir-se">
      ${ask('Parece repetir-se', list.length === 1 ? 'Isto aparece todos os meses e ainda não está aqui.' : `${list.length} coisas aparecem todos os meses e ainda não estão aqui.`)}
      <div class="an-list">${suggestRows(list.slice(0, 3))}</div>
    </section>`);
}

/* ======================= Pausadas ======================= */

function pausedSection(today) {
  const list = STATE.recurring.filter((r) => !isLive(r, today));
  if (!list.length) return null;
  const frag = document.createDocumentFragment();
  frag.appendChild(el(`<div class="section-head"><h2>Pausadas <span class="section-head__n">${list.length}</span></h2></div>`));
  frag.appendChild(el(`
    <div class="card rc-list">
      ${list.map((r) => `
        <button type="button" class="rc-row is-paused" data-action="rec-open" data-id="${r.id}">
          ${catDotHtml(r.category, r.type, '', r.description)}
          <span class="rc-row__body">
            <span class="rc-row__name">${nameHtml(r)}</span>
            <span class="rc-row__sub">${signedKz(r.amount, isIncome(r))} · ${r.endDate && r.endDate < today ? `terminou em ${low(r.endDate.slice(0, 7))}` : 'pausada'}</span>
          </span>
          ${iconChevronRight}
        </button>`).join('')}
    </div>`));
  return frag;
}

/* ======================= Sem recorrentes ======================= */

/** As 5 mais comuns; o resto começa em "Outra". */
const IDEAS = [['Salário', 'income'], ['Renda', 'expense'], ['Luz', 'expense'], ['Internet', 'expense'], ['Propinas', 'expense']];

function renderEmpty(wrap, today) {
  const found = suggestions(today);
  const chips = `
    <div class="rc-ideas">
      ${IDEAS.map(([name, type]) => `<button type="button" class="chip" data-action="rec-idea" data-name="${name}" data-type="${type}"><i class="${type === 'income' ? 'rc-idea-dot rc-idea-dot--in' : 'rc-idea-dot'}"></i>${name}</button>`).join('')}
      <button type="button" class="chip" data-action="open-recurring-form">${iconPlus} Outra</button>
    </div>`;
  wrap.appendChild(el(`
    <section class="card rc-intro" data-first-use>
      <h2>O que entra e sai todos os meses?</h2>
      <p>Junta uma vez. Depois, cada mês, é só tocar em “Recebi” ou “Paguei”.</p>
      ${found.length ? '' : chips}
    </section>`));
  if (found.length) {
    wrap.appendChild(el(`
      <section class="card" aria-label="Encontrei nos teus movimentos">
        ${ask('Encontrei nos teus movimentos', found.length === 1 ? 'Isto aparece todos os meses.' : `${found.length} coisas aparecem todos os meses.`)}
        <div class="an-list">${suggestRows(found.slice(0, 5))}</div>
      </section>`));
    wrap.appendChild(el(`<section class="card" aria-label="Outras ideias"><p class="card__q">Ou começa por uma destas</p>${chips}</section>`));
  }
}

/* ======================= O ecrã ======================= */

export function renderBills(main) {
  const today = todayISO();
  if (UI.recRule) {
    const rule = STATE.recurring.find((r) => r.id === UI.recRule);
    if (rule) { renderRule(main, rule, today); return; }
    UI.recRule = null;
  }
  const wrap = el('<div class="stack rc"></div>');
  main.appendChild(wrap);
  if (!STATE.recurring.length) { renderEmpty(wrap, today); return; }

  const cur = today.slice(0, 7);
  const mKey = UI.billsMonth;
  wrap.appendChild(el(navHtml(mKey, today)));
  // Primeiro o que pede ação (marcar); depois quanto fica livre num mês normal e o que vem aí.
  const items = recItems(mKey, today);
  // No mês atual, também o que ficou por marcar no mês passado: continua por pagar (o Início e a previsão contam-no).
  const before = mKey === cur ? openItems(today).filter((i) => i.date.slice(0, 7) < cur) : [];
  if (before.length) wrap.appendChild(todoCard(shiftMonth(cur, -1), before, today));
  if (items.length) wrap.appendChild(todoCard(mKey, items, today));
  else wrap.appendChild(el(`<section class="card">${ask(`O que vem em ${low(mKey)}?`, 'Nenhuma recorrente cai neste mês.')}</section>`));
  const free = freeCard(today);
  if (free) wrap.appendChild(free);
  if (mKey === cur) {
    [nextCard(today), suggestCard(today)].forEach((c) => c && wrap.appendChild(c));
  }
  const paused = pausedSection(today);
  if (paused) wrap.appendChild(paused);
  wrap.appendChild(el(`<button type="button" class="btn btn-block rc-soft" data-action="open-recurring-form">${iconPlus} Nova recorrente</button>`));
}

/* ======================= Uma recorrente ======================= */

function renderRule(main, rule, today) {
  const wrap = el('<div class="stack rc an"></div>');
  main.appendChild(wrap);
  const income = isIncome(rule);
  const live = isLive(rule, today);
  const cur = today.slice(0, 7);
  const hist = ruleHistory(rule, today);
  const acc = rule.accountId ? accountById(rule.accountId) : null;
  const rhythm = ruleRhythm(rule);
  const kicker = [rhythm.charAt(0).toUpperCase() + rhythm.slice(1), acc ? `${income ? 'para o' : 'do'} ${escapeHtml(acc.name)}` : '', isAuto(rule) ? 'regista-se sozinha' : income ? 'marcas quando entra' : 'marcas quando pagas'].filter(Boolean).join(' · ');

  // Estado: primeiro a vez deste mês (atrasada ou por chegar), depois a mais recente que ficou por marcar.
  const open = hist.filter((h) => !h.tx);
  const pending = open.find((h) => h.date.slice(0, 7) === cur) || open[open.length - 1];
  let status = '', bad = false;
  if (!live) status = rule.endDate && rule.endDate < today ? `Terminou a ${dateText(rule.endDate)}` : 'Pausada: não aparece nos meses';
  else if (pending && pending.state === 'missed') { bad = !income; status = income ? `Ainda não entrou (era dia ${day(pending.date)})` : `Atrasada desde ${dateText(pending.date)}`; }
  else if (pending) {
    const n = Math.round((Date.parse(pending.date) - Date.parse(today)) / 864e5);
    status = n === 0 ? `${income ? 'Entra' : 'Paga-se'} hoje` : `${income ? 'Entra' : 'Paga-se'} daqui a ${plural(n, 'dia', 'dias')}, a ${dateText(pending.date)}`;
  }
  // Uma automática regista-se sozinha; só pede um toque se apagaste o movimento que ela criou.
  const canMark = live && pending && (pending.state === 'missed' || !isAuto(rule));
  const off = live ? (rule.skipped || []).filter((d) => d.slice(0, 7) === cur && !hist.some((h) => h.date === d)).sort().pop() : '';
  const markLabel = pending && pending.date > today ? (income ? `Já entrou: Recebi` : `Já paguei`) : `${income ? 'Recebi' : 'Paguei'} ${formatKz(usualAmount(rule))}`;

  const sp = recurringSplit(today);
  const mv = monthlyValue(rule);
  const tile2 = income
    ? (sp.outTotal > 0 ? `<div><span>Paga o que sai</span><b>${(Math.round((mv / sp.outTotal) * 10) / 10).toLocaleString('pt-PT')} vezes</b></div>` : '')
    : (sp.inTotal > 0 ? `<div><span>Do que entra</span><b>${pct(mv, sp.inTotal)}%</b></div>` : '');
  wrap.appendChild(el(`
    <section class="card" aria-label="${nameHtml(rule)}">
      <p class="an-kicker">${kicker}</p>
      <p class="an-big ${income ? 'rc-pos' : ''}"><span>${income ? '+Kz' : 'Kz'}</span> ${formatNum(usualAmount(rule))}${rule.variable ? '<small class="rc-approx"> em média</small>' : ''}</p>
      ${status ? `<p class="rc-status${bad ? ' is-bad' : ''}">${bad ? iconOver : ''}${status}</p>` : ''}
      ${canMark ? `<button type="button" class="btn btn-accent btn-block" data-action="pay-occurrence" data-id="${rule.id}" data-date="${pending.date}">${markLabel}</button>
      <button type="button" class="btn btn-ghost btn-block" data-action="rec-skip" data-id="${rule.id}" data-date="${pending.date}">Esta vez não ${income ? 'entra' : 'pago'}</button>` : ''}
      ${off ? `<p class="card__b">A vez de ${dateText(off)} não conta.</p>
      <button type="button" class="btn btn-ghost btn-block" data-action="rec-skip" data-undo="1" data-id="${rule.id}" data-date="${off}">Afinal conta</button>` : ''}
      <div class="mv-tiles an-tiles${tile2 ? ' an-tiles--3' : ''}">
        <div><span>Em ${cur.slice(0, 4)}</span><b>${short(ruleYearTotal(rule, cur.slice(0, 4)))}</b></div>
        ${tile2}
        <div><span>Desde</span><b>${mon3(rule.startDate.slice(0, 7))} ${rule.startDate.slice(0, 4)}</b></div>
      </div>
    </section>`));

  // A tempo? — cada vez, com os dias de diferença.
  const seen = hist.filter((h) => h.state !== 'open');
  if (seen.length >= 2) {
    const label = (h) => (rule.frequency === 'monthly' ? mon3(h.date.slice(0, 7)) : rule.frequency === 'yearly' ? h.date.slice(0, 4) : `${day(h.date)}/${Number(h.date.slice(5, 7))}`);
    const cells = hist.map((h) => {
      const mark = h.state === 'ok' ? iconCheck : h.state === 'late' ? `+${h.delay}` : h.state === 'missed' ? '!' : day(h.date);
      const cls = h.state === 'ok' ? 'rc-cell rc-cell--ok' : h.state === 'late' ? 'rc-cell rc-cell--late' : h.state === 'missed' ? 'rc-cell rc-cell--missed' : 'rc-cell';
      const tip = `${label(h)}: ${h.state === 'ok' ? (income ? 'entrou no dia' : 'paga no dia') : h.state === 'late' ? `${plural(h.delay, 'dia', 'dias')} depois` : h.state === 'missed' ? 'não foi marcada' : 'ainda não chegou'}`;
      return `<span class="${cls}" title="${tip}" aria-label="${tip}"><small>${label(h)}</small><b>${mark}</b></span>`;
    }).join('');
    const paid = seen.filter((h) => h.tx);
    const lateL = paid.filter((h) => h.delay > 0);
    const missed = seen.filter((h) => h.state === 'missed');
    let text = `${income ? 'Entrou' : 'Pagaste'} <b>${plural(paid.length, 'vez', 'vezes')}</b> de ${seen.length}`;
    text += lateL.length ? `; ${lateL.length === 1 ? '1 vez' : `${lateL.length} vezes`} ${lateL.length === 1 ? `${plural(lateL[0].delay, 'dia', 'dias')}` : `até ${plural(Math.max(...lateL.map((h) => h.delay)), 'dia', 'dias')}`} depois.` : ', sempre no dia.';
    if (missed.length) text += ` ${plural(missed.length, 'vez ficou', 'vezes ficaram')} por marcar.`;
    if (rule.frequency === 'monthly' && lateL.length >= 3) {
      const typical = Math.round(lateL.reduce((s, h) => s + day(h.tx.date), 0) / lateL.length);
      if (income) {
        const outsBefore = STATE.recurring.filter((r) => isLive(r, today) && !isIncome(r) && r.frequency === 'monthly' && day(r.startDate) >= day(rule.startDate) && day(r.startDate) < typical);
        text += outsBefore.length ? ` Nesses meses, ${escapeHtml(listText(outsBefore.map(ruleName)))} sai antes de ${nameHtml(rule)} entrar.` : ` Conta com ele perto do dia ${typical}.`;
      } else text += ` Costumas pagar perto do dia ${typical}: podes mudar a data para não aparecer como atrasada.`;
    }
    wrap.appendChild(el(`
      <section class="card" aria-label="${income ? 'Entra a tempo' : 'Pagas a tempo'}">
        ${head(income ? 'Entra a tempo?' : 'Pagas a tempo?', `As últimas ${hist.length} vezes, pelo dia em que marcaste`)}
        <div class="rc-cells">${cells}</div>
        <div class="rc-legend">
          <span><i class="rc-key rc-cell--ok"></i>no dia</span>
          <span><i class="rc-key rc-cell--late"></i>dias depois</span>
          ${missed.length ? '<span><i class="rc-key rc-key--missed"></i>por marcar</span>' : ''}
        </div>
        ${answer(text, missed.length > 0 && !income)}
      </section>`));
  }

  // Quanto entrou / pagaste — o valor de cada vez.
  const paidH = hist.filter((h) => h.tx);
  if (paidH.length >= 2) {
    const ch = valueChanges(today).find((c) => c.rule.id === rule.id);
    const lbl = (h) => (rule.frequency === 'weekly' ? `${day(h.date)}/${Number(h.date.slice(5, 7))}` : rule.frequency === 'yearly' ? h.date.slice(0, 4) : mon3(h.date.slice(0, 7)));
    const chart = divergingColumnsHtml(hist.map((h) => ({ label: lbl(h), value: h.amount || 0, current: h === paidH[paidH.length - 1], tip: `${lbl(h)}: ${h.tx ? formatKz(h.amount) : 'ainda não'}` })), short, income ? {} : { spend: true });
    let text;
    if (ch && ch.kind === 'change') text = `${ch.to > ch.from ? 'Subiu' : 'Desceu'} de <b>${formatKz(ch.from)} para ${formatKz(ch.to)}</b> em ${low(ch.since)}${ch.pct != null ? ` (${ch.pct > 0 ? '+' : '−'}${Math.abs(ch.pct)}%)` : ''}: ${ch.to > ch.from ? 'mais' : 'menos'} ${formatKz(Math.abs(ch.perYear))} por ano.`;
    else if (ch && ch.kind === 'range') text = `Varia entre <b>${formatKz(ch.min)} e ${formatKz(ch.max)}</b>; em média ${formatKz(ch.avg)}.${rule.variable ? '' : ' Muda quase sempre: em Editar, liga “O valor varia” e as contas passam a usar a média.'}`;
    else text = `Sempre <b>${formatKz(paidH[paidH.length - 1].amount)}</b>.`;
    const stale = ch && ch.stale;
    const card = el(`
      <section class="card" aria-label="${income ? 'Quanto entrou' : 'Quanto pagaste'}">
        ${head(income ? 'Quanto entrou?' : 'Quanto pagaste?', 'O valor de cada vez')}
        ${chart}
        ${answer(text)}
        ${stale ? `<button type="button" class="btn btn-block rc-soft" data-action="rec-use-amount" data-id="${rule.id}" data-amount="${ch.to}">Usar ${formatKz(ch.to)} daqui para a frente</button>` : ''}
      </section>`);
    wireTips(card.querySelector('[data-viz]'));
    wrap.appendChild(card);
  }

  // Numa entrada: quanto dela já tem destino (as recorrentes que saem).
  if (income && live && sp.outs.length) {
    const top = sp.outs.slice(0, 3);
    const restV = sp.outs.slice(3).reduce((s, x) => s + x.value, 0);
    const free = mv - sp.outTotal;
    const tones = ['rc-seg rc-seg--out', 'rc-seg rc-seg--out2', 'rc-seg rc-seg--out3'];
    const segs = top.map((x, k) => `<i class="${x.rule.category === SUPPORT_CAT ? 'rc-seg rc-seg--sup' : tones[k]}" style="flex:${x.value} 1 0"></i>`).join('')
      + (restV ? `<i class="rc-seg rc-seg--out4" style="flex:${restV} 1 0"></i>` : '')
      + (free > 0 ? `<i class="rc-seg rc-seg--free" style="flex:${free} 1 0"></i>` : '');
    const legend = top.map((x, k) => `<span><i class="rc-key ${x.rule.category === SUPPORT_CAT ? 'rc-seg--sup' : ['rc-seg--out', 'rc-seg--out2', 'rc-seg--out3'][k]}"></i>${nameHtml(x.rule)} ${formatNum(x.value)}</span>`).join('')
      + (restV ? `<span><i class="rc-key rc-seg--out4"></i>outras ${formatNum(restV)}</span>` : '');
    const others = sp.ins.filter((x) => x.rule.id !== rule.id).map((x) => ruleName(x.rule));
    const text = free >= 0
      ? `As recorrentes que saem levam <b>${pct(sp.outTotal, mv)}% de ${nameHtml(rule)}</b>. Ficam <b>${formatKz(free)}</b>${others.length ? `, mais o que entra de ${escapeHtml(listText(others))}` : ''}.`
      : `As recorrentes que saem são mais do que ${nameHtml(rule)}: faltam <b>${formatKz(-free)}</b>${others.length ? `, que vêm de ${escapeHtml(listText(others))}` : ''}.`;
    wrap.appendChild(el(`
      <section class="card" aria-label="Quanto já tem destino">
        ${head('Quanto dele já tem destino?', 'As recorrentes que saem, num mês normal')}
        <div class="rc-bar rc-bar--tall" role="img" aria-label="${escapeHtml(text.replace(/<[^>]+>/g, ''))}">${segs}</div>
        <div class="rc-legend">${legend}</div>
        ${answer(text, free < 0)}
      </section>`));
  }

  wrap.appendChild(el(`
    <div class="stack an-acts">
      <button type="button" class="btn btn-block" data-action="tx-find" data-q="${escapeHtml(rule.description || rule.category)}">Ver os movimentos</button>
      <div class="rc-acts2">
        <button type="button" class="btn btn-block" data-action="open-recurring-form" data-id="${rule.id}">Editar</button>
        <button type="button" class="btn btn-block" data-action="rec-toggle" data-id="${rule.id}">${rule.active === false ? 'Retomar' : 'Pausar'}</button>
      </div>
    </div>`));
}
