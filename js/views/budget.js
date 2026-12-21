/* =========================================================
   views/budget.js — O plano do dia a dia (já não é um separador: vive nas Análises e na página da categoria).
   • planCard: o cartão "Podes gastar por dia" do mês nas Análises (ou "Cumpriste o plano?" num mês passado;
     sem plano, o convite para o fazer).
   • openCatsSheet: o plano do mês (folha) — as categorias com limite, as sem limite, o ritmo e os meses anteriores.
   • openBudgetPlanSheet: planear o mês (os limites todos, e se cabe no que entra).
   • openLimitSheet: o limite de uma categoria (a partir da página dela), com a média como sugestão.
   O plano conta só o dia a dia: as contas fixas (gastos ligados a uma recorrente) ficam de fora.
   ========================================================= */

import { budgetOverview, categoryHistory, limitsFor, monthPace, planFor, planHistory, planTotal, savePlan, suggestedLimits } from '../core/budget.js';
import { ADJUST_CAT, SUPPORT_CAT } from '../core/constants.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { catList } from '../core/finance-selectors.js';
import { currentMonthKey, formatKz, formatKzShort, formatNum, formatPct, shiftMonth, todayISO } from '../core/format.js';
import { iconAlert, iconCheck, iconOver } from '../core/icons.js';
import { recurringSplit } from '../core/rec-insights.js';
import { UI, loadState } from '../core/state.js';
import { render } from '../router.js';
import { onSubmit } from '../ui/form.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { catDotHtml } from '../ui/widgets.js';
import { burnupHtml, planColumnsHtml, wireTips } from '../ui/viz.js';
import { plural, listText, head, answer, more, monthName, monthLow as low, mon3, compact as short } from '../ui/text.js';

const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);
const r100 = (v) => Math.floor(v / 100) * 100;
const r1000 = (v) => Math.round(v / 1000) * 1000;
/** Valor de cartão sem "Kz" (curto ou por extenso, como a pessoa escolheu). */
const kzs = (v, sign) => formatKzShort(v, sign).replace('Kz ', '');
const STATUS_COLOR = { over: 'var(--neg)', ahead: 'var(--warn)' };

/** Barra de ritmo de uma categoria: preenchimento = gasto/limite; o traço = onde o mês vai ("hoje"). */
function paceBarHtml(spent, limit, progress, status) {
  const showMark = progress > 0 && progress < 1;
  return `
    <div class="pace">
      <div class="pace__track"><div class="pace__fill" style="width:${pct(spent, limit)}%;background:${STATUS_COLOR[status] || 'var(--accent-line)'}"></div></div>
      ${showMark ? `<div class="pace__mark" style="left:${(progress * 100).toFixed(1)}%"></div>` : ''}
    </div>`;
}

/** Estado do plano: sempre com ícone e palavra (nunca só a cor). */
function statusBadge(status, closed) {
  if (status === 'over') return `<b class="badge badge--warn">${iconOver}além do plano</b>`;
  if (status === 'ahead') return `<b class="badge badge--warn">${iconAlert}acima do ritmo</b>`;
  return `<b class="badge">${iconCheck}${closed ? 'cumprido' : 'a tempo'}</b>`;
}

/* ======================= O cartão nas Análises ======================= */

