/* =========================================================
   shared/marks.js — As marcas pequenas de cada coisa, iguais em todos os ecrãs: a conta (logótipo ou ícone), a pessoa
   (foto ou iniciais) e a meta ou aplicação (azulejo).
   ========================================================= */

import { bankOf } from '../core/banks.js';
import { accountIconKey } from '../core/cat-rules.js';
import { tintStyle } from '../core/colors.js';
import { CATEGORY_PALETTE } from '../core/constants.js';
import { initials, personColor } from '../core/people.js';
import { itemColor, itemIcon } from '../core/savings.js';
import { catIconSvg } from './cat-icons.js';
import { escapeHtml } from './dom.js';

export function accountDotHtml(acc, size) {
  const bank = bankOf(acc);
  if (bank) return `<div class="cat-dot cat-dot--logo${size === 'sm' ? ' cat-dot--sm' : ''}"><img src="${bank.logo}" alt="" width="40" height="40" decoding="async"></div>`;
  const color = acc.color || CATEGORY_PALETTE[0];
  return `<div class="cat-dot${size === 'sm' ? ' cat-dot--sm' : ''}" style="${tintStyle(color)}">${catIconSvg(accountIconKey(acc.type))}</div>`;
}

/** Avatar da pessoa: foto, ou iniciais na cor fixa da pessoa. */
export function personAvatarHtml(p, extraClass = '') {
  if (p.photo) return `<div class="avatar avatar--photo ${extraClass}"><img src="${p.photo}" alt=""></div>`;
  return `<div class="avatar pp-av ${extraClass}" style="--tc:var(--${personColor(p)})" aria-hidden="true">${escapeHtml(initials(p.name))}</div>`;
}

/** Azulejo de uma meta ou aplicação. */
export function tileHtml(x, size = '') {
  const c = itemColor(x);
  return `<div class="cat-dot${size ? ' cat-dot--' + size : ''}" style="${tintStyle(c)}">${catIconSvg(itemIcon(x))}</div>`;
}
