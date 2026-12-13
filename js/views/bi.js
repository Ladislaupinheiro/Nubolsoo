/* =========================================================
   views/bi.js — Análises (identidade "Noite expressiva"), em duas partes:
     "Este mês": sobrou dinheiro? como vais acabar o mês? onde gastaste?
     "Evolução": quanto sobrou por mês? entrou × saiu? quanto tens no total?
   Gráficos próprios (ui/viz.js): funcionam sem internet e seguem os tokens. Cada título é a pergunta
   que o gráfico responde; os valores aparecem só no atual e nos extremos, o resto ao tocar.
   ========================================================= */

import { MONTH_NAMES } from '../core/constants.js';
import { colorVar } from '../core/colors.js';
import { el, escapeHtml, qsa } from '../core/dom.js';
import { categoryBreakdown, monthExpense, monthForecast, monthIncome, netWorthAtMonthEnd, txForMonth } from '../core/finance-selectors.js';
import { currentMonthKey, formatKz, formatKzCompact, monthLabel, monthShortLabel, monthsBack, shiftMonth } from '../core/format.js';
import { iconCheck, iconOver } from '../core/icons.js';
import { UI } from '../core/state.js';
import { monthNavHtml } from '../ui/widgets.js';
import { divergingColumnsHtml, foldParts, lineChartHtml, pairedColumnsHtml, pctLabel, segmentBarHtml, waterfallHtml, wireTips } from '../ui/viz.js';

const SECTIONS = [['mes', 'Este mês'], ['evolucao', 'Evolução']];
const monthName = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1];
const short = (v) => formatKzCompact(v).replace('Kz ', '');

/* ----------------------- Entrou mais do que saiu? ----------------------- */
function balanceCard(mKey, inc, exp) {
  const max = Math.max(inc, exp) || 1;
  const net = inc - exp;
  const now = mKey === currentMonthKey();
  const answer = net >= 0
    ? `<p class="flow__answer">${iconCheck}<span><b>Sim.</b> ${now ? 'Até agora sobram' : 'Sobraram'} <b>${formatKz(net)}</b>${inc > 0 && net > 0 ? `, ${Math.round((net / inc) * 100)}% do que entrou` : ''}.</span></p>`
    : `<p class="flow__answer flow__answer--bad">${iconOver}<span><b>Não.</b> ${now ? 'Até agora saíram' : 'Saíram'} mais <b>${formatKz(-net)}</b> do que entraram.</span></p>`;
  const row = (label, v, cls) => `
    <div class="flow__row">
      <div class="flow__top"><span>${label}</span><b class="${cls === 'in' ? 'pos' : ''}">${cls === 'in' ? '+' : '−'}${formatKz(v)}</b></div>
      <div class="flow__bar"><i class="flow__fill ${cls === 'in' ? 'flow__fill--in' : 'flow__fill--out'}" style="width:${v ? Math.max(1.5, (v / max) * 100) : 0}%"></i></div>
    </div>`;
  return el(`
    <section class="card">
      <div class="card-head"><h2>Entrou mais do que saiu?</h2></div>
      <div class="flow">${row('Entrou', inc, 'in')}${row('Saiu', exp, 'out')}</div>
      ${answer}
    </section>`);
}

export function renderBI(main) {
  const wrap = el(`<div class="stack"></div>`);
  main.appendChild(wrap);
  const section = UI.biSection === 'evolucao' ? 'evolucao' : 'mes';

  wrap.appendChild(el(`
    <div class="segmented">
      ${SECTIONS.map(([id, label]) => `<button class="${section === id ? 'active neutral' : ''}" data-action="bi-section" data-value="${id}">${label}</button>`).join('')}
    </div>
  `));

  const body = el(`<div class="stack"></div>`);
  wrap.appendChild(body);
  if (section === 'evolucao') renderEvolucao(body); else renderMes(body);
  qsa('[data-viz]', body).forEach(wireTips);
}

/* ======================= Este mês ======================= */

