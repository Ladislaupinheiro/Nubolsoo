/* =========================================================
   views/budget.js — Orçamento: o plano para o dia a dia, dentro do que sobra das recorrentes.
   O mês: "Quanto podes gastar por dia?" → "Vais chegar ao fim do mês?" (o ritmo, dia a dia) →
   "Onde estás a gastar mais depressa?" (cada categoria; no fim, as que não têm limite) → "Costumas cumprir o plano?".
   Se o plano cabe no que entra vê-se ao editá-lo (folha do plano), que é onde se decide.
   Uma categoria (UI.budgetCat): como vai, se é normal gastar isto, o limite certo e onde foi.
   Sem plano: quanto tens livre, o que costumas gastar e criar o plano com a média.
   Cada título é a pergunta que o cartão responde; a frase no fim é a resposta.
   ========================================================= */

import { budgetOverview, categoryHistory, limitsFor, monthPace, planFor, planHistory, planTotal, savePlan, suggestedLimits } from '../core/budget.js';
import { ADJUST_CAT, SUPPORT_CAT } from '../core/constants.js';
import { colorVar } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { catColor, catList, txForMonth } from '../core/finance-selectors.js';
import { currentMonthKey, daysInMonth, formatKz, formatNum, todayISO } from '../core/format.js';
import { iconAlert, iconCheck, iconChevronLeft, iconChevronRight, iconOver } from '../core/icons.js';
import { recurringSplit } from '../core/rec-insights.js';
import { UI, loadState } from '../core/state.js';
import { render } from '../router.js';
import { onSubmit } from '../ui/form.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { catDotHtml } from '../ui/widgets.js';
import { burnupHtml, divergingColumnsHtml, planColumnsHtml, wireTips } from '../ui/viz.js';
import { transactionRow } from './transactions.js';
import { plural, listText, head, answer, ask, more, monthName, monthLow as low, mon3, compact as short } from '../ui/text.js';

const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);
const r100 = (v) => Math.floor(v / 100) * 100;
const r1000 = (v) => Math.round(v / 1000) * 1000;
const STATUS_COLOR = { over: 'var(--neg)', ahead: 'var(--warn)' };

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
  if (status === 'over') return `<b class="badge badge--bad">${iconOver}além do plano</b>`;
  if (status === 'ahead') return `<b class="badge badge--warn">${iconAlert}acima do ritmo</b>`;
  return `<b class="badge badge--good">${iconCheck}${closed ? 'cumprido' : 'a tempo'}</b>`;
}

const navHtml = (mKey, today, daysLeft) => `
  <div class="mv-nav">
    <button type="button" class="icon-btn" data-action="budget-month-prev" aria-label="Mês anterior">${iconChevronLeft}</button>
    <div class="mv-nav__label"><b>${monthName(mKey)}${mKey.slice(0, 4) !== today.slice(0, 4) ? ` ${mKey.slice(0, 4)}` : ''}</b><span>${mKey === today.slice(0, 7) ? `hoje é dia ${Number(today.slice(8, 10))} · ${daysLeft > 1 ? `faltam ${daysLeft} dias` : 'último dia'}` : mKey < today.slice(0, 7) ? 'já passou' : 'ainda não chegou'}</span></div>
    <button type="button" class="icon-btn" data-action="budget-month-next" aria-label="Mês seguinte">${iconChevronRight}</button>
  </div>`;

/* ======================= Ecrã ======================= */

export function renderBudget(main) {
  if (UI.budgetCat) { renderCategory(main); return; }
  const today = todayISO();
  const cur = today.slice(0, 7);
  const mKey = UI.budgetMonth;
  const o = budgetOverview(mKey);
  const wrap = el('<div class="stack an"></div>');
  main.appendChild(wrap);
  wrap.appendChild(el(navHtml(mKey, today, o.daysLeft)));
  const add = (node) => { if (node) wrap.appendChild(node); };

  if (!o.hasPlan || o.total <= 0) {
    if (mKey >= cur) renderNoPlan(wrap, mKey, today, o);
    else {
      add(el(`
        <section class="card" aria-label="Gasto do dia a dia em ${low(mKey)}">
          <p class="card__q">Quanto gastaste no dia a dia?</p>
          <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(o.spentAll)}</p>
          <p class="card__b">Não havia plano em ${low(mKey)}.</p>
        </section>`));
      add(outsideCard(o, mKey, today));
      add(historyCard(mKey, today, o));
    }
  } else {
    // Duas perguntas no ecrã: quanto podes gastar por dia e como vão as categorias. O ritmo e os meses
    // anteriores abrem numa folha ("Ver o ritmo do mês"); a lista inteira noutra ("Ver todas").
    add(dayCard(o, mKey, today, monthPace(mKey, o.total, today)));
    add(catsCard(o, mKey, today) || outsideCard(o, mKey, today));
  }
  qsa('[data-viz]', wrap).forEach(wireTips);
}

