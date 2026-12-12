/* =========================================================
   views/budget.js — Orçamento (identidade "Noite expressiva"): o plano do mês para os gastos variáveis.
   Herói: quanto podes gastar por dia, com o estado em ícone + palavra e a barra com o traço de "hoje".
   Depois: "Estás dentro do plano?" (uma barra por categoria, colorida pelo estado), o que está fora
   do plano, "As contas fixas estão pagas?", a folha "Planear o mês" e o detalhe da categoria.
   ========================================================= */

import { budgetOverview, categoryHistory, fixedOverview, limitsFor, planFor, planTotal, savePlan, suggestedLimits } from '../core/budget.js';
import { MONTH_NAMES } from '../core/constants.js';
import { colorVar } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { catColor, catList, txForMonth } from '../core/finance-selectors.js';
import { currentMonthKey, formatKz, formatKzCompact, localISO, monthLabel, monthShortLabel } from '../core/format.js';
import { iconAlert, iconCheck, iconChevronRight, iconOver } from '../core/icons.js';
import { UI, loadState } from '../core/state.js';
import { render } from '../router.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { catDotHtml, monthNavHtml } from '../ui/widgets.js';
import { divergingColumnsHtml, wireTips } from '../ui/viz.js';
import { transactionRow } from './transactions.js';

const monthName = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1];
const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);
const STATUS_COLOR = { over: 'var(--neg)', ahead: 'var(--warn)' };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Barra de ritmo: preenchimento = gasto/limite (cor pelo estado); o traço = onde o mês vai ("hoje"). */
export function paceBarHtml(spent, limit, progress, status, big) {
  const showMark = progress > 0 && progress < 1;
  return `
    <div class="pace${big ? (showMark ? ' pace--lg' : ' pace--lg pace--closed') : ''}">
      <div class="pace__track"><div class="pace__fill" style="width:${pct(spent, limit)}%;background:${STATUS_COLOR[status] || 'var(--accent-line)'}"></div></div>
      ${showMark ? `<div class="pace__mark" style="left:${(progress * 100).toFixed(1)}%">${big ? '<span>hoje</span>' : ''}</div>` : ''}
    </div>`;
}

/** Estado do plano: sempre com ícone e palavra (nunca só a cor). */
function statusBadge(status, closed) {
  if (status === 'over') return `<b class="badge badge--bad">${iconOver}Passaste o plano</b>`;
  if (status === 'ahead') return `<b class="badge badge--warn">${iconAlert}Acima do ritmo</b>`;
  return `<b class="badge badge--good">${iconCheck}${closed ? 'Cumpriste o plano' : 'Vais a tempo'}</b>`;
}

/** Uma linha "nome · quanto falta / aviso" + barra. Usada aqui e no Início. */
export function meterHtml(name, r, progress, attrs = '') {
  const fig = r.status === 'over'
    ? `<span class="meter__fig meter__fig--bad">${iconOver}passou ${formatKz(-r.left)}</span>`
    : r.status === 'ahead'
      ? `<span class="meter__fig meter__fig--warn">${iconAlert}acima do ritmo</span>`
      : `<span class="meter__fig">${formatKz(r.left)} livres</span>`;
  return `
    <div class="meter"${attrs}>
      <div class="meter__top"><span class="meter__name">${name}</span>${fig}</div>
      ${paceBarHtml(r.spent, r.limit, progress, r.status)}
    </div>`;
}

/* ======================= Herói ======================= */

