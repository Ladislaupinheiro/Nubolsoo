/* =========================================================
   views/budget.js — Orçamento: o plano para o dia a dia, dentro do que sobra das recorrentes.
   O mês: "Quanto podes gastar por dia?" → "Vais chegar ao fim do mês?" (o ritmo, dia a dia) →
   "Onde estás a gastar mais depressa?" (cada categoria) → "E o que não está no plano?" →
   "O plano cabe no que entra?" (o que entra − recorrentes − plano) → "Costumas cumprir o plano?".
   Uma categoria (UI.budgetCat): como vai, se é normal gastar isto, o limite certo e onde foi.
   Sem plano: quanto tens livre, o que costumas gastar e criar o plano com a média.
   Cada título é a pergunta que o cartão responde; a frase no fim é a resposta.
   ========================================================= */

import { budgetOverview, categoryHistory, limitsFor, monthPace, planFor, planHistory, planTotal, savePlan, suggestedLimits } from '../core/budget.js';
import { ADJUST_CAT, MONTH_NAMES } from '../core/constants.js';
import { colorVar } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { catColor, catList, txForMonth } from '../core/finance-selectors.js';
import { currentMonthKey, daysInMonth, formatKz, formatKzCompact, formatNum, todayISO } from '../core/format.js';
import { iconAlert, iconCheck, iconChevronLeft, iconChevronRight, iconOver } from '../core/icons.js';
import { recurringSplit } from '../core/rec-insights.js';
import { UI, loadState } from '../core/state.js';
import { render } from '../router.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { catDotHtml } from '../ui/widgets.js';
import { burnupHtml, divergingColumnsHtml, planColumnsHtml, wireTips } from '../ui/viz.js';
import { transactionRow } from './transactions.js';

const monthName = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1];
const low = (k) => monthName(k).toLowerCase();
const mon3 = (k) => low(k).slice(0, 3);
const short = (v) => formatKzCompact(v).replace('Kz ', '');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);
const r100 = (v) => Math.floor(v / 100) * 100;
const r1000 = (v) => Math.round(v / 1000) * 1000;
const listText = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
const STATUS_COLOR = { over: 'var(--neg)', ahead: 'var(--warn)' };
const head = (q, sub = '') => `<div class="card-head card-head--stack"><h2>${q}</h2>${sub ? `<p class="card-head__sub">${sub}</p>` : ''}</div>`;
/** A resposta no fim de cada cartão; um problema leva ícone e cor (nunca só a cor). */
const TONE = { bad: ' flow__answer--bad', warn: ' flow__answer--warn' };
const answer = (html, tone = '') => `<p class="flow__answer${TONE[tone] || ''}">${tone === 'bad' ? iconOver : tone === 'warn' ? iconAlert : ''}<span>${html}</span></p>`;

/** Barra de ritmo: preenchimento = gasto/limite (cor pelo estado); o traço = onde o mês vai ("hoje"). */
export function paceBarHtml(spent, limit, progress, status, big) {
  const showMark = progress > 0 && progress < 1;
  return `
    <div class="pace${big ? (showMark ? ' pace--lg' : ' pace--lg pace--closed') : ''}">
      <div class="pace__track"><div class="pace__fill" style="width:${pct(spent, limit)}%;background:${STATUS_COLOR[status] || 'var(--accent-line)'}"></div></div>
      ${showMark ? `<div class="pace__mark" style="left:${(progress * 100).toFixed(1)}%">${big ? '<span>hoje</span>' : ''}</div>` : ''}
    </div>`;
}

/** Uma linha "nome · quanto falta / aviso" + barra. Usada no Início. */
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

