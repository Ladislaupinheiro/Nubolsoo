/* =========================================================
   features/analises/parts.js — As peças comuns às Análises.
   ========================================================= */

import { monthName } from '../../core/dates.js';
import { formatKzCompact } from '../../core/format.js';
import { icon, iconChevronLeft, iconChevronRight } from '../../shared/icons.js';

export const signedCompact = (v) => formatKzCompact(v, true).replace('Kz ', '');
/** O normal é uma média: mostra-se arredondado a 100 Kz. */
export const round100 = (v) => Math.round(v / 100) * 100;

/** O que está perto do normal (menos de 1.000 Kz ou 5 %) conta como igual. */
export const nearNormal = (r) => Math.abs(r.diff) < Math.max(1000, r.normal * 0.05);

export const iconUp = icon('<path d="M12 19V5M6 11l6-6 6 6"/>');
export const iconDown = icon('<path d="M12 5v14M6 13l6 6 6-6"/>');
export const iconTarget = icon('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>');
export const LETTER = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
export const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
/** O rótulo de um cartão e, opcional, um número ou nota à direita. */
export const cardTop = (q, right = '') => `<div class="an-top"><p class="card__q">${q}</p>${right ? `<span class="an-top__r">${right}</span>` : ''}</div>`;

/** Mês | Ano à esquerda e as setas à direita; a seguinte fica desligada no período atual (o futuro ainda não aconteceu). */
export function periodBar(year, label, aria, prev, next, canPrev, canNext) {
  const what = year ? 'Ano' : 'Mês';
  return `
    <div class="an-head">
      <div class="chip-group an-period" role="tablist" aria-label="Período">
        <button type="button" role="tab" aria-selected="${!year}" class="chip${year ? '' : ' active'}" data-action="bi-section" data-value="mes">Mês</button>
        <button type="button" role="tab" aria-selected="${year}" class="chip${year ? ' active' : ''}" data-action="bi-section" data-value="ano">Ano</button>
      </div>
      <div class="an-nav">
        <button type="button" class="icon-btn" data-action="${prev}" aria-label="${what} anterior"${canPrev ? '' : ' disabled'}>${iconChevronLeft}</button>
        <b class="an-nav__label">${label}<span class="sr-only">${aria}</span></b>
        <button type="button" class="icon-btn" data-action="${next}" aria-label="${what} seguinte"${canNext ? '' : ' disabled'}>${iconChevronRight}</button>
      </div>
    </div>`;
}

/** "Dezembro" (deste ano) ou "Set 2025". */
export const monthLabel = (k, cur) => (k.slice(0, 4) === cur.slice(0, 4) ? monthName(k) : `${monthName(k).slice(0, 3)} ${k.slice(0, 4)}`);