function heroHtml(o, mKey) {
  const cur = currentMonthKey();
  const name = monthName(mKey).toLowerCase();
  const value = (v, cls = '') => `<div class="hero__value ${cls}"><span class="cur">Kz</span>${formatKz(v).replace('Kz ', '')}</div>`;
  const top = (label, badge) => `<div class="bd-hero__top"><span class="hero__label">${label}</span>${badge || ''}</div>`;

  if (!o.hasPlan || o.total <= 0) {
    if (mKey < cur) {
      return `<section class="hero">${top(`Gasto variável em ${name}`)}${value(o.spentAll)}<div class="hero__sub">Não havia plano neste mês.</div></section>`;
    }
    return `
      <section class="hero">
        ${top(`Ainda sem plano para ${name}`)}
        <p class="bd-hero__pitch">Decide quanto queres gastar em cada categoria. Mostramos quanto podes gastar por dia e avisamos quando estiveres a gastar depressa demais.</p>
        ${o.spentAll ? `<div class="hero__foot"><span>Gasto variável até agora</span><b>${formatKz(o.spentAll)}</b></div>` : ''}
      </section>`;
  }

  const used = `<div class="hero__foot"><span>Gastaste <b>${formatKz(o.spentAll)}</b> de ${formatKz(o.total)}</span><b>${Math.round((o.spentAll / o.total) * 100)}%</b></div>`;
  if (mKey < cur) {
    const ok = o.left >= 0;
    return `
      <section class="hero">
        ${top(`${monthName(mKey)} fechou com`, statusBadge(ok ? 'ok' : 'over', true))}
        ${value(Math.abs(o.left), ok ? '' : 'neg')}
        <div class="hero__sub">${ok ? 'de sobra no plano.' : 'acima do plano.'}</div>
        ${paceBarHtml(o.spentAll, o.total, 1, ok ? 'ok' : 'over', true)}
        ${used}
      </section>`;
  }
  if (mKey > cur) {
    return `
      <section class="hero">
        ${top(`Plano de ${name}`)}
        ${value(o.total)}
        <div class="hero__sub">${planFor(mKey).month === mKey ? `Começa a contar a 1 de ${name}.` : 'Igual ao plano atual. Podes ajustá-lo só para este mês.'}</div>
      </section>`;
  }
  if (o.left < 0) {
    return `
      <section class="hero">
        ${top('Passaste o plano em', statusBadge('over'))}
        ${value(-o.left, 'neg')}
        <div class="hero__sub">Faltam ${plural(o.daysLeft, 'dia', 'dias')} para o fim do mês.</div>
        ${paceBarHtml(o.spentAll, o.total, o.progress, 'over', true)}
        ${used}
      </section>`;
  }
  return `
    <section class="hero">
      ${top('Podes gastar por dia', statusBadge(o.status))}
      ${value(o.perDay)}
      <div class="hero__sub">Restam ${formatKz(o.left)} para ${plural(o.daysLeft, 'dia', 'dias')}.</div>
      ${paceBarHtml(o.spentAll, o.total, o.progress, o.status, true)}
      ${used}
    </section>`;
}

/* ======================= Ecrã ======================= */

export function renderBudget(main) {
  const mKey = UI.budgetMonth;
  const o = budgetOverview(mKey);
  const wrap = el('<div class="stack"></div>');
  main.appendChild(wrap);
  wrap.appendChild(el(monthNavHtml('budget-month-prev', 'budget-month-next', monthLabel(mKey))));
  wrap.appendChild(el(heroHtml(o, mKey)));

  // Categorias com limite: as que pedem atenção primeiro.
  const order = { over: 0, ahead: 1, ok: 2 };
  const planned = o.rows.filter((r) => r.limit > 0).sort((a, b) => order[a.status] - order[b.status] || b.pct - a.pct);
  const outside = o.rows.filter((r) => !r.limit && r.spent > 0).sort((a, b) => b.spent - a.spent);
  const isNow = mKey === currentMonthKey();

  if (planned.length) {
    const tap = (r) => ` role="button" tabindex="0" data-action="budget-cat" data-cat="${escapeHtml(r.name)}"`;
    const showToday = o.progress > 0 && o.progress < 1;
    wrap.appendChild(el(`
      <section class="card">
        <div class="card-head">
          <h2>${isNow || mKey > currentMonthKey() ? 'Estás dentro do plano?' : 'Cumpriste o plano?'}</h2>
          ${showToday ? `<span class="legend-today"><i></i>hoje (dia ${Number(localISO().slice(8, 10))})</span>` : ''}
        </div>
        <div class="meters">${planned.map((r) => meterHtml(escapeHtml(r.name), r, o.progress, tap(r))).join('')}</div>
        <p class="card-note">${showToday ? 'O traço é onde devias estar hoje: se a barra passa o traço, estás a gastar mais depressa do que o mês avança. ' : ''}Toca numa categoria para ver os gastos e mudar o limite.</p>
      </section>`));
  }

  if (outside.length) {
    const total = outside.reduce((s, r) => s + r.spent, 0);
    wrap.appendChild(el(`
      <section class="card">
        <div class="card-head card-head--stack">
          <h2>${planned.length ? 'Fora do plano' : `Gastos variáveis em ${monthName(mKey).toLowerCase()}`}</h2>
          <p class="card-head__sub"><b>${formatKz(total)}</b> ${planned.length ? 'em categorias sem limite' : 'até agora'}</p>
        </div>
        <div class="cat-rows">
          ${outside.map((r) => `
            <div class="cat-row" role="button" tabindex="0" data-action="budget-cat" data-cat="${escapeHtml(r.name)}">
              <i class="cat-row__sw" style="background:${colorVar(catColor(r.name, 'expense'))}"></i>
              <span class="cat-row__name">${escapeHtml(r.name)}</span>
              <span class="cat-row__val">${formatKz(r.spent)}</span>
            </div>`).join('')}
        </div>
      </section>`));
  }

  // Contas fixas à parte (já reservadas).
  const f = fixedOverview(mKey);
  if (f.items.length) {
    const paidTotal = f.total - f.pending;
    const today = localISO();
    const answer = f.pendingCount
      ? `<p class="card-head__sub">Ainda não. Faltam <b>${formatKz(f.pending)}</b> em ${plural(f.pendingCount, 'conta', 'contas')}.</p>`
      : `<p class="card-head__sub bd-fixed-ok">${iconCheck}<span>Sim, <b>todas pagas</b> (${formatKz(f.total)}).</span></p>`;
    wrap.appendChild(el(`
      <section class="card">
        <div class="card-head card-head--stack">
          <h2>As contas fixas estão pagas?</h2>
          ${answer}
        </div>
        ${f.pendingCount ? `<div class="pace bd-fixed-bar"><div class="pace__track"><div class="pace__fill" style="width:${pct(paidTotal, f.total)}%;background:var(--accent-line)"></div></div></div>` : ''}
        <div class="bd-fixed-list">
          ${f.items.map((i) => {
            const late = !i.paid && i.date < today;
            const state = i.paid ? `<span class="bd-fixed__state is-paid">${iconCheck}paga</span>`
              : late ? `<span class="badge badge--bad">${iconOver}Atrasada</span>`
              : i.date === today ? '<span class="badge badge--warn">Hoje</span>'
              : `<span class="bd-fixed__state">dia ${Number(i.date.slice(8, 10))}</span>`;
            return `
            <div class="bd-fixed${i.paid ? ' is-paid' : ''}">
              ${catDotHtml(i.rule.category || 'Outros', 'expense', 'sm', i.rule.description)}
              <span class="bd-fixed__name">${escapeHtml(i.rule.description || i.rule.category)}<small>${formatKz(i.amount)}</small></span>
              ${state}
            </div>`;
          }).join('')}
        </div>
        <a href="#" class="card-foot" data-action="nav-more" data-tab="contas">Ver recorrentes ${iconChevronRight}</a>
      </section>`));
  }

  if (!planned.length && !outside.length && !f.items.length && o.hasPlan) {
    wrap.appendChild(el(`<div class="card"><p class="card-note">Ainda sem gastos em ${monthName(mKey).toLowerCase()}.</p></div>`));
  }
}