/** "Podes gastar por dia" do mês `mKey` (≤ hoje). null num mês passado sem plano. */
export function planCard(mKey, today = todayISO()) {
  const cur = today.slice(0, 7);
  const o = budgetOverview(mKey);
  if (!o.hasPlan || o.total <= 0) {
    if (mKey !== cur) return null;
    const avg = planTotal(suggestedLimits(mKey));
    return el(`
      <section class="card an-plan" aria-label="Plano do dia a dia">
        <div class="an-top"><p class="card__q">Podes gastar por dia</p></div>
        <p class="card__a">Ainda sem plano para o dia a dia.</p>
        <p class="card__b">${avg ? `Costumas gastar <b class="v">${formatKz(avg)}</b> por mês, sem as contas fixas.` : 'Põe um limite por categoria e o app diz quanto podes gastar por dia.'}</p>
        <button type="button" class="btn btn-block an-plan__btn" data-action="budget-plan" data-month="${mKey}">Planear o mês</button>
      </section>`);
  }
  const past = mKey < cur;
  const over = o.left < 0;
  const status = over ? 'over' : o.status;
  const big = over ? `<span class="v">${kzs(-o.left)}</span><small>Kz além do plano</small>`
    : past ? `<span class="v">${kzs(o.left)}</span><small>Kz sobraram</small>`
    : `<span class="v">${kzs(o.perDay)}</span><small>Kz por dia, ${plural(o.daysLeft, 'dia', 'dias')}</small>`;
  const color = status === 'over' || status === 'ahead' ? 'var(--warn)' : 'var(--accent-line)';
  const mark = !past && o.progress > 0 && o.progress < 1;
  return el(`
    <section class="card an-plan" aria-label="${past ? 'Cumpriste o plano' : 'Quanto podes gastar por dia'}">
      <div class="an-top"><p class="card__q">${past ? 'Cumpriste o plano?' : 'Podes gastar por dia'}</p>${statusBadge(status, past)}</div>
      <p class="an-plan__big">${big}</p>
      <div class="an-pace" role="img" aria-label="Gastaste ${formatKz(o.spentAll)} de ${formatKz(o.total)} no dia a dia${mark ? `; o mês vai em ${formatPct(o.progress * 100)}` : ''}">
        <span class="an-pace__track"><i style="width:${pct(o.spentAll, o.total).toFixed(1)}%;background:${color}"></i></span>
        ${mark ? `<span class="an-pace__mark" style="left:${(o.progress * 100).toFixed(1)}%"></span>` : ''}
      </div>
      <div class="an-pace__key"><span><span class="v">${kzs(o.spentAll)}</span> de <span class="v">${kzs(o.total)}</span></span><span>${mark ? 'hoje' : ''}</span></div>
      ${more('Ver o plano do mês', `data-action="budget-cats" data-month="${mKey}"`)}
    </section>`);
}

/* ======================= O plano do mês (folha) ======================= */

/** As categorias com limite, as que pedem atenção primeiro: { rows, html(r), text }. null se nenhuma. */
function catsParts(o, mKey, today) {
  const cur = today.slice(0, 7);
  const order = { over: 0, ahead: 1, ok: 2 };
  const rows = o.rows.filter((r) => r.limit > 0).sort((a, b) => mKey > cur ? b.limit - a.limit : order[a.status] - order[b.status] || b.pct - a.pct);
  if (!rows.length) return null;
  const past = mKey < cur, future = mKey > cur;
  const fig = (r) => r.status === 'over' ? `<b class="bd-cat__fig bd-cat__fig--warn">${iconOver}<span class="v">${formatNum(-r.left)}</span> além</b>`
    : r.status === 'ahead' ? `<b class="bd-cat__fig bd-cat__fig--warn">${iconAlert}acima do ritmo</b>`
      : future ? `<b class="bd-cat__fig"><span class="v">${formatNum(r.limit)}</span></b>` : `<b class="bd-cat__fig"><span class="v">${formatNum(r.left)}</span> ${past ? 'sobraram' : 'livres'}</b>`;
  const note = (r) => future ? (o.total ? `${formatPct((r.limit / o.total) * 100)} do plano` : '') : `<span class="v">${formatNum(r.spent)}</span> de <span class="v">${formatNum(r.limit)}</span>`;
  const html = (r) => `
    <button type="button" class="bd-cat" data-action="budget-cat" data-cat="${escapeHtml(r.name)}" data-close-sheet>
      ${catDotHtml(r.name, 'expense', 'sm')}
      <span class="bd-cat__body">
        <span class="bd-cat__top"><b class="bd-cat__name">${escapeHtml(r.name)}</b>${fig(r)}</span>
        ${future ? '' : paceBarHtml(r.spent, r.limit, o.progress, r.status === 'over' ? 'ahead' : r.status)}
        <small>${note(r)}</small>
      </span>
    </button>`;
  const overs = rows.filter((r) => r.status === 'over').length, aheads = rows.filter((r) => r.status === 'ahead').length;
  let text;
  if (future) text = `${plural(rows.length, 'categoria tem', 'categorias têm')} limite.`;
  else if (past) text = !overs ? `Cumpriste em todas as ${rows.length}.` : `${overs} de ${rows.length} foram além do limite.`;
  else {
    const bits = [];
    if (overs) bits.push(`${overs} além do limite`);
    if (aheads) bits.push(`${aheads} acima do ritmo`);
    text = bits.length ? `${bits.join(' e ')}; ${rows.length - overs - aheads === 0 ? 'nenhuma vai a tempo' : 'as outras vão a tempo'}.` : 'Todas vão a tempo.';
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }
  return { rows, html, text };
}