/** Estado do plano: sempre com ícone e palavra (nunca só a cor). */
function statusBadge(status, closed) {
  if (status === 'over') return `<b class="badge badge--bad">${iconOver}${closed ? 'passaste' : 'passaste o plano'}</b>`;
  if (status === 'ahead') return `<b class="badge badge--warn">${iconAlert}acima do ritmo</b>`;
  return `<b class="badge badge--good">${iconCheck}${closed ? 'cumpriste' : 'vais a tempo'}</b>`;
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
          ${head('Quanto gastaste no dia a dia?')}
          <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(o.spentAll)}</p>
          ${answer(`Não havia plano em ${low(mKey)}.`)}
        </section>`));
      add(outsideCard(o, mKey, today));
      add(historyCard(mKey, today, o));
    }
  } else {
    const pace = monthPace(mKey, o.total, today);
    add(dayCard(o, mKey, today, pace));
    if (mKey <= cur) add(paceCard(o, mKey, today, pace));
    add(catsCard(o, mKey, today));
    add(outsideCard(o, mKey, today));
    if (mKey >= cur) add(roomCard(o.total, today));
    if (mKey <= cur) add(historyCard(mKey, today, o));
  }
  qsa('[data-viz]', wrap).forEach(wireTips);
}

/* ======================= Quanto podes gastar por dia? ======================= */

function dayCard(o, mKey, today, pace) {
  const cur = today.slice(0, 7);
  const used = Math.round(pct(o.spentAll, o.total));
  const monthGone = Math.round(o.progress * 100);
  const bar = `
    <div class="bd-used"><span>Gastaste <b>${formatNum(o.spentAll)}</b> de ${formatNum(o.total)}</span><span>${Math.round((o.spentAll / o.total) * 100)}%</span></div>
    ${paceBarHtml(o.spentAll, o.total, o.progress, o.left < 0 ? 'over' : o.status, true)}`;

  if (mKey > cur) {
    const same = planFor(mKey).month !== mKey;
    return el(`
      <section class="card" aria-label="Plano de ${low(mKey)}">
        ${head(`Quanto podes gastar em ${low(mKey)}?`)}
        <p class="an-kicker">Plano para o dia a dia</p>
        <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(o.total)}</p>
        ${answer(`Dá cerca de <b>${formatKz(r100(o.total / daysInMonth(mKey)))} por dia</b>. ${same ? `É o plano de agora; podes mudá-lo só a partir de ${low(mKey)}.` : `Começa a contar a 1 de ${low(mKey)}.`}`)}
      </section>`);
  }
  if (mKey < cur) {
    const ok = o.left >= 0;
    return el(`
      <section class="card" aria-label="Cumpriste o plano">
        <div class="bd-hero__top"><h2 class="bd-q">Cumpriste o plano?</h2>${statusBadge(ok ? 'ok' : 'over', true)}</div>
        <p class="an-kicker">${ok ? 'Sobrou do plano' : 'Passaste o plano em'}</p>
        <p class="an-big an-big--kz${ok ? '' : ' rc-neg'}"><span>Kz</span> ${formatNum(Math.abs(o.left))}</p>
        ${bar}
        ${answer(ok ? `<b>Sim.</b> Gastaste ${formatKz(o.spentAll)} de ${formatKz(o.total)} no dia a dia.`
          : `<b>Não.</b> Gastaste ${formatKz(o.spentAll)} de ${formatKz(o.total)}${pace.overDay ? `; passaste no dia ${pace.overDay}` : ''}.`, ok ? '' : 'bad')}
      </section>`);
  }
  if (o.left < 0) {
    return el(`
      <section class="card" aria-label="Quanto podes gastar por dia">
        <div class="bd-hero__top"><h2 class="bd-q">Quanto podes gastar por dia?</h2>${statusBadge('over')}</div>
        <p class="an-kicker">Já passaste o plano em</p>
        <p class="an-big an-big--kz rc-neg"><span>Kz</span> ${formatNum(-o.left)}</p>
        ${bar}
        ${answer(`Faltam ${plural(o.daysLeft, 'dia', 'dias')}: daqui até ao fim do mês, fica pelo essencial para não ires mais longe.`, 'bad')}
      </section>`);
  }
  const ahead = o.status === 'ahead';
  return el(`
    <section class="card" aria-label="Quanto podes gastar por dia">
      <div class="bd-hero__top"><h2 class="bd-q">Quanto podes gastar por dia?</h2>${statusBadge(o.status)}</div>
      <p class="an-kicker">Para chegar ao fim do mês dentro do plano</p>
      <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(o.perDay)}</p>
      ${bar}
      ${answer(`Restam <b>${formatKz(o.left)}</b> para ${plural(o.daysLeft, 'dia', 'dias')}. ${ahead
        ? `Já gastaste ${used}% do plano e o mês só vai em ${monthGone}%: abranda um pouco.`
        : `Gastaste ${used}% do plano e o mês vai em ${monthGone}%.`}`)}
    </section>`);
}

/* ======================= Vais chegar ao fim do mês? ======================= */

function paceCard(o, mKey, today, p) {
  if (!p.cum.length || !p.spent) return null;
  const live = mKey === today.slice(0, 7);
  const aria = `Gasto do dia a dia acumulado: ${formatKz(p.spent)} até ${live ? 'hoje' : `dia ${p.dim}`}; plano de ${formatKz(o.total)}${live && p.proj != null ? `; a este ritmo, ${formatKz(r1000(p.proj))} no fim do mês` : ''}.`;
  const legend = `
    <div class="rc-legend">
      <span><i class="bd-key"></i>${live ? 'gastaste' : 'gasto'}</span>
      ${live ? '<span><i class="bd-key bd-key--proj"></i>a este ritmo</span>' : ''}
      <span><i class="bd-key bd-key--pace"></i>ritmo certo para o plano</span>
    </div>`;
  let text, tone = '';
  if (!live) {
    text = p.overDay ? `Passaste o plano no <b>dia ${p.overDay}</b> e acabaste ${formatKz(p.spent - o.total)} acima.` : `Ficaste dentro do plano: sobraram <b>${formatKz(o.total - p.spent)}</b>.`;
    tone = p.overDay ? 'bad' : '';
  } else if (p.tDay < 4) {
    text = `Ainda vais no dia ${p.tDay}: o ritmo do mês fica claro daqui a uns dias.`;
  } else if (p.overDay) {
    text = `Já passaste o plano no <b>dia ${p.overDay}</b>. A este ritmo acabas o mês nos ${formatKz(r1000(p.proj))}.`;
    tone = 'bad';
  } else if (p.crossDay) {
    text = `<b>Assim não.</b> A gastar como até agora (${formatKz(r100(p.rate))} por dia) passas o plano no <b>dia ${p.crossDay}</b>. Ficando pelos <b>${formatKz(o.perDay)} por dia</b>, chegas a ${p.dim} dentro do plano.`;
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

/* ======================= Onde estás a gastar mais depressa? ======================= */

function catsCard(o, mKey, today) {
  const cur = today.slice(0, 7);
  const order = { over: 0, ahead: 1, ok: 2 };
  const rows = o.rows.filter((r) => r.limit > 0).sort((a, b) => mKey > cur ? b.limit - a.limit : order[a.status] - order[b.status] || b.pct - a.pct);
  if (!rows.length) return null;
  const live = mKey === cur, past = mKey < cur, future = mKey > cur;
  const fig = (r) => r.status === 'over' ? `<b class="bd-cat__fig bd-cat__fig--bad">${iconOver}passou ${formatNum(-r.left)}</b>`
    : r.status === 'ahead' ? `<b class="bd-cat__fig bd-cat__fig--warn">${iconAlert}acima do ritmo</b>`
      : future ? `<b class="bd-cat__fig">${formatNum(r.limit)}</b>` : `<b class="bd-cat__fig">${formatNum(r.left)} ${past ? 'sobraram' : 'livres'}</b>`;
  const note = (r) => {
    if (future) return o.total ? `${Math.round((r.limit / o.total) * 100)}% do plano` : '';
    const base = `${formatNum(r.spent)} de ${formatNum(r.limit)}`;
    if (!live) return base;
    return r.left > 0 ? `${base} · até ${formatNum(r100(r.left / Math.max(1, o.daysLeft)))} por dia` : `${base} · sem margem até ao fim do mês`;
  };
  const list = rows.map((r) => `
    <button type="button" class="bd-cat" data-action="budget-cat" data-cat="${escapeHtml(r.name)}">
      ${catDotHtml(r.name, 'expense', 'sm')}
      <span class="bd-cat__body">
        <span class="bd-cat__top"><b class="bd-cat__name">${escapeHtml(r.name)}</b>${fig(r)}</span>
        ${future ? '' : paceBarHtml(r.spent, r.limit, o.progress, r.status)}
        <small>${note(r)}</small>
      </span>
    </button>`).join('');

  const overs = rows.filter((r) => r.status === 'over'), aheads = rows.filter((r) => r.status === 'ahead');
  const oks = rows.length - overs.length - aheads.length;
  const names = (xs) => listText(xs.map((r) => `<b>${escapeHtml(r.name)}</b>`));
  let text, tone = '';
  if (future) text = `${plural(rows.length, 'categoria tem', 'categorias têm')} limite. Toca numa para o mudar.`;
  else if (past) {
    text = !overs.length ? `Cumpriste em todas as ${rows.length} categorias.`
      : oks ? `<b>Em parte.</b> Passaste em ${names(overs)}; cumpriste ${oks === 1 ? 'na outra' : `nas outras ${oks}`}.`
      : `<b>Não.</b> Passaste em todas: ${names(overs)}.`;
    tone = overs.length ? 'bad' : '';
  } else {
    const bits = [];
    if (overs.length) bits.push(`${names(overs)} já ${overs.length === 1 ? 'passou' : 'passaram'}`);
    if (aheads.length) bits.push(`${names(aheads)} ${aheads.length === 1 ? 'vai' : 'vão'} à frente do mês`);
    text = bits.length ? `<b>Atenção.</b> ${bits.join(' e ')}.${oks ? ` ${oks === 1 ? 'A outra vai' : `As outras ${oks} vão`} a tempo.` : ''}` : 'Todas vão a tempo.';
    tone = overs.length ? 'bad' : aheads.length ? 'warn' : '';
  }
  const title = future ? 'Quanto para cada categoria?' : past ? 'Como correu cada categoria?' : 'Onde estás a gastar mais depressa?';
  return el(`
    <section class="card" aria-label="${title}">
      ${head(title, live ? 'Cada categoria do plano; o traço é hoje' : '')}
      <div class="bd-cats">${list}</div>
      ${answer(text, tone)}
    </section>`);
}

/* ======================= E o que não está no plano? ======================= */

function outsideCard(o, mKey, today) {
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
      ${editable && hasPlan ? `<button type="button" class="rc-use" data-action="budget-cat" data-cat="${escapeHtml(r.name)}">Pôr limite</button>` : `<b class="bd-cat__fig">${formatNum(r.spent)}</b>`}
    </div>`).join('');
  const odd = rows.find((r) => avg[r.name] && r.spent > avg[r.name] * 1.5);
  let text = hasPlan ? `Estes ${formatKz(total)} também contam nos ${formatKz(o.total)} do plano.` : `No total, ${formatKz(total)}.`;
  if (odd && mKey === today.slice(0, 7)) text += ` Em ${escapeHtml(odd.name)} já vais acima do costume (${formatKz(odd.spent)} contra ${formatKz(avg[odd.name])}).`;
  return el(`
    <section class="card" aria-label="Fora do plano">
      ${head(hasPlan ? 'E o que não está no plano?' : `Onde gastaste em ${low(mKey)}?`, hasPlan ? 'Categorias sem limite: também contam no plano' : '')}
      <div class="bd-cats">${list}</div>
      ${answer(text)}
    </section>`);
}

