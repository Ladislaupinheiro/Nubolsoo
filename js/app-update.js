/* =========================================================
   app-update.js — Aviso de nova versão disponível e aplicação da atualização do service worker.
   ========================================================= */

import { el, qs } from './core/dom.js';
import { announce } from './ui/a11y.js';

let waitingWorker = null;

export function showUpdateBanner(worker) {
  waitingWorker = worker;
  if (qs('#updateBanner')) return; // já visível
  const banner = el(`
    <div class="update-banner" id="updateBanner" role="region" aria-label="Atualização">
      <div class="update-banner__text">
        <strong class="display">Nova versão pronta</strong>
        <span>Atualiza para ver as novidades.</span>
      </div>
      <div class="update-banner__actions">
        <button type="button" class="btn btn-ghost btn-sm" data-action="update-later">Depois</button>
        <button type="button" class="btn btn-accent btn-sm" data-action="update-now">Atualizar</button>
      </div>
    </div>
  `);
  document.body.appendChild(banner);
  announce('Nova versão pronta. Atualiza para ver as novidades.');
}

export function hideUpdateBanner() {
  const b = qs('#updateBanner');
  if (b) b.remove();
}

/** Aplica a atualização em espera do service worker (chamado pela ação "update-now"). */
export function applyPendingUpdate() {
  if (waitingWorker) waitingWorker.postMessage({ type: 'SKIP_WAITING' });
}
