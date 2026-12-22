/* =========================================================
   features/movimentos/daily.js — Quanto gastaste por dia: o calendário do mês.
   ========================================================= */

import { currentMonthKey, mon3, monthName, pad, todayISO } from '../../core/dates.js';
import { formatKz, formatKzCompact, formatKzShort, formatNum, kzShort } from '../../core/format.js';
import { barScale, dailySpend, ledger } from '../../core/ledger.js';
import { UI } from '../../core/state.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { iconChevronRight } from '../../shared/icons.js';
import { render } from '../../shared/navigate.js';
import { closeSheet, openSheet } from '../../shared/sheet.js';
import { money, plural } from '../../shared/text.js';
import { catDotHtml } from '../../shared/widgets.js';
import { WEEKDAYS } from './entries.js';
import { paceText } from './list.js';

const WD_SHORT = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D']; // a semana começa à segunda
/** O valor dentro do quadrado do dia, para caber em ~40 px: 800 · 1,5 mil · 19 mil · 233 mil · 1,2 M (o exato vem no detalhe). */
function valueShort(v) {
  const k = v / 1000;
  if (k < 1) return String(Math.round(v));
  const r = k < 10 ? Math.round(k * 10) / 10 : Math.round(k);
  if (r < 1000) return String(r).replace('.', ',') + ' mil';
  return formatKzCompact(v).replace('Kz ', '');
}

/** O nível de cor de um dia (0 = nada; 4 = o mais alto, ou acima da escala, como a renda). */
const dayLevel = (v, cap) => (v <= 0 ? 0 : v > cap ? 4 : Math.max(1, Math.min(4, Math.ceil((v / cap) * 4))));

/** O mês num calendário: cada dia é um quadrado para tocar, com o valor escrito e a cor do quanto gastaste. */
function dailyCalendar(days, mKey, sel) {
  const { cap } = barScale(days);
  const today = todayISO();
  const lead = (new Date(Number(mKey.slice(0, 4)), Number(mKey.slice(5, 7)) - 1, 1).getDay() + 6) % 7;
  const cells = days.map((v, i) => {
    const iso = `${mKey}-${pad(i + 1)}`;
    const future = iso > today;
    const isToday = iso === today;
    const label = `${i + 1} ${monthName(mKey).toLowerCase()}: ${future ? 'ainda não chegou' : v ? `gastaste ${formatKz(v)}` : 'nada gasto'}`;
    return `<button type="button" class="dd-day${isToday ? ' is-today' : ''}${future ? ' is-future' : ''}" data-dd="${i + 1}" data-lvl="${future ? 0 : dayLevel(v, cap)}"
      aria-pressed="${sel === i + 1}" aria-label="${label}"${future ? ' disabled' : ''}>
      <span class="dd-day__n">${isToday ? 'hoje' : i + 1}</span>${!future && v ? `<span class="dd-day__v v">${valueShort(v)}</span>` : ''}
    </button>`;
  }).join('');
  return `
    <div class="dd-cal" role="group" aria-label="Gasto de cada dia de ${monthName(mKey).toLowerCase()}">
      ${WD_SHORT.map((d) => `<span class="dd-wd" aria-hidden="true">${d}</span>`).join('')}
      ${'<span aria-hidden="true"></span>'.repeat(lead)}${cells}
    </div>`;
}

/** O que gastaste num dia: o total e cada gasto, com "Ver este dia na lista". */
function dayDetail(entries, mKey, d, days) {
  const iso = `${mKey}-${pad(d)}`;
  const spends = entries.filter((e) => e.date === iso && e.spend).sort((a, b) => b.spend - a.spend);
  const name = iso === todayISO() ? 'Hoje' : `${WEEKDAYS[new Date(`${iso}T12:00:00`).getDay()]}, ${d} ${mon3(mKey)}`;
  const shown = spends.slice(0, 5);
  return `
    <div class="dd-detail__head"><b>${name}</b><b class="v">${formatKz(days[d - 1] || 0)}</b></div>
    ${spends.length ? shown.map((e) => {
    const r = e.rec;
    const title = r.description || r.sub || r.category;
    return `<div class="dd-row">${catDotHtml(r.category, r.type, 'sm', r.sub)}<span class="dd-row__body"><b>${escapeHtml(title)}</b><span>${escapeHtml(r.description ? r.category : r.sub ? r.category : '')}</span></span><b class="v">${formatNum(e.spend)}</b></div>`;
  }).join('') + (spends.length > shown.length ? `<p class="dd-more">e mais ${plural(spends.length - shown.length, 'gasto', 'gastos')}</p>` : '')
    + `<button type="button" class="dd-go" data-dd-go="${iso}">Ver este dia na lista${iconChevronRight}</button>`
    : '<p class="dd-none">Não gastaste nada neste dia.</p>'}`;
}

