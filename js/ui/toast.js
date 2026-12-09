/* =========================================================
   ui/toast.js — Notificação breve (pílula sobre a barra de navegação), com ícone de confirmação.
   ========================================================= */

import { el, escapeHtml, qsa } from '../core/dom.js';
import { iconAlert, iconCheck } from '../core/icons.js';

let toastTimer = null;

/** Mostra uma mensagem breve. `kind`: 'ok' (✓, padrão), 'warn' (aviso: algo falta ou falhou) ou 'info' (sem ícone). */
export function showToast(msg, kind = 'ok') {
  qsa('.toast').forEach((t) => t.remove());
  const t = el(`<div class="toast toast--${kind}" role="status">${kind === 'ok' ? iconCheck : kind === 'warn' ? iconAlert : ''}<span>${escapeHtml(msg)}</span></div>`);
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.classList.add('is-leaving');
    setTimeout(() => t.remove(), 240);
  }, 2200);
}
