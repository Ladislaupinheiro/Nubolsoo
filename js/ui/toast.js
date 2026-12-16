/* =========================================================
   ui/toast.js — Notificação breve (pílula sobre a barra de navegação), com ícone de confirmação.
   Modelo de texto: "Feito: o quê." e, quando dá para voltar atrás, a ação "Desfazer".
   ========================================================= */

import { el, escapeHtml, qsa } from '../core/dom.js';
import { iconAlert, iconCheck } from '../core/icons.js';

let toastTimer = null;

/**
 * Mostra uma mensagem breve. `kind`: 'ok' (✓, padrão), 'warn' (aviso: algo falta ou falhou) ou 'info' (sem ícone).
 * `undo`: função opcional; mostra "Desfazer" e dá mais tempo para lá tocar.
 */
export function showToast(msg, kind = 'ok', undo = null) {
  qsa('.toast').forEach((t) => t.remove());
  const t = el(`<div class="toast toast--${kind}${undo ? ' toast--undo' : ''}" role="status">${kind === 'ok' ? iconCheck : kind === 'warn' ? iconAlert : ''}<span>${escapeHtml(msg)}</span>${undo ? '<button type="button" class="toast__undo">Desfazer</button>' : ''}</div>`);
  if (undo) {
    t.querySelector('.toast__undo').addEventListener('click', () => {
      clearTimeout(toastTimer);
      t.remove();
      undo();
    }, { once: true });
  }
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.classList.add('is-leaving');
    setTimeout(() => t.remove(), 240);
  }, undo ? 5000 : 2200);
}