/** Como vais acabar o mês? — cascata do saldo de hoje até à previsão do último dia. */
function forecastCard() {
  const f = monthForecast();
  // O dia a dia é uma estimativa: arredonda-se a 1.000 Kz e o fim do mês fica coerente com isso.
  const projVar = Math.round(f.projVar / 1000) * 1000;
  const forecast = f.balance + f.pendingIn - f.pendingOut - projVar;
  const steps = [{ label: 'Tens agora', value: f.balance, kind: 'start' }];
  if (f.pendingIn > 0) steps.push({ label: 'Receitas fixas por receber', value: f.pendingIn });
  if (f.pendingOut > 0) steps.push({ label: 'Contas fixas por pagar', value: -f.pendingOut });
  if (f.remaining > 0 && projVar > 0) steps.push({ label: `Dia a dia · próximos ${f.remaining} ${f.remaining === 1 ? 'dia' : 'dias'}`, value: -projVar });
  steps.push({ label: `No fim de ${monthName(currentMonthKey()).toLowerCase()}`, value: forecast, kind: 'end' });
  const answer = forecast >= 0
    ? `<p class="flow__answer">${iconCheck}<span>Ao ritmo de agora, acabas o mês com cerca de <b>${formatKz(forecast)}</b>.</span></p>`
    : `<p class="flow__answer flow__answer--bad">${iconOver}<span>Ao ritmo de agora, o dinheiro <b>não chega</b>: faltam cerca de ${formatKz(-forecast)}.</span></p>`;
  return el(`
    <section class="card">
      <div class="card-head"><h2>Como vais acabar o mês?</h2></div>
      ${waterfallHtml(steps, formatKz)}
      ${answer}
    </section>`);
}

/** Onde gastaste? — barra segmentada + lista, com a variação face ao mês anterior. */
function spendCard(mKey, total) {
  const rows = categoryBreakdown(mKey);
  if (!rows.length) return el(`<section class="card"><div class="card-head"><h2>Onde gastaste em ${monthName(mKey).toLowerCase()}?</h2></div><p class="card-note">Sem despesas neste mês.</p></section>`);
  const byCat = Object.fromEntries(rows.map((r) => [r.cat, r]));
  const parts = foldParts(rows.map((r) => ({ key: r.cat, label: escapeHtml(r.cat), value: r.value, color: colorVar(r.color) })));
  const prevShort = monthShortLabel(shiftMonth(mKey, -1)).toLowerCase();
  const deltaHtml = (p) => {
    const r = p.key && byCat[p.key];
    if (!r || !r.prevVal) return r ? `<span class="cat-row__sub">nova em ${monthName(mKey).toLowerCase()}</span>` : '';
    if (!r.delta) return `<span class="cat-row__sub">igual a ${prevShort}</span>`;
    return `<span class="cat-row__sub">${r.delta > 0 ? '↑' : '↓'} ${Math.abs(r.delta)}% vs ${prevShort}</span>`;
  };
  return el(`
    <section class="card">
      <div class="card-head card-head--stack"><h2>Onde gastaste em ${monthName(mKey).toLowerCase()}?</h2><p class="card-head__sub"><b>${formatKz(total)}</b> em despesas</p></div>
      ${segmentBarHtml(parts, formatKz)}
      <div class="cat-rows">
        ${parts.map((p) => `
          <div class="cat-row cat-row--2">
            <i class="cat-row__sw" style="background:${p.color}"></i>
            <span class="cat-row__name">${p.label}${deltaHtml(p)}</span>
            <span class="cat-row__val">${formatKz(p.value)}</span>
            <span class="cat-row__pct">${pctLabel(p.pct)}</span>
          </div>`).join('')}
      </div>
    </section>`);
}

function renderMes(body) {
  const mKey = UI.biCatMonth;
  body.appendChild(el(monthNavHtml('bi-cat-month-prev', 'bi-cat-month-next', monthLabel(mKey))));
  const inc = monthIncome(mKey), exp = monthExpense(mKey);
  if (!txForMonth(mKey).length) {
    body.appendChild(el(`<section class="card"><p class="card-note">Ainda não há movimentos em ${monthName(mKey).toLowerCase()}.</p></section>`));
    return;
  }
  body.appendChild(balanceCard(mKey, inc, exp));
  if (mKey === currentMonthKey()) body.appendChild(forecastCard());
  body.appendChild(spendCard(mKey, exp));
}

/* ======================= Evolução ======================= */

