/* =========================================================
   features/analises/where.js — Onde gastaste: as categorias do mês.
   ========================================================= */

import { categoryMonths, compareToNormal, monthEntries } from '../../core/analysis.js';
import { catColor } from '../../core/categories.js';
import { colorVar } from '../../core/colors.js';
import { ADJUST_CAT } from '../../core/constants.js';
import { monthLow, todayISO } from '../../core/dates.js';
import { formatPct, kzShort, pctText, shareOf } from '../../core/format.js';
import { ledger } from '../../core/ledger.js';
import { el, escapeHtml } from '../../shared/dom.js';
import { openSheet } from '../../shared/sheet.js';
import { money, more } from '../../shared/text.js';
import { catDotHtml } from '../../shared/widgets.js';
import { cardTop, nearNormal } from './parts.js';

/** Linha dos últimos meses, na cor da categoria. */
function sparkHtml(values, color) {
  const max = Math.max(1, ...values);
  const w = 48, h = 22;
  const pts = values.map((v, i) => `${((i / Math.max(1, values.length - 1)) * (w - 4) + 2).toFixed(1)},${(h - 3 - (v / max) * (h - 6)).toFixed(1)}`).join(' ');
  return `<svg class="an-spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" style="stroke:${color}"/></svg>`;
}

/** Em palavras, o mês face ao normal. */
function normalWords(r, share) {
  if (!r) return `${formatPct(share)} dos gastos`;
  if (!r.normal) return 'não costumas ter';
  if (nearNormal(r)) return 'como sempre';
  const k = r.now / r.normal;
  if (k >= 2.5) return 'mais do dobro do normal';
  if (k >= 2) return 'o dobro do normal';
  if (k >= 1.8) return 'quase o dobro do normal';
  if (k >= 1.25) return 'mais do que o normal';
  if (k > 1) return 'um pouco mais';
  if (k <= 0.3) return 'muito menos do que o normal';
  if (k <= 0.5) return 'metade do normal, ou menos';
  if (k <= 0.8) return 'menos do que o normal';
  return 'um pouco menos';
}

/** Os gastos do mês por categoria, do maior para o menor: [[cat, valor]]. */
function spendByCat(mKey, today, all) {
  const by = {};
  monthEntries(mKey, today, all).forEach((e) => { if (e.spend) by[e.rec.category] = (by[e.rec.category] || 0) + e.spend; });
  return Object.entries(by).sort((a, b) => b[1] - a[1]);
}

function catRowHtml(cat, v, note, mKey, today, all, inSheet) {
  const color = colorVar(catColor(cat, 'expense'));
  return `
    <button type="button" class="an-cat" data-action="bi-cat" data-cat="${escapeHtml(cat)}" data-month="${mKey}"${inSheet ? ' data-close-sheet' : ''}>
      ${catDotHtml(cat, 'expense')}
      <span class="an-cat__name"><b>${escapeHtml(cat)}</b><small>${note}</small></span>
      ${sparkHtml(categoryMonths(cat, mKey, 6, today, all).map((x) => x.value), color)}
      <b class="an-cat__v">${money(kzShort(v))}</b>
    </button>`;
}

export function whereCard(mKey, cmp, today, all) {
  const sorted = spendByCat(mKey, today, all);
  const total = sorted.reduce((s, [, v]) => s + v, 0);
  const keep = sorted.length > 5 ? sorted.slice(0, 4) : sorted;
  const rest = sorted.slice(keep.length);
  const note = (cat, v) => normalWords(cat === ADJUST_CAT ? null : cmp && cmp.rows.find((x) => x.cat === cat), shareOf(v, total));
  const outros = sorted.find(([c]) => c === 'Outros');
  const messy = outros && shareOf(outros[1], total) >= 25;
  return el(`
    <section class="card an-where" aria-label="Onde gastaste">
      ${cardTop(`Onde gastaste em ${monthLow(mKey)}`, sorted.length ? money(kzShort(total)) : '')}
      ${!sorted.length ? '<p class="card__a">Ainda sem gastos.</p>' : `
      <div class="an-cats">${keep.map(([c, v]) => catRowHtml(c, v, note(c, v), mKey, today, all)).join('')}</div>
      ${messy ? `<p class="card-note">${pctText(outros[1], total)} ficou em Outros: toca em Outros e passa-os para a categoria certa.</p>` : ''}
      ${rest.length ? more(`Outras ${rest.length} categorias`, `data-action="bi-cats-more" data-month="${mKey}"`) : ''}`}
    </section>`);
}

/** As categorias que não cabem no cartão "Onde gastaste" (folha). */
export function openRestCatsSheet(mKey) {
  const today = todayISO();
  const all = ledger();
  const sorted = spendByCat(mKey, today, all);
  const total = sorted.reduce((s, [, v]) => s + v, 0);
  const cmp = compareToNormal(mKey, today, all);
  const rest = sorted.slice(4);
  const body = el(`<div class="an-cats">${rest.map(([c, v]) => catRowHtml(c, v, normalWords(c === ADJUST_CAT ? null : cmp && cmp.rows.find((x) => x.cat === c), shareOf(v, total)), mKey, today, all, true)).join('')}</div>`);
  openSheet(`Outras ${rest.length} categorias`, body);
}