/* ======================= O plano cabe no que entra? ======================= */

function roomCard(total, today) {
  const sp = recurringSplit(today);
  if (!sp.inTotal) {
    return el(`
      <section class="card" aria-label="O plano cabe no que entra">
        ${head('O plano cabe no que entra?')}
        ${answer('Junta nas Recorrentes o que recebes todos os meses (o salário, por exemplo) para saberes se o plano cabe.')}
        <button type="button" class="btn btn-block rc-soft" data-action="nav-more" data-tab="contas">Ir às Recorrentes</button>
      </section>`);
  }
  const save = sp.free - total;
  const planIn = Math.max(0, Math.min(total, sp.free));
  const segs = [
    sp.outTotal ? `<i class="rc-seg rc-seg--out" style="flex:${sp.outTotal} 1 0"></i>` : '',
    planIn ? `<i class="rc-seg rc-seg--out3" style="flex:${planIn} 1 0"></i>` : '',
    save > 0 ? `<i class="rc-seg rc-seg--free" style="flex:${save} 1 0"></i>` : '',
    save < 0 ? `<i class="rc-seg rc-seg--late" style="flex:${-save} 1 0"></i>` : ''
  ].join('');
  const row = (key, label, value, cls = '') => `<div class="bd-room__row"><span><i class="rc-key ${key}"></i>${label}</span><b class="${cls}">${value}</b></div>`;
  return el(`
    <section class="card" aria-label="O plano cabe no que entra">
      ${head('O plano cabe no que entra?', 'Um mês normal: o que entra, menos as recorrentes, menos o plano')}
      <div class="bd-used"><span>Entra por mês</span><b>${formatNum(sp.inTotal)}</b></div>
      <div class="rc-bar rc-bar--tall" role="img" aria-label="Entram ${formatKz(sp.inTotal)}; recorrentes ${formatKz(sp.outTotal)}; plano ${formatKz(total)}; ${save >= 0 ? `sobram ${formatKz(save)}` : `faltam ${formatKz(-save)}`}">${segs}</div>
      <div class="bd-room">
        ${row('rc-seg--out', 'recorrentes que saem', formatNum(sp.outTotal))}
        ${row('rc-seg--out3', 'plano do dia a dia', formatNum(total))}
        ${save >= 0 ? row('rc-seg--in', 'sobra para guardar', formatNum(save), 'rc-pos') : row('rc-seg--late', 'falta', formatNum(-save), 'rc-neg')}
      </div>
      ${save >= 0
        ? answer(`<b>Sim.</b> Depois das recorrentes ficam ${formatKz(sp.free)}; o plano usa ${formatKz(total)} e <b>sobram ${formatKz(save)}</b> por mês, se o cumprires.`)
        : answer(`<b>Não.</b> Depois das recorrentes ficam ${formatKz(Math.max(0, sp.free))} e o plano pede ${formatKz(total)}: <b>faltam ${formatKz(-save)}</b> por mês. Baixa o plano ou revê as recorrentes.`, 'bad')}
      ${save > 0 ? '<button type="button" class="btn btn-block rc-soft" data-action="nav-more" data-tab="futuro">Escolher onde guardar</button>' : ''}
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
        ? (withPlan.length === 1 ? `Passaste o plano em ${months}, o único mês com plano.` : `Passaste o plano nos ${withPlan.length} meses em que o tinhas: ${months}.`)
        : `Cumpriste o plano em ${withPlan.length - overs.length} de ${withPlan.length} meses; passaste em ${months}.`;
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
        <span><i class="rc-key rc-seg--late"></i>passou o plano</span>
      </div>
      ${answer(text)}
    </section>`);
}

