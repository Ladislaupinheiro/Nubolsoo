/* =========================================================
   features/analises/year.js — O ano: o que entrou, saiu e ficou, mês a mês.
   ========================================================= */

import { costOfLiving, firstMonth, peopleNet, totalBalanceOn, yearByMonth, yearCategories, yearNetWorth } from '../../core/analysis.js';
import { totalSavings } from '../../core/balances.js';
import { mon3, monthLow, monthName, todayISO } from '../../core/dates.js';
import { formatKz, formatKzShort, kzShort, pctText } from '../../core/format.js';
import { ledger } from '../../core/ledger.js';
import { UI } from '../../core/state.js';
import { el, escapeHtml } from '../../shared/dom.js';
import { compact, money } from '../../shared/text.js';
import { divergingColumnsHtml, lineChartHtml, stackedColumnsHtml } from '../../shared/viz.js';
import { catDotHtml } from '../../shared/widgets.js';
import { cardTop, LETTER, periodBar, signedCompact } from './parts.js';

export function renderYear(wrap) {
  const today = todayISO();
  const curY = Number(today.slice(0, 4));
  const all = ledger();
  const first = firstMonth(all);
  const firstY = first ? Number(first.slice(0, 4)) : curY;
  const year = Math.min(curY, Math.max(firstY, UI.biYear || curY));
  const isNow = year === curY;
  wrap.appendChild(el(periodBar(true, String(year), isNow ? `, até ${Number(today.slice(8, 10))} ${mon3(today)}` : ', o ano inteiro', 'bi-year-prev', 'bi-year-next', year > firstY, !isNow)));
  const months = yearByMonth(year, today, all).filter((m) => !first || m.key >= first);
  if (!months.some((m) => m.count)) {
    wrap.appendChild(el(`<section class="card"><p class="card-note">Ainda não há movimentos em ${year}.</p></section>`));
    return;
  }
  const cur = today.slice(0, 7);
  const tipName = (k) => `${monthName(k)}${k === cur ? ' (até hoje)' : ''}`;
  const sum = (f) => months.reduce((s, m) => s + f(m), 0);
  const inc = sum((m) => m.in), out = sum((m) => m.out), saved = sum((m) => m.saved);
  const nw = yearNetWorth(year, today, all);
  const points = nw.points.filter((p) => !first || p.key >= first);
  const tile = (cls, label, v, sub, sign) => {
    const s = kzShort(v, sign);
    return `<div class="tile ${cls}"><span class="tile__label">${label}</span><b class="tile__value${s.length > 8 ? ' an-tile--long' : ''}">${money(s)}</b>${sub ? `<span class="tile__sub">${sub}</span>` : ''}</div>`;
  };

  // 1. Entrou, saiu e foi para o Futuro.
  wrap.appendChild(el(`
    <section class="tiles an-ytiles" aria-label="Resumo de ${year}">
      ${tile('tile--in', 'Entrou', inc, '')}
      ${tile('tile--out', 'Saiu', out, inc > 0 ? `${pctText(out, inc)} do que entrou` : '')}
      ${tile('tile--res', 'Futuro', saved, saved < 0 ? 'tiraste' : inc > 0 && saved ? `guardaste ${pctText(saved, inc)}` : '', true)}
    </section>`));

  // 2. Quanto sobrou por mês?
  const past = months.filter((m) => m.key !== cur && m.count);
  const neg = past.filter((m) => m.left < 0);
  const avgLeft = past.length ? Math.round(past.reduce((s, m) => s + m.left, 0) / past.length / 1000) * 1000 : null;
  const leftA = !past.length ? 'Ainda não há um mês completo.'
    : past.length === 1 ? (neg.length ? `Em ${monthLow(past[0].key)} saiu mais do que entrou.` : `Em ${monthLow(past[0].key)} sobrou dinheiro.`)
    : !neg.length ? `Sobrou em todos os ${past.length} meses.` : `Sobrou em ${past.length - neg.length} de ${past.length} meses.`;
  wrap.appendChild(el(`
    <section class="card an-left" aria-label="Quanto sobrou por mês">
      ${cardTop('Quanto sobrou por mês', avgLeft !== null && past.length > 1 ? `média ${money(signedCompact(avgLeft))}` : '')}
      <p class="card__a">${leftA}</p>
      ${divergingColumnsHtml(months.map((m) => ({
        label: LETTER[Number(m.key.slice(5, 7)) - 1], value: m.left, current: m.key === cur,
        tip: `${tipName(m.key)}: ${m.left >= 0 ? 'sobrou' : 'faltou'} ${formatKz(Math.abs(m.left))}`
      })), signedCompact)}
    </section>`));

  // 3. O custo de vida está a subir?
  const cost = isNow ? costOfLiving(today, all) : null;
  const GROUP = { fixed: 'nas contas fixas', daily: 'no dia a dia', support: 'no apoio a pessoas' };
  let costA;
  if (cost && cost.trend) {
    const t = cost.trend;
    costA = Math.abs(t.pct) < 3 ? 'Não: está igual.'
      : t.pct > 0 ? `Subiu ${Math.abs(t.pct)}% nos últimos meses, sobretudo ${GROUP[t.group]}.` : `Não: desceu ${Math.abs(t.pct)}% nos últimos meses.`;
  } else if (cost) costA = 'Ainda é cedo para dizer.';
  else {
    const full = past.length ? Math.round(past.reduce((s, m) => s + m.spend, 0) / past.length / 1000) * 1000 : 0;
    costA = full ? `Em média ${formatKz(full)} por mês.` : 'Ainda não há um mês completo para calcular.';
  }
  wrap.appendChild(el(`
    <section class="card an-cost" aria-label="Custo de vida">
      ${cardTop(isNow ? 'O custo de vida está a subir?' : `Quanto custou cada mês de ${year}`, cost ? `${money(compact(cost.avg))} por mês` : '')}
      <p class="card__a">${costA}</p>
      ${stackedColumnsHtml(months.map((m) => ({
        label: LETTER[Number(m.key.slice(5, 7)) - 1], parts: [m.fixed, m.daily, m.support], current: m.key === cur,
        tip: `${tipName(m.key)}: ${formatKz(m.spend)} (fixas ${compact(m.fixed)}, dia a dia ${compact(m.daily)}, apoio ${compact(m.support)})`
      })), ['Contas fixas', 'Dia a dia', 'Apoio'])}
    </section>`));

  // 4. Quanto tens no total?
  const last = points.length ? points[points.length - 1].value : nw.start;
  const change = last - nw.start;
  const pn = isNow ? peopleNet() : null;
  wrap.appendChild(el(`
    <section class="card an-worth" aria-label="Quanto tens no total">
      ${cardTop('Quanto tens no total', money(kzShort(last)))}
      <p class="card__a">${Math.abs(change) < 1000 ? `O mesmo que no início de ${year}.` : `Tens ${change > 0 ? 'mais' : 'menos'} ${formatKzShort(Math.abs(change))} do que no início de ${year}.`}</p>
      ${lineChartHtml(points.map((p) => ({ label: LETTER[Number(p.key.slice(5, 7)) - 1], value: p.value, current: p.key === cur, tip: `${tipName(p.key)}: ${formatKz(p.value)}` })), compact)}
      ${isNow ? legendCols([['var(--p-in)', 'Contas', kzShort(totalBalanceOn(today, all))], ['var(--p-res)', 'Futuro', kzShort(totalSavings(today))], ['var(--p-out)', 'Pessoas', signedCompact(pn.net)]]) : ''}
    </section>`));

  // 5. Onde gastaste?
  const cats = yearCategories(year, today, all);
  if (cats.length) {
    const keep = cats.length > 5 ? cats.slice(0, 4) : cats;
    const rest = cats.slice(keep.length);
    const mKey = isNow ? cur : `${year}-12`;
    wrap.appendChild(el(`
      <section class="card an-where" aria-label="Onde gastaste em ${year}">
        ${cardTop(`Onde gastaste em ${year}`, 'por mês · ano')}
        <div class="an-cats">
          ${keep.map((c) => `
            <button type="button" class="an-cat" data-action="bi-cat" data-cat="${escapeHtml(c.cat)}" data-month="${mKey}">
              ${catDotHtml(c.cat, 'expense')}
              <span class="an-cat__name"><b>${escapeHtml(c.cat)}</b><small>${money(kzShort(c.perMonth))} por mês</small></span>
              <b class="an-cat__v">${money(kzShort(c.value))}</b>
            </button>`).join('')}
          ${rest.length ? `
            <div class="an-cat">
              <span class="cat-dot" aria-hidden="true">+${rest.length}</span>
              <span class="an-cat__name"><b>Outras ${rest.length}</b><small>${escapeHtml(rest.map((c) => c.cat).join(', '))}</small></span>
              <b class="an-cat__v">${money(kzShort(rest.reduce((s, c) => s + c.value, 0)))}</b>
            </div>` : ''}
        </div>
      </section>`));
  }
}

/** Legenda em colunas: um traço na cor, o nome e o valor. */
const legendCols = (items) => `<div class="an-cols">${items.map(([c, n, v]) => `<div><i style="background:${c}"></i><span>${n}</span><b>${money(v)}</b></div>`).join('')}</div>`;
