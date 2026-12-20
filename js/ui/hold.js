/* =========================================================
   ui/hold.js — Manter premido para confirmar (apagar e outras ações que não se desfazem).

   Um botão com [data-hold] só confirma depois de o dedo ficar nele HOLD_MS; a barra por dentro enche
   enquanto se segura (--hold, de 0 a 1). Largar antes cancela. Um toque rápido diz como se faz.
   Teclado e leitores de ecrã (clique sem ponteiro, e.detail === 0) confirmam logo: já chegaram aqui
   por uma folha de confirmação, e segurar uma tecla não é um gesto que se possa pedir.

   Ao confirmar, o botão ganha data-held e recebe um clique: quem o ouve (ui/sheet.js, ou actions.js
   com data-action) só aceita cliques com data-held ou sem ponteiro.
   ========================================================= */

import { announce } from './a11y.js';
import { iconTrash } from '../core/icons.js';

export const HOLD_MS = 1100;

let active = null; // { btn, start, raf }

function stop(reset = true) {
  if (!active) return;
  cancelAnimationFrame(active.raf);
  if (reset) { active.btn.style.setProperty('--hold', '0'); active.btn.classList.remove('is-holding'); }
  active = null;
}

function tick() {
  if (!active) return;
  const p = Math.min(1, (performance.now() - active.start) / HOLD_MS);
  active.btn.style.setProperty('--hold', p.toFixed(3));
  if (p < 1) { active.raf = requestAnimationFrame(tick); return; }
  const btn = active.btn;
  stop(false);
  btn.classList.remove('is-holding');
  if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
  btn.dataset.held = '1';
  btn.click();
  setTimeout(() => { delete btn.dataset.held; btn.style.setProperty('--hold', '0'); }, 400);
}

/** Um clique neste botão vale como confirmação? (já segurado, ou vindo do teclado / leitor de ecrã) */
export const holdOk = (btn, e) => !!btn.dataset.held || !e || e.detail === 0;

document.addEventListener('pointerdown', (e) => {
  const btn = e.target.closest('[data-hold]');
  if (!btn || btn.disabled || e.button > 0) return;
  stop();
  active = { btn, start: performance.now(), raf: 0 };
  btn.classList.add('is-holding');
  active.raf = requestAnimationFrame(tick);
});
for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
  document.addEventListener(type, (e) => {
    if (!active) return;
    if (type === 'pointerleave' && e.target !== active.btn) return;
    const short = performance.now() - active.start < HOLD_MS;
    const btn = active.btn;
    stop();
    if (short && type === 'pointerup') {
      btn.classList.add('is-hint');
      announce('Mantém o dedo no botão para confirmar.');
      setTimeout(() => btn.classList.remove('is-hint'), 1600);
    }
  }, true);
}
// Sem menu de contexto (iOS) nem seleção de texto enquanto se segura.
document.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold]')) e.preventDefault(); });

/**
 * O HTML do botão. `attrs`: atributos extra, como `data-ok` (confirmações) ou `data-action="…" data-id="…"`
 * (actions.js só corre a ação depois de segurar). `icon`: por omissão, o caixote do lixo.
 */
export function holdButtonHtml(label, attrs = '', icon = iconTrash) {
  return `<button type="button" class="hold" data-hold ${attrs}><span class="hold__fill" aria-hidden="true"></span>${icon}<span class="hold__label">${label}</span><span class="hold__hint" aria-hidden="true">Mantém o dedo no botão</span></button>`;
}