/* ======================= Quanto podes gastar por dia? ======================= */

/** Mudar o plano: dentro do cartão principal, a partir do mês atual (os passados ficam como estavam). */
const planBtn = '<button type="button" class="btn btn-block rc-soft" data-action="budget-plan">Ajustar o plano</button>';

function dayCard(o, mKey, today, pace) {
  const cur = today.slice(0, 7);
  const bar = `
    <div class="bd-used"><span>Gastaste <b>${formatNum(o.spentAll)}</b> de ${formatNum(o.total)}</span><span>${Math.round((o.spentAll / o.total) * 100)}%</span></div>
    ${paceBarHtml(o.spentAll, o.total, o.progress, o.left < 0 ? 'over' : o.status, true)}`;
  // Nas Análises o apoio a pessoas está à parte; no plano conta: diz-se quanto, para os dois ecrãs baterem certo.
  const sup = o.rows.find((r) => r.name === SUPPORT_CAT);
  const withSup = sup && sup.spent ? ` Conta com ${formatKz(sup.spent)} de apoio a pessoas.` : '';
  const paceLink = pace.cum.length && pace.spent ? more('Ver o ritmo do mês', 'data-action="budget-pace"') : '';

  if (mKey > cur) {
    const same = planFor(mKey).month !== mKey;
    return el(`
      <section class="card" aria-label="Plano de ${low(mKey)}">
        <p class="card__q">Quanto podes gastar em ${low(mKey)}?</p>
        <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(o.total)}</p>
        <p class="card__b">Cerca de <b>${formatKz(r100(o.total / daysInMonth(mKey)))} por dia</b>. ${same ? `É o plano de agora; podes mudá-lo a partir de ${low(mKey)}.` : `Começa a contar a 1 de ${low(mKey)}.`}</p>
        ${planBtn}
      </section>`);
  }
  if (mKey < cur) {
    const ok = o.left >= 0;
    return el(`
      <section class="card" aria-label="Cumpriste o plano">
        <div class="bd-hero__top"><p class="card__q">Cumpriste o plano?</p>${statusBadge(ok ? 'ok' : 'over', true)}</div>
        <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(Math.abs(o.left))} <small>${ok ? 'sobraram' : 'além do plano'}</small></p>
        ${bar}
        <p class="card__b">${ok ? 'Sim' : 'Não'}: gastaste ${formatKz(o.spentAll)} de ${formatKz(o.total)} no dia a dia${!ok && pace.overDay ? `; o plano acabou no dia ${pace.overDay}` : ''}.${withSup}</p>
        ${paceLink}
      </section>`);
  }
  if (o.left < 0) {
    return el(`
      <section class="card" aria-label="Quanto podes gastar por dia">
        <div class="bd-hero__top"><p class="card__q">Quanto podes gastar por dia?</p>${statusBadge('over')}</div>
        <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(-o.left)} <small>além do plano</small></p>
        ${bar}
        <p class="card__b">Faltam ${plural(o.daysLeft, 'dia', 'dias')}: o essencial chega para não ir mais longe.${withSup}</p>
        ${paceLink}
        ${planBtn}
      </section>`);
  }
  const ahead = o.status === 'ahead';
  return el(`
    <section class="card" aria-label="Quanto podes gastar por dia">
      <div class="bd-hero__top"><p class="card__q">Quanto podes gastar por dia?</p>${statusBadge(o.status)}</div>
      <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(o.perDay)} <small>por dia</small></p>
      ${bar}
      <p class="card__b">Restam <b>${formatKz(o.left)}</b> para ${plural(o.daysLeft, 'dia', 'dias')}.${ahead && pace.crossDay ? ` A este ritmo, o plano acaba no dia ${pace.crossDay}.` : ahead ? ' Vais um pouco à frente do mês.' : ' Vais a tempo.'}${withSup}</p>
      ${paceLink}
      ${planBtn}
    </section>`);
}

