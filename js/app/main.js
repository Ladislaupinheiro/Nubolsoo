/* =========================================================
   app/main.js — Ponto de entrada da app. Único módulo carregado
   diretamente pelo index.html. Responsável apenas por arrancar
   a aplicação: liga tudo o resto (router, ações, vistas) e não
   contém lógica de domínio própria.
   ========================================================= */

import { todayISO } from '../core/dates.js';
import { autoPostedText } from '../core/recurring.js';
import { followMonth } from '../core/state.js';
import { requestPersistentStorage } from '../data/backup.js';
import { loadState } from '../data/load.js';
import { processRecurring } from '../data/recurring.js';
import { autoLabels, hasLayer, setupInput } from '../shared/a11y.js';
import { el, qs, reportProblem } from '../shared/dom.js';
import { onTap } from '../shared/form.js';
import { applyLook } from '../shared/look.js';
import { render } from '../shared/navigate.js';
import { closeSheet } from '../shared/sheet.js';
import { applyTheme, getStoredThemePref } from '../shared/theme.js';
import { showToast } from '../shared/toast.js';
import { chartWidth } from '../shared/viz.js';
import { autoFormatAmounts } from '../shared/widgets.js';
import { isPinSet, resumeHidden, setupAutoLock, showLockScreen, whenUnlocked } from '../features/bloqueio/index.js';
import { installLater, shouldOnboard, startOnboarding } from '../features/boas-vindas/index.js';
import { rescueCopy } from '../features/copia/index.js';
import { openGoalSheet } from '../features/futuro/index.js';
import { openTransactionSheet } from '../features/movimentos/index.js';
import { drawn, routeFromHash } from './router.js';
import { renderTopbar } from './topbar.js';
import { setupAutoUpdate, takeUpdateHandoff } from './update.js';

// Liga a delegação de eventos (data-action) assim que a app arranca, e o manter premido (apagar com atrito).
import './actions.js';
import '../shared/hold.js';

// Android: o pedido de instalação do sistema fica guardado para o botão "Pôr no ecrã principal" (boas-vindas/install.js).
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.deferredInstallPrompt = e;
});
window.addEventListener('appinstalled', () => {
  window.deferredInstallPrompt = null;
  installLater(); // o convite do Início sai
  render();
  showToast('Pronto: o Nubolso está no ecrã principal');
});

window.addEventListener('hashchange', () => {
  if (location.hash === drawn.hash) return;
  closeSheet();
  routeFromHash();
  render();
});

// Os gráficos desenham-se à largura do ecrã: ao rodar o telemóvel, desenham-se outra vez.
let chartW = chartWidth(), resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (chartWidth() !== chartW && !hasLayer()) { chartW = chartWidth(); render(); } }, 150);
});

// Barra compacta: aparece quando o título grande sai do ecrã.
let scrolledFlag = false;
window.addEventListener('scroll', () => {
  const s = window.scrollY > 56;
  if (s !== scrolledFlag) { scrolledFlag = s; document.body.classList.toggle('is-scrolled', s); }
}, { passive: true });

(async function init() {
  autoFormatAmounts();
  autoLabels();
  setupInput();
  applyTheme(getStoredThemePref());
  applyLook();
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
      if (getStoredThemePref() === 'system') { applyTheme('system'); renderTopbar(); }
    });
  }

  setupAutoLock();
  routeFromHash();
  try { await start(); } catch (err) { reportProblem(err); showBootError(); }
  setupUpdates();
})();

