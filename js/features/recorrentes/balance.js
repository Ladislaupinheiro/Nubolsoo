/* =========================================================
   features/recorrentes/balance.js — Entra mais do que sai? (cartão e folha)
   ========================================================= */

import { monthLow, todayISO } from '../../core/dates.js';
import { formatKz, formatNum } from '../../core/format.js';
import { monthBalance } from '../../core/rec-insights.js';
import { recItems } from '../../core/recurring.js';
import { UI } from '../../core/state.js';
import { el } from '../../shared/dom.js';
import { openSheet } from '../../shared/sheet.js';
import { ask } from '../../shared/text.js';
import { nameHtml, sumAmounts } from './parts.js';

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
      done ? `<i class="rc-seg rc-c-${kind}" style="flex:${done} 1 0"></i>` : '',
      lateV ? `<i class="rc-seg rc-c-late" style="flex:${lateV} 1 0"></i>` : '',
      rest ? `<i class="rc-seg rc-c-${kind}-rest" style="flex:${rest} 1 0"></i>` : ''
    ].join('');
    return `<span class="rc-bar" style="width:${((total / max) * 100).toFixed(1)}%">${parts}</span>`;
  };
  const ins = items.filter((i) => i.income), outs = items.filter((i) => !i.income);
  const row = (label, list, total, doneV, kind) => `
    <div class="rc-bal__row">
      <div class="rc-bal__top"><b>${label}</b><span><b class="v">${formatNum(doneV)}</b> de <span class="v">${formatNum(total)}</span></span></div>
      <div class="rc-bal__track" role="img" aria-label="${label}: ${formatKz(doneV)} de ${formatKz(total)}">
        ${total ? bar(list, total, kind) : '<span class="rc-bal__none">nenhuma</span>'}
        ${kind === 'out' && b.net > 0 && b.outTotal / max < 0.75 ? `<span class="rc-bal__left">sobra <span class="v">${formatNum(b.net)}</span></span>` : ''}
      </div>
    </div>`;

  // A resposta: sim/não e quanto sobra; depois, o que falta receber e pagar, e o que está atrasado.
  const kz = `<span class="v">${formatKz(Math.abs(b.net))}</span>`;
  let a; const more = [];
  if (!b.inTotal) {
    a = 'Ainda não tens entradas recorrentes.';
    more.push('Junta o salário (ou o que recebes todos os meses) para veres quanto sobra.');
  } else {
    const yes = b.net >= 0;
    a = future ? (yes ? `Vão sobrar ${kz}.` : `Vão faltar ${kz}.`)
      : past ? (yes ? `Sim, sobrou ${kz}.` : `Não: faltou ${kz}.`)
      : (yes ? `Sim, sobram ${kz}.` : `Não: faltam ${kz}.`);
    const K = (v) => `<span class="v">${formatKz(v)}</span>`;
    more.push(past ? `Entrou ${K(b.inTotal)} e saiu ${K(b.outTotal)}.` : `Entram ${K(b.inTotal)} e saem ${K(b.outTotal)}.`);
    const inLeft = ins.filter((i) => !i.paid), outLeft = outs.filter((i) => !i.paid);
    if (!past && !future && (inLeft.length || outLeft.length)) {
      const bits = [];
      if (inLeft.length) bits.push(`receber ${K(sumAmounts(inLeft))}`);
      if (outLeft.length) bits.push(`pagar ${K(sumAmounts(outLeft))}`);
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
      ${ask(`Só com as recorrentes de ${monthLow(mKey)}`, a, more.join(' '))}
      ${row('Entra', ins, b.inTotal, b.inDone, 'in')}
      ${row('Sai', outs, b.outTotal, b.outDone, 'out')}
      <div class="rc-legend">
        <span><i class="rc-key rc-c-in"></i>${past || !future ? 'recebido' : 'entra'}</span>
        <span><i class="rc-key rc-c-out"></i>pago</span>
        ${late.length ? `<span><i class="rc-key rc-c-late"></i>em atraso</span>` : ''}
        ${future || items.some((i) => !i.paid && !i.late) ? '<span><i class="rc-key rc-c-out-rest"></i>ainda não</span>' : ''}
      </div>
    </section>`);
}

/** A pergunta do equilíbrio, conforme o mês já passou, é este ou ainda vem. */
export const balanceTitle = (mKey, today) => (mKey > today.slice(0, 7) ? `O que entra e sai em ${monthLow(mKey)}?` : mKey < today.slice(0, 7) ? 'Entrou mais do que saiu?' : 'Entra mais do que sai?');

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