/** O ritmo do mês (folha): o gasto dia a dia contra o plano e, por baixo, os meses anteriores. */
export function openPaceSheet() {
  const today = todayISO();
  const mKey = UI.budgetMonth;
  const o = budgetOverview(mKey);
  const body = el('<div class="stack"></div>');
  [paceCard(o, mKey, today, monthPace(mKey, o.total, today)), historyCard(mKey, today, o)].filter(Boolean).forEach((c) => {
    c.classList.add('card--flat');
    body.appendChild(c);
  });
  openSheet(`O ritmo de ${low(mKey)}`, body);
  qsa('[data-viz]', body).forEach(wireTips);
}

/* ======================= Vais chegar ao fim do mês? ======================= */

function paceCard(o, mKey, today, p) {
  if (!p.cum.length || !p.spent) return null;
  const live = mKey === today.slice(0, 7);
  const aria = `Gasto do dia a dia acumulado: ${formatKz(p.spent)} até ${live ? 'hoje' : `dia ${p.dim}`}; plano de ${formatKz(o.total)}${live && p.proj != null ? `; a este ritmo, ${formatKz(r1000(p.proj))} no fim do mês` : ''}.`;
  const legend = `
    <div class="rc-legend">
      <span><i class="bd-key"></i>${live ? 'gastaste' : 'gasto'}</span>
      ${live && p.proj != null ? '<span><i class="bd-key bd-key--proj"></i>a este ritmo</span>' : ''}
      <span><i class="bd-key bd-key--pace"></i>ritmo certo para o plano</span>
    </div>`;
  let text, tone = '';
  if (!live) {
    text = p.overDay ? `O plano acabou no <b>dia ${p.overDay}</b> e o mês fechou ${formatKz(p.spent - o.total)} acima.` : `Ficaste dentro do plano: sobraram <b>${formatKz(o.total - p.spent)}</b>.`;
    tone = p.overDay ? 'bad' : '';
  } else if (p.overDay) {
    text = `O plano acabou no <b>dia ${p.overDay}</b>.${p.proj == null ? '' : ` A este ritmo, o mês fecha nos ${formatKz(r1000(p.proj))}.`}`;
    tone = 'bad';
  } else if (p.proj == null || p.tDay < 5) {
    text = 'Ainda é cedo: o ritmo do mês fica claro daqui a uns dias.';
  } else if (p.crossDay) {
    text = `<b>A este ritmo, não.</b> A gastar como até agora (${formatKz(r100(p.rate))} por dia), o plano acaba no <b>dia ${p.crossDay}</b>. Com <b>${formatKz(o.perDay)} por dia</b>, chegas a ${p.dim} dentro do plano.`;
    tone = 'warn';
  } else {
    text = `<b>Sim.</b> A gastar como até agora (${formatKz(r100(p.rate))} por dia) acabas o mês nos ${formatKz(r1000(p.proj))}: sobram cerca de ${formatKz(r1000(o.total - p.proj))} do plano.`;
  }
  return el(`
    <section class="card" aria-label="${live ? 'Vais chegar ao fim do mês' : 'Como correu o mês'}">
      ${head(live ? 'Vais chegar ao fim do mês?' : 'Como correu o mês?', live ? 'O que já gastaste, dia a dia, e para onde vais a este ritmo' : 'O que gastaste, dia a dia, contra o plano')}
      ${burnupHtml(p, o.total, short, { aria })}
      ${legend}
      ${answer(text, tone)}
    </section>`);
}

/* ======================= Como vão as categorias? ======================= */

