/* =========================================================
   features/pessoas/summary.js — O resumo do topo (um assunto por slide) e o apoio mês a mês.
   ========================================================= */

import { monthShortLabel, monthYear, pad, todayISO } from '../../core/dates.js';
import { formatKz, formatKzCompact } from '../../core/format.js';
import {
  currentYear, dayMonth, peopleRows, peopleSummary, personById, shortName, supportByMonth, supportTx, supportYear, topSupported, whenText
} from '../../core/people.js';
import { el, escapeHtml, qs } from '../../shared/dom.js';
import { iconOver } from '../../shared/icons.js';
import { openSheet } from '../../shared/sheet.js';
import { ask, compact, listText, plural } from '../../shared/text.js';
import { divergingColumnsHtml, pctLabel, wireTips } from '../../shared/viz.js';
import { bigKz, cap, MONTHS_1 } from './parts.js';

/** Pessoas → barras do slide (as 3 maiores), relativas à maior. */
const barsOf = (items) => {
  const top = items.filter((x) => x.value > 0).sort((a, b) => b.value - a.value).slice(0, 3);
  const max = top.length ? top[0].value : 1;
  return top.map((x) => ({ name: x.name, value: x.value, pct: Math.max(4, (x.value / max) * 100) }));
};

/**
 * Os slides de cada filtro: só os que têm alguma coisa para dizer.
 * { tone: 'in' (a teu favor, cheio) | 'sup' (apoio, violeta) | 'plain', label, value (número ou texto), line, alert, bars, blocks }
 */
function slidesFor(filter) {
  const s = peopleSummary();
  const year = supportYear();
  const yr = currentYear();
  const lateToMe = s.late.filter((x) => x.balance > 0).length;
  const lateByMe = s.late.filter((x) => x.balance < 0).length;
  const lateWord = (n) => `${n} ${n === 1 ? 'atrasado' : 'atrasados'}`;
  const kil = peopleRows('kilapes');
  const slides = {};
  if (s.toMe > 0) {
    const one = s.nByMe === 1 ? kil.find((r) => r.balance < 0) : null;
    const also = s.byMe > 0 ? ` · e tu deves <span class="v">${compact(s.byMe)}</span>${one ? ` a ${escapeHtml(shortName(one.person.name))}` : ''}` : '';
    slides.dev = {
      tone: 'in', label: 'Devem-te', value: s.toMe, line: `${plural(s.nToMe, 'pessoa', 'pessoas')}${also}`, alert: lateToMe ? lateWord(lateToMe) : '',
      bars: barsOf(kil.filter((r) => r.balance > 0).map((r) => ({ name: shortName(r.person.name), value: r.balance })))
    };
  }
  if (s.byMe > 0) {
    const one = s.nByMe === 1 ? kil.find((r) => r.balance < 0) : null;
    const line = one ? `a ${escapeHtml(shortName(one.person.name))}${one.due && one.due.nextDate ? `, até ${dayMonth(one.due.nextDate)}` : ''}` : `a ${plural(s.nByMe, 'pessoa', 'pessoas')}`;
    slides.deves = {
      tone: 'plain', label: 'Deves', value: s.byMe, line, alert: lateByMe ? lateWord(lateByMe) : '',
      bars: s.nByMe > 1 ? barsOf(kil.filter((r) => r.balance < 0).map((r) => ({ name: shortName(r.person.name), value: -r.balance }))) : []
    };
  }
  // A próxima prestação combinada (a teu favor ou tua).
  const next = kil.filter((r) => r.due && r.due.plan && r.due.days >= 0).sort((a, b) => a.due.days - b.due.days)[0];
  if (next) {
    const mine = next.due.entry.kind === 'lend';
    const p = next.due.plan;
    slides.prox = {
      tone: 'plain', label: mine ? 'Próxima prestação a receber' : 'A tua próxima prestação', value: p.nextAmount,
      line: `${escapeHtml(shortName(next.person.name))}, ${whenText(next.due.nextDate)} · ${p.covered} de ${p.n}`,
      blocks: p.n <= 24 ? { n: p.n, covered: p.covered } : null
    };
  }
  if (year.total > 0) {
    const whom = year.people && year.unknown ? `a ${plural(year.people, 'pessoa', 'pessoas')} e a quem não conheces` : year.people ? `a ${plural(year.people, 'pessoa', 'pessoas')}` : 'a quem não conheces';
    slides.apoio = {
      tone: 'sup', label: `Apoiaste em ${yr}`, value: year.total, line: `${whom} · ${pctLabel(year.pct)} das tuas saídas`,
      bars: barsOf(topSupported(yr, 3).filter((t) => t.person).map((t) => ({ name: shortName(t.name), value: t.value })))
    };
    if (year.unknown > 0 && year.known > 0) slides.desc = { tone: 'plain', label: 'A quem não conheces', value: year.unknown, line: `${pctLabel((year.unknown / year.total) * 100)} do teu apoio · sem nome nem ficha` };
    const nowM = Number(todayISO().slice(5, 7));
    const month = supportByMonth(yr)[nowM - 1];
    if (month > 0) {
      const mKey = todayISO().slice(0, 7);
      const who = [...new Set(supportTx().filter((t) => t.date.startsWith(mKey) && !t.forgiveId && t.personId).map((t) => personById(t.personId)).filter(Boolean).map((p) => shortName(p.name)))];
      slides.mes = { tone: 'plain', label: 'Apoio este mês', value: month, line: who.length ? escapeHtml(listText(who.slice(0, 2)) + (who.length > 2 ? ' e outras' : '')) : 'a quem não conheces' };
    }
    const top = topSupported(yr, 1)[0];
    if (top && top.person) slides.mais = { tone: 'plain', label: 'Quem mais apoias', value: escapeHtml(shortName(top.name)), line: `<span class="v">${formatKz(top.value)}</span> · ${pctLabel((top.value / year.total) * 100)} do teu apoio` };
  }
  const order = filter === 'kilapes' ? ['dev', 'deves', 'prox'] : filter === 'apoio' ? ['apoio', 'mes', 'mais', 'desc'] : ['dev', 'deves', 'apoio', 'prox'];
  const list = order.map((k) => slides[k]).filter(Boolean);
  return list.length ? list : [{ tone: 'plain', label: 'Em aberto', value: 'Nada', line: 'Ninguém te deve e não deves a ninguém.' }];
}