function renderEvolucao(body) {
  body.appendChild(el(`
    <div class="segmented">
      ${[6, 12, 24].map((n) => `<button class="${UI.biRangeMonths === n ? 'active neutral' : ''}" data-action="bi-range" data-value="${n}">${n} meses</button>`).join('')}
    </div>
  `));

  const cur = currentMonthKey();
  const months = monthsBack(UI.biRangeMonths);
  const label = (k) => monthShortLabel(k).toLowerCase();
  const nameOf = (k) => `${monthName(k)}${k.slice(0, 4) !== cur.slice(0, 4) ? ` ${k.slice(0, 4)}` : ''}${k === cur ? ' (até hoje)' : ''}`;
  const data = months.map((k) => ({ k, inc: monthIncome(k), exp: monthExpense(k) }));
  const withData = data.filter((d) => d.inc || d.exp);
  if (!withData.length) {
    body.appendChild(el('<section class="card"><p class="card-note">Ainda não há movimentos suficientes para ver a evolução.</p></section>'));
    return;
  }

  // 1. Quanto sobrou por mês?
  const avg = Math.round(withData.reduce((s, d) => s + d.inc - d.exp, 0) / withData.length / 100) * 100;
  const negMonths = withData.filter((d) => d.inc - d.exp < 0).length;
  body.appendChild(el(`
    <section class="card">
      <div class="card-head"><h2>Quanto sobrou por mês?</h2></div>
      ${divergingColumnsHtml(data.map((d) => ({
        label: label(d.k), value: d.inc - d.exp, current: d.k === cur,
        tip: `${nameOf(d.k)}: ${d.inc - d.exp >= 0 ? 'sobrou' : 'faltou'} ${formatKz(Math.abs(d.inc - d.exp))}`
      })), (v) => formatKzCompact(v, true).replace('Kz ', ''))}
      <p class="card-note">Em média ${avg >= 0 ? 'sobraram' : 'faltaram'} <b>${formatKz(Math.abs(avg))}</b> por mês${negMonths ? `; em ${negMonths} ${negMonths === 1 ? 'mês' : 'meses'} gastaste mais do que entrou` : ''}. Toca num mês para ver o valor.</p>
    </section>`));

  // 2. Entrou × saiu
  const half = Math.floor(withData.length / 2);
  const avgOf = (arr, key) => (arr.length ? arr.reduce((s, d) => s + d[key], 0) / arr.length : 0);
  const early = withData.slice(0, half), late = withData.slice(half);
  const trend = (key) => { const a = avgOf(early, key), b = avgOf(late, key); return a > 0 ? Math.round(((b - a) / a) * 100) : null; };
  const tExp = trend('exp'), tInc = trend('inc');
  const trendText = withData.length < 4 || tExp === null || tInc === null ? ''
    : `Na segunda metade do período, as despesas ${Math.abs(tExp) < 3 ? 'ficaram iguais' : `${tExp > 0 ? 'subiram' : 'desceram'} ${Math.abs(tExp)}%`} e as receitas ${Math.abs(tInc) < 3 ? 'ficaram iguais' : `${tInc > 0 ? 'subiram' : 'desceram'} ${Math.abs(tInc)}%`}.`;
  body.appendChild(el(`
    <section class="card">
      <div class="card-head"><h2>Entrou mais do que saiu?</h2></div>
      ${pairedColumnsHtml(data.map((d) => ({
        label: label(d.k), a: d.inc, b: d.exp, current: d.k === cur,
        tip: `${nameOf(d.k)}: entrou ${short(d.inc)}, saiu ${short(d.exp)}`
      })), ['Entrou', 'Saiu'])}
      ${trendText ? `<p class="card-note">${trendText}</p>` : ''}
    </section>`));

  // 3. Quanto tens no total?
  const net = months.map((k) => ({ label: label(k), value: netWorthAtMonthEnd(k), current: k === cur, tip: `${nameOf(k)}: ${formatKz(netWorthAtMonthEnd(k))}` }));
  const change = net[net.length - 1].value - net[0].value;
  body.appendChild(el(`
    <section class="card">
      <div class="card-head card-head--stack"><h2>Quanto tens no total?</h2><p class="card-head__sub">Contas mais o guardado, no fim de cada mês</p></div>
      ${lineChartHtml(net, short)}
      <p class="card-note">Desde ${monthName(months[0]).toLowerCase()} ${change >= 0 ? 'ganhaste' : 'perdeste'} <b>${formatKz(Math.abs(change))}</b>.</p>
    </section>`));

  // 4. Comparação com o ano passado (só se houver dados)
  const yoy = shiftMonth(cur, -12);
  if (txForMonth(yoy).length) {
    const a = monthExpense(yoy), b = monthExpense(cur);
    const diff = a > 0 ? Math.round(((b - a) / a) * 100) : null;
    const max = Math.max(a, b) || 1;
    const row = (lbl, v, cls) => `
      <div class="flow__row">
        <div class="flow__top"><span>${lbl}</span><b>${formatKz(v)}</b></div>
        <div class="flow__bar"><i class="flow__fill ${cls}" style="width:${v ? Math.max(1.5, (v / max) * 100) : 0}%"></i></div>
      </div>`;
    body.appendChild(el(`
      <section class="card">
        <div class="card-head"><h2>Gastas mais do que há um ano?</h2></div>
        <div class="flow">${row(`${monthName(yoy)} ${yoy.slice(0, 4)}`, a, 'flow__fill--out')}${row(`${monthName(cur)} (até hoje)`, b, 'flow__fill--in')}</div>
        ${diff !== null ? `<p class="flow__answer">${Math.abs(diff) < 3 ? 'Praticamente o mesmo.' : diff > 0 ? `<span><b>Sim</b>, ${diff}% mais.</span>` : `<span><b>Não</b>, ${-diff}% menos.</span>`}</p>` : ''}
      </section>`));
  }
}
