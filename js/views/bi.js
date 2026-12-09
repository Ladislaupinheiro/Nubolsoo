/* =========================================================
   views/bi.js — Análises, em duas perguntas simples:
     "Este mês": para onde foi o dinheiro e como vou acabar o mês;
     "Evolução": como tenho andado nos últimos meses.
   ========================================================= */

import { el, escapeHtml, qs } from '../core/dom.js';
import { categoryBreakdown, monthExpense, monthForecast, monthIncome, netWorthAtMonthEnd } from '../core/finance-selectors.js';
import { currentMonthKey, formatKz, monthLabel, monthShortLabel, monthsBack, shiftMonth } from '../core/format.js';
import { STATE, UI } from '../core/state.js';
import { catDotHtml, monthNavHtml } from '../ui/widgets.js';

const SECTIONS = [['mes', 'Este mês'], ['evolucao', 'Evolução']];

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
}

/* ----------------------- Este mês ----------------------- */
function forecastCard() {
  const f = monthForecast();
  const line = (label, value, sign) => `
    <div class="kv-row">
      <span>${label}</span>
      <b class="${sign > 0 ? 't-pos' : ''}">${sign < 0 ? '−' : sign > 0 ? '+' : ''}${formatKz(Math.abs(value))}</b>
    </div>`;
  return el(`
    <div class="card">
      <p class="section-title">Como vou acabar o mês</p>
      <div class="big-num${f.forecast < 0 ? ' t-neg' : ''}">${formatKz(f.forecast)}</div>
      <p class="t-foot mb-2">Previsão de saldo no último dia do mês</p>
      ${line('Saldo agora', f.balance, 0)}
      ${f.pendingOut > 0 ? line('Contas fixas por pagar', f.pendingOut, -1) : ''}
      ${f.pendingIn > 0 ? line('Receitas fixas por receber', f.pendingIn, 1) : ''}
      ${f.remaining > 0 ? line(`Gastos do dia a dia · ${f.remaining} dias`, f.projVar, -1) : ''}
    </div>`);
}

function renderMes(body) {
  const mKey = UI.biCatMonth;
  body.appendChild(el(monthNavHtml('bi-cat-month-prev', 'bi-cat-month-next', monthLabel(mKey))));

  const inc = monthIncome(mKey), exp = monthExpense(mKey), saved = inc - exp;
  body.appendChild(el(`
    <div class="grid-2">
      <div class="stat"><div class="label">Receitas</div><div class="value pos">+${formatKz(inc)}</div></div>
      <div class="stat"><div class="label">Despesas</div><div class="value">${formatKz(exp)}</div></div>
      <div class="stat span-2"><div class="label">Sobrou${inc > 0 ? ` · ${Math.round((saved / inc) * 100)}% do que recebeste` : ''}</div><div class="value ${saved >= 0 ? 'pos' : 'neg'}">${saved >= 0 ? '+' : ''}${formatKz(saved)}</div></div>
    </div>
  `));

  if (mKey === currentMonthKey()) body.appendChild(forecastCard());

  const rows = categoryBreakdown(mKey);
  const card = el(`<div class="card"><p class="section-title">Para onde foi o dinheiro</p><div id="biDonutHolder"></div><div id="biCatList" class="mt-2"></div></div>`);
  body.appendChild(card);
  if (!rows.length) {
    qs('#biDonutHolder', card).innerHTML = '<p class="t-foot center pad-y">Sem despesas neste mês.</p>';
    return;
  }
  Charts.renderDonutChart(qs('#biDonutHolder', card), rows.map((r) => ({ label: r.cat, value: r.value, color: r.color })), 'Despesas', (v) => formatKz(v));
  const list = qs('#biCatList', card);
  const prevShort = monthShortLabel(shiftMonth(mKey, -1)).toLowerCase();
  rows.forEach((r) => {
    const share = exp > 0 ? Math.round((r.value / exp) * 100) : 0;
    // Variação face ao mês anterior: despesa a subir = tom de alerta; a descer = verde.
    const delta = !r.delta ? '' : ` · <span class="${r.delta > 0 ? 't-neg' : 't-pos'}">${r.delta > 0 ? '↑' : '↓'}${Math.abs(r.delta)}%</span> vs ${prevShort}`;
    list.appendChild(el(`
      <div class="list-item">
        ${catDotHtml(r.cat, 'expense')}
        <div class="list-item__body">
          <div class="list-item__title">${escapeHtml(r.cat)}</div>
          <div class="list-item__sub">${share}% das despesas${delta}</div>
        </div>
        <div class="list-item__amount">${formatKz(r.value)}</div>
      </div>`));
  });
}

/* ----------------------- Evolução ----------------------- */
function renderEvolucao(body) {
  body.appendChild(el(`
    <div class="segmented">
      ${[6, 12, 24].map((n) => `<button class="${UI.biRangeMonths === n ? 'active neutral' : ''}" data-action="bi-range" data-value="${n}">${n} meses</button>`).join('')}
    </div>
  `));

  const months = monthsBack(UI.biRangeMonths);
  const flowData = months.map((k) => ({ label: monthShortLabel(k), income: monthIncome(k), expense: monthExpense(k) }));
  const avgSaved = Math.round(months.reduce((s, k) => s + (monthIncome(k) - monthExpense(k)), 0) / months.length);

  const flowCard = el(`<div class="card"><p class="section-title">Receitas e despesas</p><div id="biFlowHolder"></div>
    <div class="legend"><span><i class="bg-pos"></i>Receitas</span><span><i class="bg-neg"></i>Despesas</span></div>
    <p class="t-sub mt-3">Em média, ${avgSaved >= 0 ? 'sobram' : 'faltam'} <b class="${avgSaved >= 0 ? 't-pos' : 't-neg'}">${formatKz(Math.abs(avgSaved))}</b> por mês.</p>
  </div>`);
  body.appendChild(flowCard);
  Charts.renderBarChart(qs('#biFlowHolder', flowCard), flowData);

  const netData = months.map((k) => ({ label: monthShortLabel(k), value: netWorthAtMonthEnd(k) }));
  const netCard = el(`<div class="card"><p class="section-title">Evolução do património</p><div id="biNetHolder"></div></div>`);
  body.appendChild(netCard);
  Charts.renderLineChart(qs('#biNetHolder', netCard), netData);

  const mKey = currentMonthKey();
  const yoyKey = shiftMonth(mKey, -12);
  if (STATE.transactions.some((t) => t.date.slice(0, 7) === yoyKey)) {
    const curExp = monthExpense(mKey), prevExp = monthExpense(yoyKey);
    const diffPct = prevExp > 0 ? Math.round(((curExp - prevExp) / prevExp) * 100) : null;
    body.appendChild(el(`
      <div class="card">
        <p class="section-title">Comparação com o ano passado</p>
        <div class="row-between">
          <span class="t-sub">Despesas de ${monthLabel(mKey)} vs ${monthLabel(yoyKey)}</span>
          ${diffPct !== null ? `<span class="kv-big ${diffPct > 0 ? 't-neg' : 't-pos'}">${diffPct > 0 ? '+' : ''}${diffPct}%</span>` : ''}
        </div>
      </div>`));
  }
}
