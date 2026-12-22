/* =========================================================
   features/recorrentes/rule-page.js — A página de uma recorrente.
   ========================================================= */

import { accountById } from '../../core/balances.js';
import { SUPPORT_CAT } from '../../core/constants.js';
import { dayOf, daysBetween, mon3, monthLow } from '../../core/dates.js';
import { formatKz, formatNum, formatPct, pctText } from '../../core/format.js';
import { recurringSplit, ruleHistory, ruleYearTotal, valueChanges } from '../../core/rec-insights.js';
import { isAuto, isIncome, isLive, monthlyValue, ruleName, ruleRhythm, usualAmount } from '../../core/recurring.js';
import { STATE } from '../../core/state.js';
import { catIconSvg } from '../../shared/cat-icons.js';
import { el, escapeHtml } from '../../shared/dom.js';
import { iconCheck, iconOver } from '../../shared/icons.js';
import { bigNum, compact, listText, plural } from '../../shared/text.js';
import { divergingColumnsHtml, wireTips } from '../../shared/viz.js';
import { dateText, nameHtml } from './parts.js';

export function renderRule(main, rule, today) {
  const wrap = el('<div class="stack rc"></div>');
  main.appendChild(wrap);
  const income = isIncome(rule);
  const live = isLive(rule, today);
  const cur = today.slice(0, 7);
  const hist = ruleHistory(rule, today);
  const acc = rule.accountId ? accountById(rule.accountId) : null;
  const rhythm = ruleRhythm(rule);
  const kicker = [rhythm.charAt(0).toUpperCase() + rhythm.slice(1), acc ? escapeHtml(acc.name) : '', isAuto(rule) ? 'regista-se sozinha' : ''].filter(Boolean).join(' · ');

  // Estado: primeiro a vez deste mês (atrasada ou por chegar), depois a mais recente que ficou por marcar.
  const open = hist.filter((h) => !h.tx);
  const pending = open.find((h) => h.date.slice(0, 7) === cur) || open[open.length - 1];
  let status = '', late = false;
  if (!live) status = rule.endDate && rule.endDate < today ? `Terminou a ${dateText(rule.endDate)}` : 'Pausada: não aparece nos meses';
  else if (pending && pending.state === 'missed') { late = true; status = income ? `Ainda não entrou: era dia ${dayOf(pending.date)}` : `Em atraso desde ${dateText(pending.date)}`; }
  else if (pending) {
    const n = daysBetween(today, pending.date);
    status = n === 0 ? `${income ? 'Entra' : 'Paga-se'} hoje` : `${income ? 'Entra' : 'Paga-se'} daqui a ${plural(n, 'dia', 'dias')}, a ${dateText(pending.date)}`;
  }
  // Uma automática regista-se sozinha; só pede um toque se apagaste o movimento que ela criou.
  const canMark = live && pending && (pending.state === 'missed' || !isAuto(rule));
  const off = live ? (rule.skipped || []).filter((d) => d.slice(0, 7) === cur && !hist.some((h) => h.date === d)).sort().pop() : '';
  const markLabel = pending && pending.date > today ? (income ? 'Já entrou: Recebi' : 'Já paguei') : `${income ? 'Recebi' : 'Paguei'} <span class="v">${formatNum(usualAmount(rule))}</span>`;

  const sp = recurringSplit(today);
  const mv = monthlyValue(rule);
  const tiles = [`<div class="tile tile--plain"><span class="tile__label">Em ${cur.slice(0, 4)}</span><span class="tile__value v">${compact(ruleYearTotal(rule, cur.slice(0, 4)))}</span></div>`];
  if (income && sp.outTotal > 0) tiles.push(`<div class="tile tile--plain"><span class="tile__label">Paga o que sai</span><span class="tile__value">${(Math.floor((mv / sp.outTotal) * 10) / 10).toLocaleString('pt-PT')}×</span></div>`);
  else if (!income && sp.inTotal > 0) tiles.push(`<div class="tile tile--plain"><span class="tile__label">Do que entra</span><span class="tile__value">${pctText(mv, sp.inTotal)}</span></div>`);
  tiles.push(`<div class="tile tile--plain"><span class="tile__label">Desde</span><span class="tile__value">${mon3(rule.startDate.slice(0, 7))}${rule.startDate.slice(0, 4) !== cur.slice(0, 4) ? ` ${rule.startDate.slice(2, 4)}` : ''}</span></div>`);

  // O cartão cheio, na cor do pilar (entradas lima, saídas violeta): quanto, quando e o botão de marcar.
  wrap.appendChild(el(`
    <section class="hero rc-hero rc-hero--${income ? 'in' : 'out'}${live ? '' : ' is-off'}" aria-label="${nameHtml(rule)}">
      <p class="rc-hero__top">${kicker}</p>
      <p class="hero__value"><span class="cur">Kz</span>${bigNum(usualAmount(rule))}${rule.variable ? '<small class="rc-approx"> em média</small>' : ''}</p>
      ${status ? `<p class="rc-hero__status">${late ? iconOver : ''}${status}</p>` : ''}
      ${canMark ? `<button type="button" class="btn btn-block rc-hero__pay" data-action="pay-occurrence" data-id="${rule.id}" data-date="${pending.date}">${markLabel}</button>
      <button type="button" class="rc-hero__link" data-action="rec-skip" data-id="${rule.id}" data-date="${pending.date}">Esta vez não ${income ? 'entra' : 'pago'}</button>` : ''}
      ${off ? `<p class="rc-hero__status">A vez de ${dateText(off)} não conta.</p>
      <button type="button" class="rc-hero__link" data-action="rec-skip" data-undo="1" data-id="${rule.id}" data-date="${off}">Afinal conta</button>` : ''}
    </section>`));
  wrap.appendChild(el(`<div class="tiles rc-tiles${tiles.length === 3 ? ' rc-tiles--3' : ''}">${tiles.join('')}</div>`));

  // A tempo? — cada vez, com os dias de diferença.
  const seen = hist.filter((h) => h.state !== 'open');
  if (seen.length >= 2) {
    const label = (h) => (rule.frequency === 'monthly' ? mon3(h.date.slice(0, 7)) : rule.frequency === 'yearly' ? h.date.slice(0, 4) : `${dayOf(h.date)}/${Number(h.date.slice(5, 7))}`);
    const cells = hist.map((h) => {
      const mark = h.state === 'ok' ? iconCheck : h.state === 'late' ? `+${h.delay} d` : h.state === 'missed' ? iconOver : '';
      const tip = `${label(h)}: ${h.state === 'ok' ? (income ? 'entrou no dia' : 'paga no dia') : h.state === 'late' ? `${plural(h.delay, 'dia', 'dias')} depois` : h.state === 'missed' ? 'em atraso, por marcar' : 'ainda não chegou'}`;
      return `<span class="rc-cellw" title="${tip}" aria-label="${tip}"><span class="rc-cell rc-cell--${h.state}">${mark}</span><small>${label(h)}</small></span>`;
    }).join('');
    const paid = seen.filter((h) => h.tx);
    const lateL = paid.filter((h) => h.delay > 0);
    const missed = seen.filter((h) => h.state === 'missed');
    let text = `${income ? 'Entrou' : 'Pagaste'} <b>${plural(paid.length, 'vez', 'vezes')}</b> de ${seen.length}`;
    text += lateL.length ? `; ${lateL.length === 1 ? '1 vez' : `${lateL.length} vezes`} ${lateL.length === 1 ? `${plural(lateL[0].delay, 'dia', 'dias')}` : `até ${plural(Math.max(...lateL.map((h) => h.delay)), 'dia', 'dias')}`} depois.` : ', sempre no dia.';
    if (!paid.length) text = `Nenhuma das <b>${seen.length} vezes</b> está marcada.`;
    else if (missed.length) text += ` ${plural(missed.length, 'vez ficou', 'vezes ficaram')} por marcar.`;
    if (rule.frequency === 'monthly' && lateL.length >= 3) {
      const typical = Math.round(lateL.reduce((s, h) => s + dayOf(h.tx.date), 0) / lateL.length);
      if (income) {
        const outsBefore = STATE.recurring.filter((r) => isLive(r, today) && !isIncome(r) && r.frequency === 'monthly' && dayOf(r.startDate) >= dayOf(rule.startDate) && dayOf(r.startDate) < typical);
        text += outsBefore.length ? ` Nesses meses, ${escapeHtml(listText(outsBefore.map(ruleName)))} sai antes de ${nameHtml(rule)} entrar.` : ` Conta com ele perto do dia ${typical}.`;
      } else text += ` Costumas pagar perto do dia ${typical}: podes mudar a data para não aparecer como atrasada.`;
    }
    wrap.appendChild(el(`
      <section class="card" aria-label="${income ? 'Entra a tempo' : 'Pagas a tempo'}">
        <p class="card__q">${income ? 'Entra a tempo?' : 'Pagas a tempo?'} <span class="opt">· as últimas ${hist.length} vezes</span></p>
        <p class="card__a">${text}</p>
        <div class="rc-cells" style="grid-template-columns:repeat(${Math.max(4, hist.length)},minmax(0,1fr))">${cells}</div>
      </section>`));
  }

  // Quanto entrou / pagaste — o valor de cada vez.
  const paidH = hist.filter((h) => h.tx);
  if (paidH.length >= 2) {
    const ch = valueChanges(today).find((c) => c.rule.id === rule.id);
    const lbl = (h) => (rule.frequency === 'weekly' ? `${dayOf(h.date)}/${Number(h.date.slice(5, 7))}` : rule.frequency === 'yearly' ? h.date.slice(0, 4) : mon3(h.date.slice(0, 7)));
    const chart = divergingColumnsHtml(hist.map((h) => ({ label: lbl(h), value: h.amount || 0, current: h === paidH[paidH.length - 1], tip: `${lbl(h)}: ${h.tx ? formatKz(h.amount) : 'ainda não'}` })), compact, income ? {} : { spend: true });
    let text;
    if (ch && ch.kind === 'change') text = `${ch.to > ch.from ? 'Subiu' : 'Desceu'} de <b class="v">${formatKz(ch.from)} para ${formatKz(ch.to)}</b> em ${monthLow(ch.since)}${ch.pct != null ? ` (${ch.pct > 0 ? '+' : '−'}${formatPct(Math.abs(ch.pct))})` : ''}: ${ch.to > ch.from ? 'mais' : 'menos'} <span class="v">${formatKz(Math.abs(ch.perYear))}</span> por ano.`;
    else if (ch && ch.kind === 'range') text = `Varia entre <b class="v">${formatKz(ch.min)} e ${formatKz(ch.max)}</b>; em média <span class="v">${formatKz(ch.avg)}</span>.${rule.variable ? '' : ' Muda quase sempre: em Editar, liga “O valor varia” e as contas passam a usar a média.'}`;
    else text = `Sempre <b class="v">${formatKz(paidH[paidH.length - 1].amount)}</b>.`;
    const stale = ch && ch.stale;
    const card = el(`
      <section class="card" aria-label="${income ? 'Quanto entrou' : 'Quanto pagaste'}">
        <p class="card__q">${income ? 'Quanto entrou' : 'Quanto pagaste'}</p>
        <p class="card__a">${text}</p>
        <div class="rc-vals rc-vals--${income ? 'in' : 'out'}">${chart}</div>
        ${stale ? `<button type="button" class="btn btn-block rc-soft" data-action="rec-use-amount" data-id="${rule.id}" data-amount="${ch.to}">Usar <span class="v">${formatKz(ch.to)}</span> daqui para a frente</button>` : ''}
      </section>`);
    wireTips(card.querySelector('[data-viz]'));
    wrap.appendChild(card);
  }

  // Numa entrada: quanto dela já tem destino (as recorrentes que saem).
  if (income && live && sp.outs.length) {
    const top = sp.outs.slice(0, 3);
    const restV = sp.outs.slice(3).reduce((s, x) => s + x.value, 0);
    const free = mv - sp.outTotal;
    const tone = (x, k) => (x.rule.category === SUPPORT_CAT ? 'rc-c-sup' : `rc-c-out${k ? k + 1 : ''}`);
    const segs = top.map((x, k) => `<i class="rc-seg ${tone(x, k)}" style="flex:${x.value} 1 0"></i>`).join('')
      + (restV ? `<i class="rc-seg rc-c-out4" style="flex:${restV} 1 0"></i>` : '')
      + (free > 0 ? `<i class="rc-seg rc-c-free" style="flex:${free} 1 0"></i>` : '');
    const legend = top.map((x, k) => `<span><i class="rc-key ${tone(x, k)}"></i>${nameHtml(x.rule)} <span class="v">${compact(x.value)}</span></span>`).join('')
      + (restV ? `<span><i class="rc-key rc-c-out4"></i>outras <span class="v">${compact(restV)}</span></span>` : '')
      + (free > 0 ? `<span><i class="rc-key rc-c-free"></i>livre</span>` : '');
    const others = sp.ins.filter((x) => x.rule.id !== rule.id).map((x) => ruleName(x.rule));
    const text = free >= 0
      ? `As recorrentes que saem levam <b>${pctText(sp.outTotal, mv)} de ${nameHtml(rule)}</b>. Ficam <b class="v">${formatKz(free)}</b>${others.length ? `, mais o que entra de ${escapeHtml(listText(others))}` : ''}.`
      : `As recorrentes que saem são mais do que ${nameHtml(rule)}: faltam <b class="v">${formatKz(-free)}</b>${others.length ? `, que vêm de ${escapeHtml(listText(others))}` : ''}.`;
    wrap.appendChild(el(`
      <section class="card" aria-label="Quanto já tem destino">
        <p class="card__q">Quanto dele já tem destino</p>
        <p class="card__a">${text}</p>
        <div class="rc-bar rc-bar--tall" role="img" aria-label="${escapeHtml(text.replace(/<[^>]+>/g, ''))}">${segs}</div>
        <div class="rc-legend">${legend}</div>
      </section>`));
  }

  wrap.appendChild(el(`
    <div class="stack-sm rc-acts">
      <div class="rc-acts2">
        <button type="button" class="btn btn-block" data-action="open-recurring-form" data-id="${rule.id}">${catIconSvg('pencil')}Editar</button>
        <button type="button" class="btn btn-block" data-action="rec-toggle" data-id="${rule.id}">${rule.active === false ? 'Retomar' : 'Pausar'}</button>
      </div>
      <button type="button" class="btn btn-ghost btn-block" data-action="tx-find" data-q="${escapeHtml(rule.description || rule.category)}">Ver os movimentos</button>
    </div>`));
}