/* ======================= Ainda sem plano ======================= */

function renderNoPlan(wrap, mKey, today, o) {
  const sp = recurringSplit(today);
  const sugg = suggestedLimits(mKey);
  const avgTotal = planTotal(sugg);
  wrap.appendChild(el(`
    <section class="card bd-intro">
      <h2>Quanto queres gastar no dia a dia?</h2>
      <p>Comida, transporte, lazer… Decide um limite por categoria. Mostramos quanto podes gastar por dia e avisamos antes de passares.</p>
    </section>`));
  if (sp.inTotal) {
    wrap.appendChild(el(`
      <section class="card" aria-label="Quanto tens para o dia a dia">
        ${head('Quanto tens para isto?', 'Um mês normal, com as tuas recorrentes')}
        <div class="bd-room">
          <div class="bd-room__row"><span>Entra por mês</span><b>${formatNum(sp.inTotal)}</b></div>
          <div class="bd-room__row"><span>Recorrentes que saem</span><b>−${formatNum(sp.outTotal)}</b></div>
          <div class="bd-room__row bd-room__row--sum"><span>Fica livre</span><b class="${sp.free >= 0 ? 'rc-pos' : 'rc-neg'}">${formatNum(sp.free)}</b></div>
        </div>
      </section>`));
  }
  const cats = Object.entries(sugg).sort((a, b) => b[1] - a[1]);
  if (cats.length) {
    const max = cats[0][1];
    const left = sp.inTotal ? sp.free - avgTotal : null;
    wrap.appendChild(el(`
      <section class="card" aria-label="O que costumas gastar">
        ${head('O que costumas gastar?', 'Média dos últimos 3 meses, sem as recorrentes')}
        <div class="bd-usual">
          ${cats.map(([n, v]) => `
            <div><div class="bd-used"><span>${escapeHtml(n)}</span><b>${formatNum(v)}</b></div>
            <span class="an-meter an-meter--thin" style="--c:${colorVar(catColor(n, 'expense'))}"><i style="width:${((v / max) * 100).toFixed(1)}%"></i></span></div>`).join('')}
        </div>
        ${answer(`Gastas em média <b>${formatKz(avgTotal)}</b> por mês no dia a dia.${left == null ? '' : left >= 0 ? ` Com um plano igual a isso, <b>sobram ${formatKz(left)}</b> dos ${formatKz(sp.free)} livres.` : ` Isso já passa os ${formatKz(Math.max(0, sp.free))} que ficam livres: o plano vai ter de cortar.`}`)}
      </section>`));
  }
  wrap.appendChild(el(`
    <div class="stack an-acts">
      ${cats.length
        ? `<button type="button" class="btn btn-accent btn-block" data-action="budget-plan" data-fill="avg">Criar plano com a média</button>
           <button type="button" class="btn btn-block" data-action="budget-plan" data-fill="blank">Escolher eu os valores</button>`
        : '<button type="button" class="btn btn-accent btn-block" data-action="budget-plan">Planear o mês</button>'}
      ${o.spentAll ? `<p class="bd-foot">Em ${low(mKey)} já gastaste ${formatKz(o.spentAll)} no dia a dia.</p>` : ''}
    </div>`));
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
  else if (r.status === 'over') { text = `Passaste o limite em <b>${formatKz(-r.left)}</b>.${live ? ' Até ao fim do mês, o melhor é não gastar mais aqui.' : ''}`; tone = 'bad'; }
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
    if (overs.length) t += ` Passaste o limite em ${listText(overs.map((h) => low(h.month)))}.`;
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
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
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
        <div class="bd-roombox__top"><b>${hasIn ? 'Cabe no que entra?' : 'Total para o dia a dia'}</b>${hasIn ? '<span>livre depois das recorrentes</span>' : ''}</div>
        <p class="bd-roombox__big"><span>Kz</span> <b id="bdTotal"></b>${hasIn ? ` <small>de ${formatNum(free)}</small>` : ''}</p>
        ${hasIn ? '<div class="rc-bar rc-bar--tall" id="bdBar"></div>' : ''}
        <p class="bd-roombox__note" id="bdNote"></p>
      </section>
      ${avgTotal ? `<button type="button" class="btn btn-block" id="bdSuggest">Usar o que costumo gastar · ${formatNum(avgTotal)}</button>` : ''}
      <div class="bd-plan-list">${main.map(row).join('')}</div>
      ${more.length ? `<details class="bd-more"><summary>Mais ${plural(more.length, 'categoria', 'categorias')}</summary><div class="bd-plan-list">${more.map(row).join('')}</div></details>` : ''}
      <p class="t-foot">Deixa em branco o que não queres controlar. A renda, a internet e as outras recorrentes ficam de fora: já estão contadas à parte.</p>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Guardar plano</button></div>
    </form>`);
  const form = body;
  const inputs = qsa('[data-cat]', form);
  const totalEl = qs('#bdTotal', form), noteEl = qs('#bdNote', form), barEl = qs('#bdBar', form);
  const sync = () => {
    const total = inputs.reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
    totalEl.textContent = formatNum(total);
    if (hasIn) {
      const save = free - total;
      const base = Math.max(free, total, 1);
      barEl.innerHTML = [
        total ? `<i class="rc-seg rc-seg--out3" style="flex:${Math.min(total, Math.max(free, 0))} 1 0"></i>` : '',
        save > 0 ? `<i class="rc-seg rc-seg--free" style="flex:${save} 1 0"></i>` : '',
        save < 0 ? `<i class="rc-seg rc-seg--late" style="flex:${-save} 1 0"></i>` : ''
      ].join('') || `<i class="rc-seg rc-seg--out-rest" style="flex:${base} 1 0"></i>`;
      noteEl.innerHTML = save >= 0 ? `<span class="rc-pos">Sobram ${formatKz(save)} por mês</span> para guardar.` : `<span class="rc-neg">Passa ${formatKz(-save)}</span> do que fica livre depois das recorrentes.`;
    } else noteEl.textContent = avgTotal ? `Gastas em média ${formatKz(avgTotal)} por mês no dia a dia.` : '';
  };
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
  openSheet(`Plano de ${low(mKey)}`, body);
}
