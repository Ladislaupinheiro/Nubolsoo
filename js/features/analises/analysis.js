/* =========================================================
   features/analises/analysis.js — Análises: perceber o teu dinheiro e decidir. Tudo conta só até hoje, como em Movimentos.
     Mês: para onde foi o que entrou? quanto podes gastar por dia (o plano)? o que está diferente do normal?
          onde gastaste? (no primeiro mês: o que já dá para ver e quando chega o resto).
     Ano: entrou, saiu e foi para o Futuro; quanto sobrou por mês; o custo de vida; quanto tens no total; onde gastaste.
     Categoria (tocar numa categoria): quanto gastaste face ao limite e ao normal, ao longo do ano, onde e em quê,
          o limite (o antigo Orçamento) e os últimos movimentos. Um produto abre a página dele.
   O rótulo de cada cartão é a pergunta; a frase a negrito é a resposta.
   ========================================================= */

import { compareToNormal, firstMonth, monthLine } from '../../core/analysis.js';
import { daysBetween, daysInMonth, mon3, monthText, shiftMonth, todayISO } from '../../core/dates.js';
import { formatKz } from '../../core/format.js';
import { ledger } from '../../core/ledger.js';
import { UI } from '../../core/state.js';
import { el, escapeHtml, qsa } from '../../shared/dom.js';
import { money, plural } from '../../shared/text.js';
import { wireTips } from '../../shared/viz.js';
import { renderCategory } from './category.js';
import { flowCard } from './flow.js';
import { planCard } from './limits.js';
import { cardTop, monthLabel, nearNormal, periodBar, round100, signedCompact } from './parts.js';
import { whereCard } from './where.js';
import { renderYear } from './year.js';

export function renderBI(main) {
  if (UI.biCat) { renderCategory(main); return; }
  const wrap = el('<div class="stack an"></div>');
  main.appendChild(wrap);
  if (UI.biSection === 'ano') renderYear(wrap); else renderMonth(wrap);
  qsa('[data-viz]', wrap).forEach(wireTips);
}

/* ======================= O mês ======================= */

function renderMonth(wrap) {
  const today = todayISO();
  const cur = today.slice(0, 7);
  const mKey = UI.biMonth > cur ? cur : UI.biMonth;
  const partial = mKey === cur;
  const all = ledger();
  const first = firstMonth(all);
  wrap.appendChild(el(periodBar(false, monthLabel(mKey, cur), partial ? `, até dia ${Number(today.slice(8, 10))}` : ', o mês inteiro',
    'bi-month-prev', 'bi-month-next', !!first && mKey > first, !partial)));
  const flow = monthLine(mKey, today, all);
  if (!flow.count) {
    wrap.appendChild(el(all.length ? `<section class="card"><p class="card-note">Ainda não há movimentos em ${monthText(mKey)}.</p></section>`
      : '<section class="empty card" data-first-use><p class="display">Ainda sem análises</p><p>Aparecem aqui assim que registares movimentos.</p><button type="button" class="btn btn-accent" data-action="open-tx-sheet">Registar o primeiro</button></section>'));
    if (all.length) { const p = planCard(mKey, today); if (p) wrap.appendChild(p); }
    return;
  }
  const cmp = compareToNormal(mKey, today, all);
  wrap.appendChild(flowCard(mKey, flow, partial));
  const plan = planCard(mKey, today);
  if (plan) wrap.appendChild(plan);
  if (cmp) wrap.appendChild(diffCard(mKey, cmp));
  else if (partial) wrap.appendChild(soonCard(first || cur, all, today));
  wrap.appendChild(whereCard(mKey, cmp, today, all));
}

/* ----------------------- O que está diferente do normal? ----------------------- */
/** "face a novembro", "face à média de out e nov", "face à média de set a nov". */
function normalText(months) {
  if (months.length === 1) return `a ${monthText(months[0])}`;
  return months.length === 2 ? `à média de ${mon3(months[0])} e ${mon3(months[1])}` : `à média de ${mon3(months[0])} a ${mon3(months[2])}`;
}

