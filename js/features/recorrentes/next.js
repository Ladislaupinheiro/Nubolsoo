/* =========================================================
   features/recorrentes/next.js — O que vem aí nos próximos meses.
   ========================================================= */

import { mon3, monthLow, monthName, todayISO } from '../../core/dates.js';
import { formatKz, shareOf } from '../../core/format.js';
import { monthBalance, nextMonths } from '../../core/rec-insights.js';
import { recItems } from '../../core/recurring.js';
import { el } from '../../shared/dom.js';
import { openSheet } from '../../shared/sheet.js';
import { compact, more } from '../../shared/text.js';
import { inOutColumnsHtml, wireTips } from '../../shared/viz.js';
import { nameHtml } from './parts.js';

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
  if (yi) bits.push(`${monthName(t.key)} é o mais apertado: sai ${nameHtml(yi.rule)} (<span class="v">${formatKz(yi.amount)}</span>) e ${t.net >= 0 ? `sobram <span class="v">${formatKz(t.net)}</span>` : `faltam <span class="v">${formatKz(-t.net)}</span>`}.`);
  else if (t.net < 0) bits.push(`Em ${monthLow(t.key)} sai mais do que entra: faltam <span class="v">${formatKz(-t.net)}</span>.`);
  nx.ends.forEach((e) => bits.push(`Em ${monthLow(e.from)} acaba ${nameHtml(e.rule)}: passam a entrar menos <span class="v">${formatKz(e.value)}</span> por mês.`));
  // Guardar para a maior anual que vem: um tanto por mês até lá.
  const big = nx.months.flatMap((m) => m.yearlyItems).sort((a, b) => b.amount - a.amount)[0];
  let tip = '', goal = '';
  if (big) {
    const n = Math.max(1, (Number(big.date.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(big.date.slice(5, 7)) - Number(today.slice(5, 7)));
    const per = Math.ceil(big.amount / n / 1000) * 1000;
    tip = `Guardando <span class="v">${formatKz(per)}</span> por mês até lá, ${monthLow(big.date.slice(0, 7))} fica igual aos outros.`;
    goal = `data-action="rec-goal" data-name="${nameHtml(big.rule)}" data-amount="${big.amount}" data-date="${big.date}" data-close-sheet`;
  }
  if (!bits.length) {
    const now = monthBalance(recItems(today.slice(0, 7), today));
    const first = nx.months[0], same = nx.months.every((m) => m.in === first.in && m.out === first.out);
    const lo = Math.min(...nx.months.map((m) => m.net)), hi = Math.max(...nx.months.map((m) => m.net));
    bits.push(same && first.in === now.inTotal && first.out === now.outTotal ? 'Os próximos meses são iguais a este.'
      : lo === hi ? `Em cada um dos próximos meses sobram <span class="v">${formatKz(lo)}</span>.` : `Conforme o mês, sobram entre <span class="v">${formatKz(lo)}</span> e <span class="v">${formatKz(hi)}</span>.`);
  }
  return { nx, rows, answerText: bits[0], more: bits.slice(1).join(' '), tip, goal };
}

/** 6 meses lado a lado: o que entra (lima) e o que sai (violeta), na mesma escala. Tocar abre o detalhe. */
function nextColsHtml(x) {
  const max = Math.max(1, ...x.rows.map((r) => Math.max(r.in, r.out)));
  const h = (v) => (v > 0 ? Math.max(3, shareOf(v, max)) : 0);
  return `
    <button type="button" class="rc-cols" data-action="rec-next" aria-label="Ver os próximos 6 meses. ${x.rows.map((r) => r.tip).join('; ')}">
      ${x.rows.map((r) => `<span class="rc-cols__m${r.current ? ' is-now' : ''}"><span class="rc-cols__bars"><i class="rc-c-in" style="height:${h(r.in)}%"></i><i class="rc-c-out" style="height:${h(r.out)}%"></i></span><small>${r.label}</small></span>`).join('')}
    </button>`;
}

export function nextCard(today) {
  const x = nextParts(today);
  if (!x) return null;
  const sub = [x.more, x.tip].filter(Boolean).join(' ');
  return el(`
    <section class="card rc-next" aria-label="O que vem aí">
      <p class="card__q">O que vem aí</p>
      <p class="card__a">${x.answerText}</p>
      ${sub ? `<p class="card__b">${sub}</p>` : ''}
      ${nextColsHtml(x)}
      ${x.goal ? more('Criar uma meta para isso', x.goal) : more('Ver os próximos 6 meses', 'data-action="rec-next"')}
    </section>`);
}

/** Os próximos 6 meses (folha): entra por cima, sai por baixo, e o que sobra em cada mês. */
export function openNextSheet() {
  const x = nextParts(todayISO());
  if (!x) return;
  const body = el(`
    <div class="stack">
      <div><p class="card__a">${x.answerText}</p>${x.more || x.tip ? `<p class="card__b">${[x.more, x.tip].filter(Boolean).join(' ')}</p>` : ''}</div>
      <div class="rc-inout">
        ${inOutColumnsHtml(x.rows, compact)}
        <div class="rc-legend">
          <span><i class="rc-key rc-c-in"></i>entra</span>
          <span><i class="rc-key rc-c-out"></i>sai</span>
          ${x.nx.months.some((m) => m.yearly) ? '<span><i class="rc-key rc-c-yr"></i>anual</span>' : ''}
          <span>número: o que sobra</span>
        </div>
      </div>
      ${x.goal ? `<button type="button" class="btn btn-block rc-soft" ${x.goal}>Criar uma meta para isso</button>` : ''}
    </div>`);
  openSheet('Os próximos 6 meses', body);
  wireTips(body.querySelector('[data-viz]'));
}
