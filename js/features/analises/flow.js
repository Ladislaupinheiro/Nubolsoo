/* =========================================================
   features/analises/flow.js — Para onde foi o que entrou.
   ========================================================= */

import { monthLine } from '../../core/analysis.js';
import { monthLow, todayISO } from '../../core/dates.js';
import { formatKz, formatParts, formatPct, kzShort, pctText, shareOf } from '../../core/format.js';
import { ledger } from '../../core/ledger.js';
import { personById, shortName } from '../../core/people.js';
import { billsDue } from '../../core/recurring.js';
import { potById } from '../../core/savings.js';
import { el, escapeHtml } from '../../shared/dom.js';
import { openSheet } from '../../shared/sheet.js';
import { listText, money, more } from '../../shared/text.js';
import { segmentBarHtml } from '../../shared/viz.js';
import { cardTop } from './parts.js';

/* A linha do mês (monthLine): entrou → saiu (contas fixas, dia a dia, apoio, pessoas) → reserva, poupança e
   investimento → ficou nas contas. Tirar de um pilar não é entrada: aparece no texto como "tiraste de". */
export const names = (ids, f) => ids.map(f).filter(Boolean);

const PILLAR_TO = { reserve: 'para a Reserva', saving: 'para a Poupança', invest: 'para o Investimento' };
const PILLAR_FROM = { reserve: 'da Reserva', saving: 'da Poupança', invest: 'do Investimento' };
function flowParts(mKey, f, partial) {
  const person = (id) => { const p = personById(id); return p ? shortName(p.name) : ''; };
  const pots = (k) => names(f.names.pots[k], (id) => (potById(id) || {}).name).slice(0, 2).join(', ');
  const due = partial ? billsDue(mKey) : { count: 0 };
  const fixedNote = [f.names.fixed.slice(0, 2).join(', '), due.count ? `${due.count === 1 ? 'falta 1' : `faltam ${due.count}`} por pagar` : ''].filter(Boolean).join('; ');
  // As classes ficam escritas por inteiro (an-seg--fixed, …) para se encontrarem ao procurar no código.
  const segs = [
    { k: 'an-seg--fixed', name: 'Contas fixas', v: f.out.fixed, note: fixedNote },
    { k: 'an-seg--daily', name: 'Dia a dia', v: f.out.daily, note: f.names.dailyCats.slice(0, 3).join(', ') },
    { k: 'an-seg--support', name: 'Apoio a pessoas', v: f.out.support, note: names(f.names.support, person).join(', ') },
    { k: 'an-seg--kilapes', name: 'Pessoas', v: f.out.people, note: `Kilapes${f.names.outPeople.length ? `: ${names(f.names.outPeople, person).slice(0, 2).join(', ')}` : ''}` },
    { k: 'an-seg--reserve', name: 'Reserva', v: f.saved.reserve, note: pots('reserve') },
    { k: 'an-seg--saving', name: 'Poupança', v: f.saved.saving, note: pots('saving') },
    { k: 'an-seg--invest', name: 'Investimento', v: f.saved.invest, note: pots('invest') },
    { k: 'an-seg--kept', name: partial ? 'Ficou nas contas' : 'Sobrou', v: Math.max(0, f.kept), note: partial ? 'Por agora' : 'Ficou nas contas' }
  ].filter((x) => x.v > 0);
  const over = f.kept < 0;
  const took = ['reserve', 'saving', 'invest'].filter((k) => f.saved[k] < 0);
  const putAway = ['reserve', 'saving', 'invest'].reduce((s, k) => s + Math.max(0, f.saved[k]), 0);
  const base = over ? f.out.total + putAway : f.in.total + took.reduce((s, k) => s - f.saved[k], 0);
  const from = [f.in.people ? `<b>${formatKz(f.in.people)}</b> de pessoas` : ''].filter(Boolean);
  const tookTxt = took.map((k) => `tiraste <b>${formatKz(-f.saved[k])}</b> ${PILLAR_FROM[k]}`);
  const sub = f.in.total
    ? `Entraram <b>${formatKz(f.in.total)}</b> ${partial ? 'até hoje' : `em ${monthLow(mKey)}`}${from.length ? `, ${listText(from)}` : ''}${tookTxt.length ? `; e ${listText(tookTxt)}` : ''}.`
    : `Ainda não entrou dinheiro em ${monthLow(mKey)}${tookTxt.length ? `; ${listText(tookTxt)}` : ''}.`;
  const outPct = shareOf(f.out.total, base);
  const toPillars = ['reserve', 'saving', 'invest'].filter((k) => f.saved[k] > 0).map((k) => `<b>${formatKz(f.saved[k])}</b> ${PILLAR_TO[k]}`);
  const rest = [
    toPillars.length ? `foram ${toPillars.join(', ')}` : '',
    f.kept > 0 ? `${partial ? 'ficam' : 'ficaram'} <b>${formatKz(f.kept)}</b> nas contas` : ''
  ].filter(Boolean);
  const a = over ? `Saiu e guardaste mais ${formatKz(-f.kept)} do que entrou.` : outPct >= 100 ? 'Saiu tudo o que entrou.' : outPct >= 80 ? `Saiu quase tudo o que entrou (${formatPct(outPct)}).` : `Saiu ${formatPct(outPct)} do que entrou.`;
  const long = over ? 'A diferença veio do que já tinhas.'
    : `Saíram <b>${formatKz(f.out.total)}</b>${f.out.people ? ` (${formatKz(f.out.people)} para pessoas)` : ''}.${rest.length ? ` Do resto, ${listText(rest)}.` : ''}`;
  return { segs, over, base, outPct, putAway, sub, a, long };
}