function slideHtml(s, i, total) {
  const tone = s.tone === 'in' ? ' pp-slide--in' : s.tone === 'sup' ? ' pp-slide--sup' : ' tile--plain';
  const value = typeof s.value === 'number' ? bigKz(s.value) : s.value;
  const alert = s.alert ? `<span class="badge badge--bad">${iconOver}${s.alert}</span>` : '';
  const bars = (s.bars || []).length > 1 ? `
    <div class="pp-bars">${s.bars.map((b) => `
      <div class="pp-bars__r"><span>${escapeHtml(b.name)}</span><div class="bar"><i style="--w:${b.pct.toFixed(1)}%"></i></div><b class="v">${compact(b.value)}</b></div>`).join('')}
    </div>` : '';
  const blocks = s.blocks ? `<div class="pp-blocks pp-blocks--slide" style="grid-template-columns:repeat(${s.blocks.n},minmax(0,1fr))">${Array.from({ length: s.blocks.n }, (_, j) => `<i class="${j < s.blocks.covered ? 'on' : j === s.blocks.covered ? 'next' : ''}"></i>`).join('')}</div>` : '';
  return `
    <div class="tile pp-slide${tone}" role="group" aria-roledescription="slide" aria-label="${i + 1} de ${total}">
      <div class="pp-slide__top"><span class="pp-slide__label">${s.label}</span>${alert}</div>
      <b class="pp-slide__v">${value}</b>
      <span class="pp-slide__l">${s.line}</span>
      ${bars}${blocks}
      ${total > 1 ? `<div class="pp-dots" aria-hidden="true">${Array.from({ length: total }, (_, j) => `<span class="${j === i ? 'on' : ''}"></span>`).join('')}</div>` : ''}
    </div>`;
}

export function summaryCard(filter) {
  const slides = slidesFor(filter);
  return el(`
    <section class="pp-res" aria-label="Em resumo">
      <div class="pp-car" role="region" aria-label="Em resumo${slides.length > 1 ? ': desliza para ver mais' : ''}" tabindex="0">
        ${slides.map((s, i) => slideHtml(s, i, slides.length)).join('')}
      </div>
    </section>`);
}

export function openSupportSheet() {
  const year = currentYear();
  const sy = supportYear(year);
  const total = sy.total;
  const body = el('<div class="stack pp-apoio"></div>');
  if (!total) {
    body.appendChild(el(`<p class="card__b">Em ${year} ainda não registaste apoio. Ao todo, já deste <b class="v">${formatKz(supportTx().reduce((s, t) => s + t.amount, 0))}</b>.</p>`));
    openSheet(`Apoio em ${year}`, body);
    return;
  }
  const nowM = Number(todayISO().slice(5, 7));
  const byMonth = supportByMonth(year).slice(0, nowM);
  const peak = byMonth.reduce((b, v, i) => (v > byMonth[b] ? i : b), 0);
  const peakTxt = byMonth.filter((v) => v > 0).length > 1
    ? `${cap(monthYear(`${year}-${String(peak + 1).padStart(2, '0')}-01`).split(' de ')[0])} foi o mês com mais apoio.`
    : '';
  body.appendChild(el(`<div>${ask('Quanto apoias por mês?', `Em média <span class="v">${formatKz(Math.round(total / nowM))}</span>.`, peakTxt)}</div>`));
  const rows = byMonth.map((v, i) => ({
    label: MONTHS_1[i], value: v, current: i === nowM - 1,
    tip: `${monthShortLabel(`${year}-${pad(i + 1)}`)}: ${formatKz(v)}`
  }));
  body.appendChild(el(`<div class="pp-viz">${divergingColumnsHtml(rows, (v) => formatKzCompact(v).replace('Kz ', ''))}</div>`));
  const top = topSupported(year);
  if (top.length) {
    const max = Math.max(...top.map((t) => t.value)) || 1;
    body.appendChild(el(`
      <div class="pp-top">
        <p class="card__q">Quem mais apoiaste</p>
        ${sy.unknown > 0 && sy.known > 0 ? `<p class="card__b"><span class="v">${formatKz(sy.known)}</span> a pessoas que conheces e <span class="v">${formatKz(sy.unknown)}</span> a quem não conheces.</p>` : ''}
        ${top.map((t) => `
          <div class="pp-top__r">
            <div class="pp-top__h"><span>${escapeHtml(t.name)}</span><b><span class="v">${formatKz(t.value)}</span> <small>${pctLabel((t.value / total) * 100)}</small></b></div>
            <div class="bar"><i style="--w:${Math.max(1.5, (t.value / max) * 100).toFixed(1)}%;--tc:${t.other ? 'var(--text-3)' : 'var(--sup)'}"></i></div>
          </div>`).join('')}
      </div>`));
  }
  openSheet(`Apoio em ${year}`, body);
  wireTips(qs('[data-viz]', body));
}