/** As categorias com gasto e sem limite: a lista e a frase. null se não há. */
function outsideParts(o, mKey, today) {
  const rows = o.rows.filter((r) => !r.limit && r.spent > 0 && r.name !== ADJUST_CAT).sort((a, b) => b.spent - a.spent);
  if (!rows.length) return null;
  const avg = suggestedLimits(mKey);
  const total = rows.reduce((s, r) => s + r.spent, 0);
  const list = rows.map((r) => `
    <button type="button" class="bd-cat" data-action="budget-cat" data-cat="${escapeHtml(r.name)}" data-close-sheet>
      ${catDotHtml(r.name, 'expense', 'sm')}
      <span class="bd-cat__body"><b class="bd-cat__name">${escapeHtml(r.name)}</b>${avg[r.name] ? `<small>média <span class="v">${formatNum(avg[r.name])}</span></small>` : ''}</span>
      <b class="bd-cat__fig"><span class="v">${formatNum(r.spent)}</span></b>
    </button>`).join('');
  let text = `<span class="v">${formatKz(total)}</span> sem limite, que também contam no plano.`;
  const odd = rows.find((r) => avg[r.name] && r.spent > avg[r.name] * 1.5);
  if (odd && mKey === today.slice(0, 7)) text += ` Em ${escapeHtml(odd.name)} já vais acima do costume.`;
  return { list, text };
}

/** Vais chegar ao fim do mês? O gasto dia a dia contra o plano. */
function paceCard(o, mKey, today, p) {
  if (!p.cum.length || !p.spent) return null;
  const live = mKey === today.slice(0, 7);
  const aria = `Gasto do dia a dia acumulado: ${formatKz(p.spent)} até ${live ? 'hoje' : `dia ${p.dim}`}; plano de ${formatKz(o.total)}${live && p.proj != null ? `; a este ritmo, ${formatKz(r1000(p.proj))} no fim do mês` : ''}.`;
  const legend = `
    <div class="an-keys">
      <span><i class="bd-key"></i>${live ? 'gastaste' : 'gasto'}</span>
      ${live && p.proj != null ? '<span><i class="bd-key bd-key--proj"></i>a este ritmo</span>' : ''}
      <span><i class="bd-key bd-key--pace"></i>ritmo certo para o plano</span>
    </div>`;
  let text, tone = '';
  if (!live) {
    text = p.overDay ? `O plano acabou no <b>dia ${p.overDay}</b> e o mês fechou ${formatKz(p.spent - o.total)} acima.` : `Ficaste dentro do plano: sobraram <b>${formatKz(o.total - p.spent)}</b>.`;
    tone = p.overDay ? 'warn' : '';
  } else if (p.overDay) {
    text = `O plano acabou no <b>dia ${p.overDay}</b>.${p.proj == null ? '' : ` A este ritmo, o mês fecha nos ${formatKz(r1000(p.proj))}.`}`;
    tone = 'warn';
  } else if (p.proj == null || p.tDay < 5) {
    text = 'Ainda é cedo: o ritmo do mês fica claro daqui a uns dias.';
  } else if (p.crossDay) {
    text = `<b>A este ritmo, não.</b> A gastar como até agora (${formatKz(r100(p.rate))} por dia), o plano acaba no <b>dia ${p.crossDay}</b>. Com <b>${formatKz(o.perDay)} por dia</b>, chegas a ${p.dim} dentro do plano.`;
    tone = 'warn';
  } else {
    text = `<b>Sim.</b> A gastar como até agora (${formatKz(r100(p.rate))} por dia) acabas o mês nos ${formatKz(r1000(p.proj))}: sobram cerca de ${formatKz(r1000(o.total - p.proj))} do plano.`;
  }
  return `
    <section class="an-sheetblock" aria-label="${live ? 'Vais chegar ao fim do mês' : 'Como correu o mês'}">
      ${head(live ? 'Vais chegar ao fim do mês?' : 'Como correu o mês?', live ? 'O que já gastaste, dia a dia, e para onde vais a este ritmo' : 'O que gastaste, dia a dia, contra o plano')}
      ${burnupHtml(p, o.total, short, { aria })}
      ${legend}
      ${answer(text, tone)}
    </section>`;
}