/** Linhas da legenda: cor, nome e valor curto. */
const legendHtml = (rows) => `<div class="an-legend">${rows.map(([c, n, v]) => `<div class="an-legend__row"><i style="background:${c}"></i><span>${n}</span><b>${money(v)}</b></div>`).join('')}</div>`;

export function flowCard(mKey, f, partial) {
  const x = flowParts(mKey, f, partial);
  const kept = Math.max(0, f.kept);
  const parts = [['Saiu', f.out.total, 'var(--p-out)'], ['Futuro', x.putAway, 'var(--p-res)'], [partial ? 'Está nas contas' : 'Ficou nas contas', kept, 'var(--p-in)']].filter((p) => p[1] > 0);
  const total = parts.reduce((s, p) => s + p[1], 0) || 1;
  const a = x.over || x.outPct >= 80 ? x.a : `Saiu ${formatPct(x.outPct)}${x.putAway > 0 ? `, guardaste ${pctText(x.putAway, x.base)}` : ''}.`;
  return el(`
    <section class="card an-flow" aria-label="Para onde foi o que entrou">
      ${cardTop('Para onde foi o que entrou', f.in.total ? `entrou ${money(kzShort(f.in.total))}` : '')}
      <p class="card__a">${a}</p>
      ${segmentBarHtml(parts.map(([label, value, color]) => ({ label, value, color, pct: (value / total) * 100 })), (v) => formatKz(v))}
      ${legendHtml(parts.map(([n, v, c]) => [c, n, kzShort(v)]))}
      ${more('Ver em que partes', `data-action="bi-flow" data-month="${mKey}"`)}
    </section>`);
}

/** As partes do mês (folha): a barra, cada parte com o seu valor e a frase longa. */
export function openFlowSheet(mKey) {
  const today = todayISO();
  const partial = mKey === today.slice(0, 7);
  const f = monthLine(mKey, today, ledger());
  const x = flowParts(mKey, f, partial);
  const shares = formatParts(x.segs.map((s) => s.v)); // as partes somam 100%
  openSheet('Para onde foi o que entrou?', el(`
    <div class="stack">
      <div><p class="card__a">${x.a}</p><p class="card__b">${x.sub} ${x.long}</p></div>
      <div>
        <div class="an-bar" role="img" aria-label="${x.segs.map((s, i) => `${s.name} ${shares[i]}`).join(', ')}">
          ${x.segs.map((s) => `<i class="an-seg ${s.k}" style="flex:${s.v} 1 0"></i>`).join('')}
        </div>
        ${!x.over && x.base ? `<div class="an-bar__key"><span>saiu ${formatParts([x.outPct, 100 - x.outPct])[0]}</span><span>guardado e nas contas ${formatParts([x.outPct, 100 - x.outPct])[1]}</span></div>` : ''}
      </div>
      <div class="an-lg">
        ${x.segs.map((s) => `
          <div class="an-lg__row">
            <i class="an-seg ${s.k}"></i>
            <span class="an-lg__name"><b>${s.name}</b>${s.note ? `<small>${escapeHtml(s.note)}</small>` : ''}</span>
            <b class="an-lg__v">${money(formatKz(s.v))}</b>
            <span class="an-lg__p">${shares[x.segs.indexOf(s)]}</span>
          </div>`).join('')}
      </div>
    </div>`));
}