/* ======================= Planear o mês ======================= */

export function openBudgetPlanSheet() {
  const mKey = UI.budgetMonth;
  const cur = currentMonthKey();
  if (mKey < cur) { showToast('Os meses passados ficam como estavam', 'warn'); return; }
  const has = planFor(mKey);
  const limits = limitsFor(mKey);
  const sugg = suggestedLimits(mKey);
  const fill = has ? limits : sugg;
  const cats = catList('expense');
  const names = [...cats.map((c) => c.name), ...Object.keys(limits).filter((n) => !cats.some((c) => c.name === n))];
  const avgTotal = planTotal(sugg);

  const body = el(`
    <form class="stack" id="bdPlan">
      <div class="bd-plan-total">
        <span>Total para gastos variáveis</span>
        <b id="bdTotal"></b>
        ${avgTotal ? `<small>Gastaste em média ${formatKz(avgTotal)} por mês</small>` : ''}
      </div>
      ${Object.keys(sugg).length ? `<button type="button" class="btn btn-sm btn-block" id="bdSuggest">Preencher com a média dos últimos meses</button>` : ''}
      <div class="bd-plan-list">
        ${names.map((n) => `
          <label class="bd-plan-row">
            ${catDotHtml(n, 'expense', 'sm')}
            <span class="bd-plan-row__name">${escapeHtml(n)}${sugg[n] ? `<small>média ${formatKz(sugg[n])}</small>` : ''}</span>
            <span class="bd-plan-row__field"><input class="input" type="number" inputmode="decimal" min="0" step="1000" data-cat="${escapeHtml(n)}" value="${fill[n] || ''}" placeholder="—" aria-label="Limite para ${escapeHtml(n)}"></span>
          </label>`).join('')}
      </div>
      <p class="t-foot">Deixa em branco o que não queres controlar. As contas fixas (renda, internet…) ficam de fora: já estão contadas à parte.</p>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Guardar plano</button></div>
    </form>`);
  const form = body;
  const inputs = qsa('[data-cat]', form);
  const total = qs('#bdTotal', form);
  const sync = () => { total.textContent = formatKz(inputs.reduce((s, i) => s + (parseFloat(i.value) || 0), 0)); };
  inputs.forEach((i) => i.addEventListener('input', sync));
  const sBtn = qs('#bdSuggest', form);
  if (sBtn) sBtn.addEventListener('click', () => { inputs.forEach((i) => { i.value = sugg[i.dataset.cat] || ''; }); sync(); });
  sync();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const next = {};
    inputs.forEach((i) => { const v = parseFloat(i.value); if (v > 0) next[i.dataset.cat] = v; });
    await savePlan(mKey, next);
    await loadState();
    closeSheet();
    render();
    showToast(Object.keys(next).length ? `Plano guardado: ${formatKz(planTotal(next))}` : 'Plano sem limites');
  });
  openSheet(`Plano de ${monthName(mKey).toLowerCase()}`, body);
}