/** Costumas cumprir o plano? O gasto do dia a dia nos últimos 6 meses. */
function historyCard(mKey, today, o) {
  const live = mKey === today.slice(0, 7);
  const hist = planHistory(mKey, 6);
  const before = hist.slice(0, -1).filter((h) => h.spent > 0);
  if (before.length < 2) return null;
  const rows = hist.map((h) => {
    const current = h.key === mKey;
    return {
      label: mon3(h.key), value: h.spent, plan: h.plan, current, bad: h.plan > 0 && h.spent > h.plan,
      tip: `${monthName(h.key)}${current && live ? ' (até hoje)' : ''}: ${formatKz(h.spent)}${h.plan ? ` de ${formatKz(h.plan)}` : ', sem plano'}`
    };
  });
  const recent = before.slice(-3);
  const avg = r1000(recent.reduce((s, h) => s + h.spent, 0) / recent.length);
  const withPlan = before.filter((h) => h.plan > 0);
  const overs = withPlan.filter((h) => h.spent > h.plan);
  let text;
  if (withPlan.length) {
    const months = `<b>${listText(overs.map((h) => low(h.key)))}</b>`;
    text = !overs.length ? `Cumpriste o plano em ${withPlan.length === 1 ? 'o mês' : `todos os ${withPlan.length} meses`} com plano.`
      : overs.length === withPlan.length
        ? (withPlan.length === 1 ? `Em ${months}, o único mês com plano, foste além dele.` : `Nos ${withPlan.length} meses com plano foste além dele: ${months}.`)
        : `Cumpriste o plano em ${withPlan.length - overs.length} de ${withPlan.length} meses; foste além em ${months}.`;
  } else text = 'Antes não tinhas plano.';
  text += ` Gastas em média <b>${formatKz(avg)}</b> por mês no dia a dia.`;
  if (o.hasPlan && o.total && live) {
    const plan = `O plano de ${low(mKey)} (${formatKz(o.total)})`;
    text += o.total < avg ? ` ${plan} fica ${formatKz(avg - o.total)} abaixo disso: vai exigir cortar.`
      : o.total > avg * 1.3 ? ` ${plan} está bem acima disso: tens folga, ou podes apertá-lo e guardar a diferença.`
      : ` ${plan} está um pouco acima disso: é realista.`;
  }
  return `
    <section class="an-sheetblock" aria-label="Costumas cumprir o plano">
      ${head('Costumas cumprir o plano?', 'O gasto do dia a dia nos últimos meses. Toca num mês para ver o valor.')}
      ${planColumnsHtml(rows, short)}
      <div class="an-keys">
        <span><i class="bd-key bd-key--tick"></i>plano</span>
        <span><i class="bd-key bd-key--over"></i>além do plano</span>
      </div>
      ${answer(text)}
    </section>`;
}

/** O plano do mês UI.budgetMonth: como vai, cada categoria, o ritmo e os meses anteriores; daqui muda-se o plano. */
export function openCatsSheet() {
  const today = todayISO();
  const cur = today.slice(0, 7);
  const mKey = UI.budgetMonth;
  const o = budgetOverview(mKey);
  const x = catsParts(o, mKey, today);
  const out = mKey > cur ? null : outsideParts(o, mKey, today);
  const sup = o.rows.find((r) => r.name === SUPPORT_CAT);
  const next = shiftMonth(cur, 1);
  const body = el(`
    <div class="stack an-plansheet">
      <div>
        <p class="card__a">Gastaste <span class="v">${formatKz(o.spentAll)}</span> de <span class="v">${formatKz(o.total)}</span> no dia a dia.</p>
        <p class="card__b">${o.left >= 0 ? `${mKey < cur ? 'Sobraram' : 'Restam'} <b class="v">${formatKz(o.left)}</b>${mKey === cur ? ` para ${plural(o.daysLeft, 'dia', 'dias')}` : ''}.` : `Foste <b class="v">${formatKz(-o.left)}</b> além do plano.`}${sup && sup.spent ? ` Conta com <span class="v">${formatKz(sup.spent)}</span> de apoio a pessoas.` : ''}</p>
      </div>
      ${x ? `<section class="an-sheetblock" aria-label="Categorias com limite">${head('Como vão as categorias?')}<p class="card__b">${x.text}</p><div class="bd-cats">${x.rows.map(x.html).join('')}</div></section>` : ''}
      ${out ? `<section class="an-sheetblock" aria-label="Sem limite">${head('Sem limite')}<p class="card__b">${out.text}</p><div class="bd-cats">${out.list}</div></section>` : ''}
      ${paceCard(o, mKey, today, monthPace(mKey, o.total, today)) || ''}
      ${historyCard(mKey, today, o) || ''}
      ${mKey >= cur ? `
      <div class="sheet-actions">
        <button type="button" class="btn btn-accent btn-block" data-action="budget-plan" data-month="${mKey}">Ajustar o plano</button>
        <button type="button" class="btn btn-block" data-action="budget-plan" data-month="${next}">Planear ${low(next)}</button>
      </div>` : ''}
    </div>`);
  openSheet(`Plano de ${low(mKey)}`, body);
  qsa('[data-viz]', body).forEach(wireTips);
}

