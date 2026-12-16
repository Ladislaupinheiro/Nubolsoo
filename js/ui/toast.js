/* =========================================================
   ui/toast.js — Notificação breve (pílula sobre a barra de navegação), com ícone de confirmação.
   Modelo de texto: "Feito: o quê." e, quando dá para voltar atrás, a ação "Desfazer".
   ========================================================= */

import { el, escapeHtml, qsa } from '../core/dom.js';
import { iconAlert, iconCheck } from '../core/icons.js';
import { announce } from './a11y.js';

let toastTimer = null;

/**
 * Mostra uma mensagem breve (e anuncia-a ao leitor de ecrã). `kind`: 'ok' (✓, padrão), 'warn' (aviso: algo falta
 * ou falhou) ou 'info' (sem ícone). `undo`: função opcional; mostra "Desfazer" e dá mais tempo para lá tocar —
 * com o foco ou o rato em cima, o tempo para.
 */
export function showToast(msg, kind = 'ok', undo = null, ms = undo ? 5000 : 2200) {
  qsa('.toast').forEach((t) => t.remove());
  const t = el(`<div class="toast toast--${kind}${undo ? ' toast--undo' : ''}">${kind === 'ok' ? iconCheck : kind === 'warn' ? iconAlert : ''}<span>${escapeHtml(msg)}</span>${undo ? '<button type="button" class="toast__undo">Desfazer</button>' : ''}</div>`);
  const leave = () => {
    t.classList.add('is-leaving');
    t.addEventListener('animationend', () => t.remove());
    setTimeout(() => t.remove(), 400);
  };
  const wait = () => { clearTimeout(toastTimer); toastTimer = setTimeout(leave, ms); };
  if (undo) {
    t.querySelector('.toast__undo').addEventListener('click', () => {
      clearTimeout(toastTimer);
      t.remove();
      undo();
    }, { once: true });
    ['focusin', 'pointerenter'].forEach((k) => t.addEventListener(k, () => clearTimeout(toastTimer)));
    ['focusout', 'pointerleave'].forEach((k) => t.addEventListener(k, wait));
  }
  document.body.appendChild(t);
  announce(undo ? `${msg.replace(/\.$/, '')}. Dá para desfazer.` : msg, kind === 'warn');
  wait();
}