/** O gasto por dia (folha): o total e a média, a comparação com o mês anterior, o calendário e o dia escolhido. */
export function openDailySheet() {
  const mKey = UI.txMonth;
  const all = ledger();
  const days = dailySpend(all, mKey);
  const cur = mKey === currentMonthKey();
  const upto = cur ? Number(todayISO().slice(8, 10)) : days.length;
  const total = days.slice(0, upto).reduce((s, v) => s + v, 0);
  const avg = upto ? total / upto : 0;
  // Começa no dia de hoje; num mês passado, no dia em que mais gastaste.
  const maxV = Math.max(...days);
  let sel = cur ? upto : days.indexOf(maxV) + 1;
  const { broken } = barScale(days);
  const cut = broken.map((i) => {
    const iso = `${mKey}-${pad(i + 1)}`;
    const big = all.filter((e) => e.date === iso && e.spend).sort((a, b) => b.spend - a.spend)[0];
    const what = big ? big.rec.description || big.rec.sub || big.rec.category : '';
    return `dia ${i + 1}${what ? `, ${escapeHtml(what.toLowerCase())}` : ''} (${money(formatKz(days[i]))})`;
  });
  const pace = paceText(all, mKey);
  const body = el(`
    <div class="stack dd">
      <div class="dd-sum">
        <b class="dd-sum__total v"><small>Kz</small> ${formatKzShort(total).replace('Kz ', '')}</b>
        <span class="dd-sum__avg">${cur ? `em ${plural(upto, 'dia', 'dias')}` : `em ${monthName(mKey).toLowerCase()}`} · <b class="v">${kzShort(avg)} por dia</b>, em média</span>
        ${pace ? `<span class="dd-sum__pace">${pace}</span>` : ''}
      </div>
      ${dailyCalendar(days, mKey, sel)}
      <div class="dd-legend"><span class="dd-legend__scale" aria-hidden="true">Menos<i data-lvl="0"></i><i data-lvl="1"></i><i data-lvl="2"></i><i data-lvl="3"></i><i data-lvl="4"></i>Mais</span></div>
      ${cut.length ? `<p class="dd-cut">Acima da escala: ${cut.join('; ')}.</p>` : ''}
      <section class="dd-detail" aria-live="polite">${dayDetail(all, mKey, sel, days)}</section>
    </div>`);
  openSheet('Quanto gastaste por dia?', body);
  const detail = qs('.dd-detail', body);
  body.addEventListener('click', (e) => {
    const day = e.target.closest('[data-dd]');
    if (day && !day.disabled) {
      sel = Number(day.dataset.dd);
      qsa('[data-dd]', body).forEach((b) => b.setAttribute('aria-pressed', String(b === day)));
      detail.innerHTML = dayDetail(all, mKey, sel, days);
      return;
    }
    const go = e.target.closest('[data-dd-go]');
    if (go) showDayInList(go.dataset.ddGo);
  });
}

/** Fecha a folha e leva a lista até esse dia (mostra mais movimentos se for preciso). */
function showDayInList(iso) {
  closeSheet();
  const find = () => qs(`.mv-day[data-day="${iso}"]`);
  if (!find()) { UI.txLimit = Math.max(UI.txLimit, 2000); render(); }
  const sec = find();
  if (!sec) return;
  sec.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  sec.classList.add('is-flash');
  setTimeout(() => sec.classList.remove('is-flash'), 1600);
}