/* ======================= Planear o mês ======================= */

/** fill: 'avg' começa com a média dos últimos meses, 'blank' vazio; sem fill, o plano atual (ou a média). */
export function openBudgetPlanSheet(fill) {
  const mKey = UI.budgetMonth;
  const cur = currentMonthKey();
  if (mKey < cur) { showToast('Os meses passados ficam como estavam', 'warn'); return; }
  const has = planFor(mKey);
  const limits = limitsFor(mKey);
  const sugg = suggestedLimits(mKey);
  const start = fill === 'avg' ? sugg : fill === 'blank' ? {} : has ? limits : sugg;
  const spent = budgetOverview(mKey).rows.reduce((m, r) => ({ ...m, [r.name]: r.spent }), {});
  const avgTotal = planTotal(sugg);
  const free = recurringSplit().free;
  const hasIn = recurringSplit().inTotal > 0;
  const all = [...new Set([...catList('expense').map((c) => c.name), ...Object.keys(limits)])].filter((n) => n !== ADJUST_CAT);
  // Primeiro o que costumas gastar ou já tem limite; o resto (quase só recorrentes ou nunca usado) fica dobrado.
  const main = all.filter((n) => sugg[n] || limits[n] || spent[n]).sort((a, b) => (sugg[b] || 0) - (sugg[a] || 0) || (limits[b] || 0) - (limits[a] || 0));
  const rest = all.filter((n) => !main.includes(n));
  const row = (n) => {
    const bits = [sugg[n] ? `média ${formatNum(sugg[n])}` : '', mKey === cur && spent[n] ? `este mês ${formatNum(spent[n])}` : ''].filter(Boolean).map((b) => `<span class="v">${b}</span>`).join(' · ');
    return `
      <label class="bd-plan-row">
        ${catDotHtml(n, 'expense', 'sm')}
        <span class="bd-plan-row__name">${escapeHtml(n)}${bits ? `<small>${bits}</small>` : ''}</span>
        <span class="bd-plan-row__field"><input class="input" type="number" inputmode="decimal" min="0" step="1000" data-cat="${escapeHtml(n)}" value="${start[n] || ''}" placeholder="sem limite" aria-label="Limite para ${escapeHtml(n)}"></span>
      </label>`;
  };

  const form = el(`
    <form class="stack" id="bdPlan">
      <section class="bd-roombox" aria-live="polite">
        <p class="card__q">${hasIn ? 'O plano cabe no que entra?' : 'Quanto vais gastar no dia a dia?'}</p>
        <p class="card__a" id="bdAns"></p>
        ${hasIn ? '<div class="segbar bd-roombar" id="bdBar"></div>' : ''}
        <p class="card__b" id="bdNote"></p>
      </section>
      ${avgTotal ? `<button type="button" class="btn btn-block" id="bdSuggest">Usar o que costumas gastar · <span class="v">${formatNum(avgTotal)}</span></button>` : ''}
      <div class="bd-plan-list">${main.map(row).join('')}</div>
      ${rest.length ? `<details class="bd-more"><summary>Mais ${plural(rest.length, 'categoria', 'categorias')}</summary><div class="bd-plan-list">${rest.map(row).join('')}</div></details>` : ''}
      <p class="t-foot">Em branco fica sem limite. As recorrentes, como a renda, já estão contadas à parte.</p>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Guardar plano</button></div>
    </form>`);
  const inputs = qsa('[data-cat]', form);
  const ansEl = qs('#bdAns', form), noteEl = qs('#bdNote', form), barEl = qs('#bdBar', form);
  const sync = () => {
    const total = inputs.reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
    if (hasIn) {
      const save = free - total;
      barEl.innerHTML = [
        total ? `<span style="flex:${Math.min(total, Math.max(free, 0)) || total} 1 0;background:var(--p-out)"></span>` : '',
        save > 0 ? `<span style="flex:${save} 1 0;background:var(--p-in)"></span>` : '',
        save < 0 ? `<span style="flex:${-save} 1 0;background:var(--warn)"></span>` : ''
      ].join('') || '<span style="flex:1 1 0;background:var(--surface-3)"></span>';
      ansEl.textContent = save >= 0 ? `Sim, sobram ${formatKz(save)} por mês para guardar.` : `Ainda não: passa ${formatKz(-save)} do que fica livre.`;
      noteEl.innerHTML = `O plano usa <b class="v">${formatKz(total)}</b> dos <b class="v">${formatKz(free)}</b> que ficam livres depois das recorrentes.`;
    } else {
      ansEl.textContent = total ? `${formatKz(total)} por mês.` : 'Ainda sem limites.';
      noteEl.textContent = avgTotal ? `Gastas em média ${formatKz(avgTotal)} por mês no dia a dia.` : '';
    }
  };
  inputs.forEach((i) => i.addEventListener('input', sync));
  const sBtn = qs('#bdSuggest', form);
  if (sBtn) sBtn.addEventListener('click', () => { inputs.forEach((i) => { i.value = sugg[i.dataset.cat] || ''; }); sync(); });
  sync();

  onSubmit(form, async () => {
    const next = {};
    inputs.forEach((i) => { const v = parseFloat(i.value); if (v > 0) next[i.dataset.cat] = v; });
    await savePlan(mKey, next);
    await loadState();
    closeSheet();
    render();
    showToast(Object.keys(next).length ? `Plano guardado: ${formatKz(planTotal(next))}` : 'Plano sem limites');
  });
  openSheet(`Plano de ${low(mKey)}`, form);
}