/** Carrega os dados e mostra o app. Com PIN, o bloqueio vem antes de qualquer valor aparecer. */
async function start() {
  await loadState();
  // Recarregou por uma versão nova: o bloqueio fica como estava (aberto não pede o código; o tempo fora conta igual).
  const updated = takeUpdateHandoff();
  if (isPinSet() && !(updated && updated.unlocked)) showLockScreen();
  if (updated && updated.hiddenAt) resumeHidden(updated.hiddenAt);
  // Uma recorrente automática que falhe a gravar não pode impedir o app de abrir: tenta-se outra vez ao voltar.
  const posted = await processRecurring().catch((err) => { reportProblem(err); return []; });
  requestPersistentStorage();
  render();
  // O que foi registado sozinho nunca passa em silêncio.
  if (posted.length) whenUnlocked(() => showToast(autoPostedText(posted), 'info'));
  if (updated) whenSeen(() => whenUnlocked(() => showToast('Nubolso atualizado', 'ok')));

  // App Shortcuts (long-press no ícone) chegam com ?action=... na URL
  const shortcutAction = new URLSearchParams(location.search).get('action');
  if (shortcutAction) history.replaceState(null, '', location.pathname + location.hash);
  if (await shouldOnboard()) startOnboarding();
  else if (shortcutAction === 'new-tx') whenUnlocked(() => openTransactionSheet());
  else if (shortcutAction === 'new-goal') whenUnlocked(() => openGoalSheet());
}

/** Corre `fn` quando o app estiver à vista (recarregado em segundo plano, o aviso espera por ti). */
function whenSeen(fn) {
  if (document.visibilityState === 'visible') { fn(); return; }
  const once = () => { if (document.visibilityState !== 'visible') return; document.removeEventListener('visibilitychange', once); setTimeout(fn, 400); };
  document.addEventListener('visibilitychange', once);
}

/** Os dados não abriram: diz-se, e há sempre um caminho (tentar outra vez, ou levar uma cópia). */
function showBootError() {
  const box = el(`
    <section class="card" role="alert">
      <p class="display">O Nubolso não abriu os teus dados</p>
      <p class="card-note">Continuam guardados neste telemóvel. Tenta outra vez; se não der, fecha o app por completo e volta a abrir.</p>
      <div class="stack-sm">
        <button type="button" class="btn btn-accent btn-block" data-retry>Tentar outra vez</button>
        <button type="button" class="btn btn-block" data-rescue>Guardar uma cópia</button>
      </div>
    </section>`);
  qs('[data-retry]', box).addEventListener('click', () => location.reload());
  onTap(qs('[data-rescue]', box), rescueCopy);
  qs('#main').replaceChildren(box);
}

/* Nenhuma falha passa em silêncio: o que não foi tratado no sítio próprio avisa aqui. */
window.addEventListener('unhandledrejection', () => showToast('Algo falhou. Confirma se ficou guardado.', 'warn'));

async function setupUpdates() {
  if ('serviceWorker' in navigator) {
    try {
      // Na primeira instalação ainda não há versão a correr: aí não se recarrega (interrompia as boas-vindas).
      let running = !!navigator.serviceWorker.controller;
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!running) { running = true; return; }
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
      const reg = await navigator.serviceWorker.register('./sw.js');
      // Procura e aplica versões novas sozinho, sem fechar o app (app/update.js).
      setupAutoUpdate(reg);
    } catch (err) {
      console.warn('SW falhou:', err);
    }
  }
}

/* O dia em que o ecrã foi desenhado. Se mudar com o app aberto (ou em segundo plano), tudo se refaz: "hoje", o mês,
   o que está em atraso e as recorrentes entretanto vencidas. */
let day = todayISO();
async function catchUp() {
  try {
    await loadState(); // o que entretanto foi registado noutra janela já conta
    const posted = await processRecurring();
    const newDay = day !== todayISO();
    if (!posted.length && !newDay) return;
    day = todayISO();
    followMonth();
    render();
    if (posted.length) whenUnlocked(() => showToast(autoPostedText(posted), 'info'));
  } catch (err) { reportProblem(err); } // nada se perdeu: volta a tentar-se da próxima vez
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') catchUp(); });
setInterval(() => { if (document.visibilityState === 'visible' && day !== todayISO()) catchUp(); }, 20000);
