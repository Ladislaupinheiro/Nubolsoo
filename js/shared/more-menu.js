/* =========================================================
   shared/more-menu.js — O ⋮ de uma folha: as ações raras (repetir, apagar) num pequeno menu.
   ========================================================= */

import { el, qs } from './dom.js';
import { iconMoreDots } from './icons.js';

/** O botão ⋮ para `openSheet(…, { head })`. As ações raras (repetir, apagar) ficam lá, nunca à vista no corpo. */
export const moreHeadHtml = (label = 'Mais opções') =>
  `<button type="button" class="sheet__more" aria-label="${label}" aria-haspopup="true" aria-expanded="false">${iconMoreDots}</button>`;

/** Uma linha do menu ⋮: `attrs` traz o data-action (tratado em actions.js, como em qualquer outro botão). */
export const moreItemHtml = (icon, label, attrs) => `<button type="button" class="more-menu__item" ${attrs}>${icon}<span>${label}</span></button>`;

/**
 * Liga o ⋮ da folha aberta: um toque abre um pequeno menu por baixo dele; tocar fora (ou outra vez no ⋮) fecha.
 * Corre logo depois de openSheet().
 */
export function wireMoreMenu(itemsHtml) {
  const btn = qs('#sheetOverlay .sheet__more');
  if (!btn) return;
  const sheet = btn.closest('.sheet');
  let menu = null;
  const close = () => {
    if (!menu) return;
    menu.remove();
    menu = null;
    btn.setAttribute('aria-expanded', 'false');
  };
  btn.addEventListener('click', () => {
    if (menu) { close(); return; }
    menu = el(`<div class="more-menu mv-pop" role="group" aria-label="Mais opções">${itemsHtml}</div>`);
    btn.closest('.sheet__grab').appendChild(menu);
    btn.setAttribute('aria-expanded', 'true');
    const first = qs('button', menu);
    if (first) first.focus({ preventScroll: true });
  });
  sheet.addEventListener('click', (e) => { if (menu && !e.target.closest('.mv-pop, .sheet__more')) close(); });
  sheet.addEventListener('keydown', (e) => { if (menu && e.key === 'Escape') { e.stopPropagation(); close(); btn.focus(); } }, true);
}