/* ======================= O limite de uma categoria ======================= */

/** Mudar (ou pôr, ou tirar) o limite de uma categoria, a partir do mês atual. A média sugere o valor. */
export function openLimitSheet(name) {
  const cur = currentMonthKey();
  const limit = limitsFor(cur)[name] || 0;
  const avg = suggestedLimits(cur)[name] || 0;
  const hist = categoryHistory(name, cur, 6);
  const before = hist.slice(0, -1).filter((h) => h.spent > 0);
  const top = before.length ? Math.ceil(Math.max(...before.map((h) => h.spent)) / 1000) * 1000 : 0;
  const overs = hist.filter((h) => h.limit > 0 && h.spent > h.limit && h.month !== cur);
  const mean = before.length ? r100(before.reduce((s, h) => s + h.spent, 0) / before.length) : 0;
  const chip = (v, label, on) => `<button type="button" class="chip${on ? ' active' : ''}" data-fill="${v}" aria-pressed="${on}">${label}</button>`;
  const chips = [
    avg ? chip(avg, `Média · <span class="v">${kzs(avg)}</span>`, limit === avg) : '',
    top && top !== avg ? chip(top, `Maior mês · <span class="v">${kzs(top)}</span>`, limit === top) : '',
    limit && limit !== avg && limit !== top ? chip(limit, `<span class="v">${kzs(limit)}</span>`, true) : '',
    limit ? chip('', 'Sem limite', false) : ''
  ].join('');
  const form = el(`
    <form class="stack" id="bdLimit">
      <p class="card__b">Vale a partir de ${low(cur)}. Conta só o dia a dia: as contas fixas de ${escapeHtml(name)} ficam de fora.</p>
      <div class="field">
        <label for="bdLimitIn">Limite por mês</label>
        <input class="input" id="bdLimitIn" type="number" inputmode="decimal" min="0" step="1000" name="limit" value="${limit || ''}" placeholder="Sem limite">
      </div>
      ${chips ? `<div class="chip-group" role="group" aria-label="Sugestões">${chips}</div>` : ''}
      ${mean ? `<p class="t-foot">Nos últimos meses gastaste em média <span class="v">${formatKz(mean)}</span>${overs.length ? `; foste além do limite em ${listText(overs.map((h) => low(h.month)))}` : ''}.</p>` : ''}
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Guardar</button></div>
    </form>`);
  qsa('[data-fill]', form).forEach((b) => b.addEventListener('click', () => {
    form.limit.value = b.dataset.fill;
    qsa('[data-fill]', form).forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
  }));
  onSubmit(form, async () => {
    const v = parseFloat(form.limit.value) || 0;
    const next = { ...limitsFor(cur) };
    if (v > 0) next[name] = v; else delete next[name];
    await savePlan(cur, next);
    await loadState();
    closeSheet();
    render();
    showToast(v > 0 ? `${name}: limite de ${formatKz(v)}` : `${name}: sem limite`);
  });
  openSheet(limit ? `Limite de ${escapeHtml(name)}` : `Pôr limite em ${escapeHtml(name)}`, form);
}