/** As categorias com limite, as que pedem atenção primeiro: { rows, html(r), text, title }. null se nenhuma. */
function catsParts(o, mKey, today) {
  const cur = today.slice(0, 7);
  const order = { over: 0, ahead: 1, ok: 2 };
  const rows = o.rows.filter((r) => r.limit > 0).sort((a, b) => mKey > cur ? b.limit - a.limit : order[a.status] - order[b.status] || b.pct - a.pct);
  if (!rows.length) return null;
  const past = mKey < cur, future = mKey > cur;
  const fig = (r) => r.status === 'over' ? `<b class="bd-cat__fig bd-cat__fig--bad">${iconOver}${formatNum(-r.left)} além</b>`
    : r.status === 'ahead' ? `<b class="bd-cat__fig bd-cat__fig--warn">${iconAlert}acima do ritmo</b>`
      : future ? `<b class="bd-cat__fig">${formatNum(r.limit)}</b>` : `<b class="bd-cat__fig">${formatNum(r.left)} ${past ? 'sobraram' : 'livres'}</b>`;
  const note = (r) => future ? (o.total ? `${Math.round((r.limit / o.total) * 100)}% do plano` : '') : `${formatNum(r.spent)} de ${formatNum(r.limit)}`;
  const html = (r) => `
    <button type="button" class="bd-cat" data-action="budget-cat" data-cat="${escapeHtml(r.name)}" data-close-sheet>
      ${catDotHtml(r.name, 'expense', 'sm')}
      <span class="bd-cat__body">
        <span class="bd-cat__top"><b class="bd-cat__name">${escapeHtml(r.name)}</b>${fig(r)}</span>
        ${future ? '' : paceBarHtml(r.spent, r.limit, o.progress, r.status)}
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
    text = bits.length ? `${bits.join(' e ')}; ${rows.length - overs - aheads === 0 ? 'nenhuma vai a tempo' : `as outras vão a tempo`}.` : 'Todas vão a tempo.';
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }
  const title = future ? 'Quanto para cada categoria?' : past ? 'Como correu cada categoria?' : 'Como vão as categorias?';
  return { rows, html, text, title };
}

function catsCard(o, mKey, today) {
  const x = catsParts(o, mKey, today);
  if (!x) return null;
  const out = mKey > today.slice(0, 7) ? null : outsideParts(o, mKey, today);
  const n = x.rows.length + (out ? out.count : 0);
  return el(`
    <section class="card" aria-label="${x.title}">
      ${ask(x.title, x.text)}
      <div class="bd-cats">${x.rows.slice(0, 5).map(x.html).join('')}</div>
      ${n > 5 ? more(`Ver todas (${n})`, 'data-action="budget-cats"') : out ? more('Ver as sem limite', 'data-action="budget-cats"') : ''}
    </section>`);
}

/** Todas as categorias do mês (folha): as do plano e, no fim, as que não têm limite. */
export function openCatsSheet() {
  const today = todayISO();
  const mKey = UI.budgetMonth;
  const o = budgetOverview(mKey);
  const x = catsParts(o, mKey, today);
  const out = mKey > today.slice(0, 7) ? null : outsideParts(o, mKey, today);
  openSheet(`Categorias de ${low(mKey)}`, el(`
    <div class="stack">
      ${x ? `<div><p class="card__a">${x.text}</p><div class="bd-cats">${x.rows.map(x.html).join('')}</div></div>` : ''}
      ${out ? `<div><p class="card__q">Sem limite</p><p class="card__b">${out.text}</p><div class="bd-cats">${out.list}</div></div>` : ''}
    </div>`));
}

/* ======================= E o que não está no plano? ======================= */

/** As categorias com gasto e sem limite: a lista e a frase. null se não há. */
function outsideParts(o, mKey, today) {
  const rows = o.rows.filter((r) => !r.limit && r.spent > 0).sort((a, b) => b.spent - a.spent);
  if (!rows.length) return null;
  const hasPlan = o.hasPlan && o.total > 0;
  const editable = mKey >= today.slice(0, 7);
  const avg = suggestedLimits(mKey);
  const total = rows.reduce((s, r) => s + r.spent, 0);
  const usual = (r) => avg[r.name] ? `média ${formatNum(avg[r.name])}` : '';
  // Com botão, o valor vai na linha de baixo; sem botão, fica à direita e a linha de baixo só leva a média.
  const smallFor = (r) => {
    const s = editable && hasPlan ? [formatNum(r.spent), usual(r)].filter(Boolean).join(' · ') : usual(r);
    return s ? `<small>${s}</small>` : '';
  };
  const list = rows.map((r) => `
    <div class="bd-cat">
      ${catDotHtml(r.name, 'expense', 'sm')}
      <span class="bd-cat__body"><b class="bd-cat__name">${escapeHtml(r.name)}</b>${smallFor(r)}</span>
      ${editable && hasPlan ? `<button type="button" class="rc-use" data-action="budget-cat" data-cat="${escapeHtml(r.name)}" data-close-sheet>Pôr limite</button>` : `<b class="bd-cat__fig">${formatNum(r.spent)}</b>`}
    </div>`).join('');
  const odd = rows.find((r) => avg[r.name] && r.spent > avg[r.name] * 1.5);
  let text = hasPlan ? `Sem limite: ${formatKz(total)}, que também contam nos ${formatKz(o.total)} do plano.` : `No total, ${formatKz(total)}.`;
  if (odd && mKey === today.slice(0, 7)) text += ` Em ${escapeHtml(odd.name)} já vais acima do costume (${formatKz(odd.spent)} contra ${formatKz(avg[odd.name])}).`;
  return { list, text, hasPlan, count: rows.length };
}

function outsideCard(o, mKey, today) {
  const x = outsideParts(o, mKey, today);
  if (!x) return null;
  const { list, text, hasPlan } = x;
  return el(`
    <section class="card" aria-label="Fora do plano">
      ${head(hasPlan ? 'E o que não está no plano?' : `Onde gastaste em ${low(mKey)}?`, hasPlan ? 'Categorias sem limite: também contam no plano' : '')}
      <div class="bd-cats">${list}</div>
      ${answer(text)}
    </section>`);
}

/* ======================= Costumas cumprir o plano? ======================= */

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
  const total = o.hasPlan ? o.total : 0;
  let text;
  if (withPlan.length) {
    const months = `<b>${listText(overs.map((h) => low(h.key)))}</b>`;
    text = !overs.length ? null
      : overs.length === withPlan.length
        ? (withPlan.length === 1 ? `Em ${months}, o único mês com plano, foste além dele.` : `Nos ${withPlan.length} meses com plano foste além dele: ${months}.`)
        : `Cumpriste o plano em ${withPlan.length - overs.length} de ${withPlan.length} meses; foste além em ${months}.`;
    text = text || `Cumpriste o plano em ${withPlan.length === 1 ? 'o mês' : `todos os ${withPlan.length} meses`} com plano.`;
  } else text = 'Antes não tinhas plano.';
  text += ` Gastas em média <b>${formatKz(avg)}</b> por mês no dia a dia.`;
  if (total && live) {
    const plan = `O plano de ${low(mKey)} (${formatKz(total)})`;
    text += total < avg ? ` ${plan} fica ${formatKz(avg - total)} abaixo disso: vai exigir cortar.`
      : total > avg * 1.3 ? ` ${plan} está bem acima disso: tens folga, ou podes apertá-lo e guardar a diferença.`
      : ` ${plan} está um pouco acima disso: é realista.`;
  }
  return el(`
    <section class="card" aria-label="Costumas cumprir o plano">
      ${head('Costumas cumprir o plano?', 'O gasto do dia a dia nos últimos meses. Toca num mês para ver o valor.')}
      ${planColumnsHtml(rows, short)}
      <div class="rc-legend">
        <span><i class="bd-key bd-key--tick"></i>plano</span>
        <span><i class="rc-key rc-seg--late"></i>além do plano</span>
      </div>
      ${answer(text)}
    </section>`);
}

/* ======================= Ainda sem plano ======================= */

function renderNoPlan(wrap, mKey, today, o) {
  const sp = recurringSplit(today);
  const sugg = suggestedLimits(mKey);
  const avgTotal = planTotal(sugg);
  const cats = Object.entries(sugg).sort((a, b) => b[1] - a[1]);
  // Sem histórico: um estado vazio, uma frase e uma ação.
  if (!cats.length) {
    wrap.appendChild(el(`
      <section class="empty card" data-first-use>
        <p class="display">Quanto queres gastar no dia a dia?</p>
        <p>Põe um limite por categoria; o app mostra quanto podes gastar por dia.</p>
        <button type="button" class="btn btn-accent" data-action="budget-plan">Planear o mês</button>
      </section>`));
    return;
  }
  // Com histórico: a resposta (o que costumas gastar), até 5 linhas, e o plano feito a partir daí.
  const left = sp.inTotal ? sp.free - avgTotal : null;
  const top = cats.length > 5 ? [...cats.slice(0, 4), ['Outras', cats.slice(4).reduce((s, c) => s + c[1], 0)]] : cats;
  const max = Math.max(...top.map((c) => c[1]));
  const b = left == null ? 'Média dos últimos 3 meses, sem as recorrentes.'
    : left >= 0 ? `Com um plano igual, sobram <b>${formatKz(left)}</b> dos ${formatKz(sp.free)} que ficam livres.`
    : `Isso passa os ${formatKz(Math.max(0, sp.free))} que ficam livres: o plano vai ter de cortar.`;
  wrap.appendChild(el(`
    <section class="card" aria-label="O que costumas gastar" data-first-use>
      ${ask('Quanto queres gastar no dia a dia?', `Costumas gastar ${formatKz(avgTotal)} por mês.`, b)}
      <div class="bd-usual">
        ${top.map(([n, v]) => `
          <div><div class="bd-used"><span>${escapeHtml(n)}</span><b>${formatNum(v)}</b></div>
          <span class="an-meter an-meter--thin" style="--c:${n === 'Outras' ? 'var(--text-3)' : colorVar(catColor(n, 'expense'))}"><i style="width:${((v / max) * 100).toFixed(1)}%"></i></span></div>`).join('')}
      </div>
      <button type="button" class="btn btn-accent btn-block" data-action="budget-plan" data-fill="avg">Criar plano com a média</button>
      <button type="button" class="btn btn-ghost btn-block" data-action="budget-plan" data-fill="blank">Escolher eu os valores</button>
    </section>`));
  if (sp.inTotal) {
    wrap.appendChild(el(`
      <section class="card" aria-label="Quanto tens para o dia a dia">
        ${ask('Quanto tens para isto?', sp.free >= 0 ? `Ficam livres ${formatKz(sp.free)} por mês.` : `As recorrentes já passam o que entra em ${formatKz(-sp.free)}.`)}
        <div class="bd-room">
          <div class="bd-room__row"><span>Entra por mês</span><b>${formatNum(sp.inTotal)}</b></div>
          <div class="bd-room__row"><span>Recorrentes que saem</span><b>${sp.outTotal ? '−' : ''}${formatNum(sp.outTotal)}</b></div>
          <div class="bd-room__row bd-room__row--sum"><span>Fica livre</span><b>${formatNum(sp.free)}</b></div>
        </div>
      </section>`));
  }
  if (o.spentAll) wrap.appendChild(el(`<p class="bd-foot">Em ${low(mKey)} já gastaste ${formatKz(o.spentAll)} no dia a dia.</p>`));
}

/* ======================= Uma categoria ======================= */

function renderCategory(main) {
  const name = UI.budgetCat;
  const today = todayISO();
  const cur = today.slice(0, 7);
  const mKey = UI.budgetMonth;
  const live = mKey === cur;
  const o = budgetOverview(mKey);
  const r = o.rows.find((x) => x.name === name) || { name, limit: 0, spent: 0, left: 0, status: 'none' };
  const avg = suggestedLimits(mKey)[name] || 0;
  const hist = categoryHistory(name, mKey, 6);
  const editable = mKey >= cur;
  const perDay = live && r.left > 0 ? r100(r.left / Math.max(1, o.daysLeft)) : 0;
  const wrap = el('<div class="stack an"></div>');
  main.appendChild(wrap);

  const tiles = [];
  if (r.limit) tiles.push(r.left >= 0 ? `<div><span>${live || mKey > cur ? 'Restam' : 'Sobraram'}</span><b>${formatNum(r.left)}</b></div>` : `<div><span>Passou</span><b class="rc-neg">${formatNum(-r.left)}</b></div>`);
  if (perDay) tiles.push(`<div><span>Por dia</span><b>até ${formatNum(perDay)}</b></div>`);
  if (avg) tiles.push(`<div><span>Média 3 meses</span><b>${formatNum(avg)}</b></div>`);
  const used = Math.round(pct(r.spent, r.limit)), gone = Math.round(o.progress * 100);
  let text, tone = '';
  if (!r.limit) text = `Sem limite em ${low(mKey)}.${avg ? ` Costumas gastar ${formatKz(avg)} por mês.` : ''}`;
  else if (r.status === 'over') { text = `Está <b>${formatKz(-r.left)}</b> além do limite.${live ? ' Até ao fim do mês, o melhor é não gastar mais aqui.' : ''}`; tone = 'bad'; }
  else if (r.status === 'ahead') { text = `<b>Acima do ritmo.</b> Já foi ${used}% do limite e o mês vai em ${gone}%. Até ao fim do mês, fica pelos <b>${formatKz(perDay)} por dia</b> em ${escapeHtml(name)}.`; tone = 'warn'; }
  else if (live) text = `<b>Vais a tempo.</b> Podes gastar até ${formatKz(perDay)} por dia em ${escapeHtml(name)}.`;
  else if (mKey < cur) text = `Ficaste dentro do limite: sobraram ${formatKz(r.left)}.`;
  else text = `Limite de ${formatKz(r.limit)} para ${low(mKey)}.`;

  wrap.appendChild(el(`
    <section class="card" aria-label="${escapeHtml(name)} em ${low(mKey)}">
      <p class="an-kicker">${monthName(mKey)} · ${r.limit ? `limite de ${formatNum(r.limit)}` : 'sem limite'}</p>
      <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(r.spent)}</p>
      ${r.limit && mKey <= cur ? paceBarHtml(r.spent, r.limit, o.progress, r.status, true) : ''}
      ${tiles.length ? `<div class="mv-tiles an-tiles${tiles.length === 3 ? ' an-tiles--3' : ''}">${tiles.join('')}</div>` : ''}
      ${answer(text, tone)}
    </section>`));

  // É normal gastar isto? Os últimos 6 meses, com o limite a tracejado.
  const before = hist.slice(0, -1).filter((h) => h.spent > 0);
  if (before.length) {
    const mean = before.reduce((s, h) => s + h.spent, 0) / before.length;
    const overs = hist.filter((h) => h.limit > 0 && h.spent > h.limit && h.month !== mKey);
    const rows = hist.map((h) => ({
      label: mon3(h.month), value: h.spent, current: h.month === mKey, bad: h.limit > 0 && h.spent > h.limit,
      tip: `${monthName(h.month)}: ${formatKz(h.spent)}${h.limit ? ` de ${formatKz(h.limit)}` : ''}`
    }));
    let t = `Nos meses anteriores gastaste em média <b>${formatKz(r100(mean))}</b>.`;
    if (overs.length) t += ` Ficou além do limite em ${listText(overs.map((h) => low(h.month)))}.`;
    if (live && r.spent > mean * 1.1) t += ` ${monthName(mKey)} já vai acima disso, e ainda faltam ${plural(o.daysLeft, 'dia', 'dias')}.`;
    wrap.appendChild(el(`
      <section class="card" aria-label="É normal gastar isto">
        <div class="card-head"><h2>É normal gastar isto?</h2>${r.limit ? '<span class="legend-ref"><i></i>limite</span>' : ''}</div>
        ${divergingColumnsHtml(rows, short, { ref: r.limit, spend: true })}
        ${answer(t)}
      </section>`));
  }

  // Qual é o limite certo?
  if (editable) {
    const top = before.length ? Math.max(...before.map((h) => h.spent)) : 0;
    const chips = [
      avg ? `<button type="button" class="bd-chip" data-fill="${avg}">Média · ${formatNum(avg)}</button>` : '',
      top && Math.ceil(top / 1000) * 1000 !== avg ? `<button type="button" class="bd-chip" data-fill="${Math.ceil(top / 1000) * 1000}">Maior mês · ${formatNum(Math.ceil(top / 1000) * 1000)}</button>` : '',
      r.limit ? '<button type="button" class="bd-chip bd-chip--quiet" data-fill="">Sem limite</button>' : ''
    ].join('');
    const form = el(`
      <section class="card" aria-label="Limite de ${escapeHtml(name)}">
        ${head('Qual é o limite certo?', `Vale a partir de ${low(mKey)}`)}
        <form class="bd-limit">
          <input class="input" type="number" inputmode="decimal" min="0" step="1000" name="limit" value="${r.limit || ''}" placeholder="Sem limite" aria-label="Limite mensal de ${escapeHtml(name)}">
          <button type="submit" class="btn btn-accent">Guardar</button>
        </form>
        ${chips ? `<div class="bd-chips">${chips}</div>` : ''}
      </section>`);
    const f = qs('form', form);
    qsa('[data-fill]', form).forEach((b) => b.addEventListener('click', () => { f.limit.value = b.dataset.fill; f.limit.focus(); }));
    onSubmit(f, async () => {
      const v = parseFloat(f.limit.value) || 0;
      const next = { ...limitsFor(mKey) };
      if (v > 0) next[name] = v; else delete next[name];
      await savePlan(mKey, next);
      await loadState();
      render();
      showToast(v > 0 ? `${name}: limite de ${formatKz(v)}` : `${name}: sem limite`);
    });
    wrap.appendChild(form);
  }

  // Onde foi?
  const txs = txForMonth(mKey).filter((t) => t.type === 'expense' && !t.recurringId && t.kind !== 'adjust' && !t.offBook && t.category === name)
    .sort((a, b) => b.date.localeCompare(a.date));
  const list = el(`
    <section class="card" aria-label="Onde foi">
      <div class="card-head"><h2>Onde foi? <span class="section-head__n">${txs.length}</span></h2></div>
      <div class="bd-txs"></div>
    </section>`);
  const box = qs('.bd-txs', list);
  if (!txs.length) box.appendChild(el(`<p class="card-note">Nenhum gasto em ${low(mKey)}.</p>`));
  txs.forEach((t) => box.appendChild(transactionRow(t)));
  wrap.appendChild(list);
  if (txs.length) wrap.appendChild(el(`<button type="button" class="btn btn-block" data-action="bi-cat-tx" data-cat="${escapeHtml(name)}" data-month="${mKey}">Ver em Movimentos</button>`));
  qsa('[data-viz]', wrap).forEach(wireTips);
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
  const more = all.filter((n) => !main.includes(n));
  const row = (n) => {
    const bits = [sugg[n] ? `média ${formatNum(sugg[n])}` : '', mKey === cur && spent[n] ? `este mês ${formatNum(spent[n])}` : ''].filter(Boolean).map((b) => `<span>${b}</span>`).join(' · ');
    return `
      <label class="bd-plan-row">
        ${catDotHtml(n, 'expense', 'sm')}
        <span class="bd-plan-row__name">${escapeHtml(n)}${bits ? `<small>${bits}</small>` : ''}</span>
        <span class="bd-plan-row__field"><input class="input" type="number" inputmode="decimal" min="0" step="1000" data-cat="${escapeHtml(n)}" value="${start[n] || ''}" placeholder="sem limite" aria-label="Limite para ${escapeHtml(n)}"></span>
      </label>`;
  };

  const body = el(`
    <form class="stack" id="bdPlan">
      <section class="bd-roombox" aria-live="polite">
        <p class="card__q">${hasIn ? 'O plano cabe no que entra?' : 'Quanto vais gastar no dia a dia?'}</p>
        <p class="card__a" id="bdAns"></p>
        ${hasIn ? '<div class="rc-bar rc-bar--tall" id="bdBar"></div>' : ''}
        <p class="card__b" id="bdNote"></p>
      </section>
      ${avgTotal ? `<button type="button" class="btn btn-block" id="bdSuggest">Usar o que costumas gastar · ${formatNum(avgTotal)}</button>` : ''}
      <div class="bd-plan-list">${main.map(row).join('')}</div>
      ${more.length ? `<details class="bd-more"><summary>Mais ${plural(more.length, 'categoria', 'categorias')}</summary><div class="bd-plan-list">${more.map(row).join('')}</div></details>` : ''}
      <p class="t-foot">Em branco fica sem limite. As recorrentes, como a renda, já estão contadas à parte.</p>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Guardar plano</button></div>
    </form>`);
  const form = body;
  const inputs = qsa('[data-cat]', form);
  const ansEl = qs('#bdAns', form), noteEl = qs('#bdNote', form), barEl = qs('#bdBar', form);
  const sync = () => {
    const total = inputs.reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
    if (hasIn) {
      const save = free - total;
      const base = Math.max(free, total, 1);
      barEl.innerHTML = [
        total ? `<i class="rc-seg rc-seg--out3" style="flex:${Math.min(total, Math.max(free, 0))} 1 0"></i>` : '',
        save > 0 ? `<i class="rc-seg rc-seg--free" style="flex:${save} 1 0"></i>` : '',
        save < 0 ? `<i class="rc-seg rc-seg--late" style="flex:${-save} 1 0"></i>` : ''
      ].join('') || `<i class="rc-seg rc-seg--out-rest" style="flex:${base} 1 0"></i>`;
      ansEl.textContent = save >= 0 ? `Sim, sobram ${formatKz(save)} por mês para guardar.` : `Ainda não: passa ${formatKz(-save)} do que fica livre.`;
      noteEl.innerHTML = `O plano usa <b>${formatKz(total)}</b> dos <b>${formatKz(free)}</b> que ficam livres depois das recorrentes.`;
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
  openSheet(`Plano de ${low(mKey)}`, body);
}