/* ======================= Detalhe da categoria ======================= */

export function openBudgetCategorySheet(name) {
  const mKey = UI.budgetMonth;
  const o = budgetOverview(mKey);
  const r = o.rows.find((x) => x.name === name) || { name, limit: 0, spent: 0, left: 0, status: 'none' };
  const hist = categoryHistory(name, mKey);
  const past = hist.slice(0, -1).filter((h) => h.spent > 0);
  const avg = past.length ? past.reduce((s, h) => s + h.spent, 0) / past.length : 0;
  const editable = mKey >= currentMonthKey();
  const txs = txForMonth(mKey).filter((t) => t.type === 'expense' && !t.recurringId && t.category === name);
  const isNow = mKey === currentMonthKey();

  const sub = !r.limit ? 'Sem limite neste mês.'
    : r.status === 'over' ? `Passou <b>${formatKz(-r.left)}</b> do limite de ${formatKz(r.limit)}.`
    : `De ${formatKz(r.limit)} · ${isNow ? 'restam' : 'sobraram'} <b>${formatKz(r.left)}</b>.`;
  const advice = r.status === 'ahead'
    ? `<p class="bd-advice">${iconAlert}<span><b>Acima do ritmo.</b> Para chegar ao fim do mês, gasta até ${formatKz(Math.floor(r.left / Math.max(1, o.daysLeft) / 100) * 100)} por dia nesta categoria.</span></p>`
    : '';
  const rows = hist.map((h) => ({
    label: monthShortLabel(h.month).toLowerCase(),
    value: h.spent,
    current: h.month === mKey,
    bad: h.limit > 0 && h.spent > h.limit,
    tip: `${monthName(h.month)}: ${formatKz(h.spent)}${h.limit ? ` de ${formatKz(h.limit)}` : ''}`
  }));
  const anyHist = rows.some((x) => x.value > 0);

  const body = el(`
    <div class="stack">
      <div class="bd-cat-head">
        ${catDotHtml(name, 'expense')}
        <div>
          <div class="bd-cat-head__amount">${formatKz(r.spent)}</div>
          <div class="bd-cat-head__sub">${sub}</div>
        </div>
      </div>
      ${r.limit ? paceBarHtml(r.spent, r.limit, o.progress, r.status, true) : ''}
      ${advice}

      ${editable ? `
      <form class="bd-limit" id="bdLimit">
        <label for="bdLimitInput">Limite mensal</label>
        <input class="input" id="bdLimitInput" type="number" inputmode="decimal" min="0" step="1000" name="limit" value="${r.limit || ''}" placeholder="Sem limite">
        <button type="submit" class="btn btn-sm btn-accent">Guardar</button>
      </form>` : ''}

      ${anyHist ? `
      <section class="card">
        <div class="card-head">
          <h2>Quanto gastaste por mês?</h2>
          ${r.limit ? '<span class="legend-ref"><i></i>limite</span>' : ''}
        </div>
        ${divergingColumnsHtml(rows, (v) => formatKzCompact(v).replace('Kz ', ''), { ref: r.limit })}
        <p class="card-note">${avg ? `Nos meses anteriores gastaste em média ${formatKz(avg)}. ` : ''}${rows.some((x) => x.bad) ? 'A vermelho, os meses acima do limite. ' : ''}Toca num mês para ver o valor.</p>
      </section>` : ''}

      <section class="card">
        <div class="card-head"><h2>Gastos em ${monthName(mKey).toLowerCase()} <span class="section-head__n">${txs.length}</span></h2></div>
        <div id="bdTxs"></div>
      </section>
    </div>`);
  const viz = qs('[data-viz]', body);
  if (viz) wireTips(viz);
  const list = qs('#bdTxs', body);
  if (!txs.length) list.appendChild(el('<p class="card-note">Nenhum gasto nesta categoria.</p>'));
  txs.forEach((t) => list.appendChild(transactionRow(t)));

  const form = qs('#bdLimit', body);
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = parseFloat(form.limit.value) || 0;
      const next = { ...limitsFor(mKey) };
      if (v > 0) next[name] = v; else delete next[name];
      await savePlan(mKey, next);
      await loadState();
      closeSheet();
      render();
      showToast(v > 0 ? `${name}: limite de ${formatKz(v)}` : `${name}: sem limite`);
    });
  }
  openSheet(escapeHtml(name), body);
}