function diffCard(mKey, c) {
  const rows = c.rows.filter((r) => !nearNormal(r)).slice(0, 5);
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.diff)));
  const a = Math.abs(c.diff) < Math.max(1000, c.normalTotal * 0.03) ? `Estás a gastar como é normal${c.partial ? ' até este dia' : ''}.`
    : `Gastaste ${formatKz(Math.abs(round100(c.diff)))} a ${c.diff > 0 ? 'mais' : 'menos'}.`;
  return el(`
    <section class="card an-diffc" aria-label="O que está diferente do normal">
      ${cardTop('Diferente do normal')}
      <p class="card__a">${a}</p>
      ${rows.length ? `
      <div class="an-diff">
        ${rows.map((r) => {
          const w = `${((Math.abs(r.diff) / max) * 100).toFixed(1)}%`;
          const up = r.diff > 0;
          return `
          <button type="button" class="an-diff__row" data-action="bi-cat" data-cat="${escapeHtml(r.cat)}" data-month="${mKey}"
            aria-label="${escapeHtml(r.cat)}: ${formatKz(Math.abs(round100(r.diff)))} ${up ? 'a mais' : 'a menos'} do que o normal">
            <span class="an-diff__name">${escapeHtml(r.cat)}</span>
            <span class="an-diff__half an-diff__half--l" aria-hidden="true">${up ? '' : `<i style="width:${w}"></i>`}</span>
            <span class="an-diff__half an-diff__half--r" aria-hidden="true">${up ? `<i style="width:${w}"></i>` : ''}</span>
            <b class="an-diff__v">${money(signedCompact(round100(r.diff)))}</b>
          </button>`;
        }).join('')}
        <div class="an-diff__key" aria-hidden="true"><span>← menos</span><span>mais →</span></div>
      </div>` : ''}
      <p class="card-note">${c.partial ? `Até dia ${c.day}, face ${normalText(c.months)} no mesmo dia.` : `O mês inteiro, face ${normalText(c.months)}.`}</p>
    </section>`);
}

/* ----------------------- Primeiro mês: o resto aparece com o tempo ----------------------- */
function soonCard(first, all, today) {
  const start = all.length ? all.filter((e) => !(e.src === 'tx' && e.rec.offBook)).pop() : null;
  const startDate = start ? start.date : today;
  const firstFull = Number(startDate.slice(8, 10)) <= 3 ? first : shiftMonth(first, 1);
  const when = (k) => `1 ${mon3(k)}${k.slice(0, 4) !== today.slice(0, 4) ? ` ${k.slice(0, 4)}` : ''}`;
  const mEnd = `${today.slice(0, 7)}-${daysInMonth(today.slice(0, 7))}`;
  const span = Math.max(1, daysBetween(startDate, mEnd));
  const done = Math.min(100, Math.max(4, (daysBetween(startDate, today) / span) * 100));
  const left = daysBetween(today, mEnd);
  const items = [
    [shiftMonth(firstFull, 1), 'O que está diferente do normal', 'Compara cada mês com os anteriores, categoria a categoria.'],
    [shiftMonth(firstFull, 6), 'O custo de vida está a subir?', 'Com 6 meses já se vê para onde vai.']
  ];
  return el(`
    <section class="card" aria-label="O que vem a seguir">
      ${cardTop('E o resto?')}
      <p class="card__a">Aparece com o tempo.</p>
      <div class="an-soon__bar" role="img" aria-label="${left ? `Faltam ${plural(left, 'dia', 'dias')} para o fim do mês` : 'Último dia do mês'}">
        <span class="bar"><i style="--w:${done.toFixed(1)}%"></i></span>
        <span class="an-soon__axis"><span>${Number(startDate.slice(8, 10))} ${mon3(startDate)}</span><span>${left ? `faltam ${plural(left, 'dia', 'dias')}` : 'hoje acaba'}</span><span>${daysInMonth(today.slice(0, 7))} ${mon3(today)}</span></span>
      </div>
      <div class="an-soon">
        ${items.map(([k, q, s], i) => `<div class="an-soon__row"><span class="an-soon__when${i ? '' : ' is-next'}">${when(k)}</span><span><b>${q}</b><small>${s}</small></span></div>`).join('')}
      </div>
      <p class="card-note">Começaste a ${Number(startDate.slice(8, 10))} de ${monthText(startDate.slice(0, 7))}. Regista também os gastos pequenos: as análises ficam mais certas.</p>
    </section>`);
}
