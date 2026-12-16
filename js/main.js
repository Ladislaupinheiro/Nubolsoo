/* =========================================================
   main.js — Ponto de entrada da app. Único módulo carregado
   diretamente pelo index.html. Responsável apenas por arrancar
   a aplicação: liga tudo o resto (router, ações, vistas) e não
   contém lógica de domínio própria.
   ========================================================= */

import { applyTheme, getStoredThemePref } from './core/theme.js';
import { loadState, STATE } from './core/state.js';
import { drawn, render, routeFromHash } from './router.js';
import { renderTopbar } from './views/topbar.js';
import { openTransactionSheet } from './views/tx-form.js';
import { openGoalSheet } from './views/savings.js';
import { setupAutoLock, showLockScreen } from './views/security-sheet.js';
import { showUpdateBanner } from './app-update.js';
import { autoPostedText, processRecurring } from './core/recurring.js';
import { showToast } from './ui/toast.js';
import { autoLabels, hasLayer, setupInput } from './ui/a11y.js';
import { closeSheet } from './ui/sheet.js';
import { chartWidth } from './ui/viz.js';
import { autoFormatAmounts } from './ui/widgets.js';
import { requestPersistentStorage } from './data-io.js';
import { shouldOnboard, startOnboarding } from './views/onboarding.js';

// Liga a delegação de eventos (data-action) assim que a app arranca.
import './actions.js';

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.deferredInstallPrompt = e;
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
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
      if (getStoredThemePref() === 'system') { applyTheme('system'); renderTopbar(); }
    });
  }

  setupAutoLock();
  routeFromHash();
  await loadState();
  const posted = await processRecurring();
  requestPersistentStorage();
  render();
  // O que foi registado sozinho nunca passa em silêncio.
  if (posted.length) showToast(autoPostedText(posted), 'info');

  // App Shortcuts (long-press no ícone) chegam com ?action=... na URL
  const shortcutAction = new URLSearchParams(location.search).get('action');
  if (shortcutAction === 'new-tx') openTransactionSheet();
  if (shortcutAction === 'new-goal') openGoalSheet();
  if (shortcutAction) {
    history.replaceState(null, '', location.pathname + location.hash);
  }

  if (STATE.security && STATE.security.pinHash) {
    showLockScreen();
  } else if (await shouldOnboard()) {
    startOnboarding();
  }

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');

      // Já existe um SW novo à espera (ex: separador ficou aberto durante a atualização)
      if (reg.waiting && navigator.serviceWorker.controller) {
        showUpdateBanner(reg.waiting);
      }

      // Deteta quando um novo SW termina de instalar
      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          // 'controller' só existe se já havia um SW ativo antes,
          // ou seja: isto é uma atualização, não a primeira instalação.
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateBanner(newWorker);
          }
        });
      });

      // Verifica periodicamente se há uma nova versão publicada
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);

      // Quando o novo SW assume o controlo, recarrega a página uma única vez
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
    } catch (err) {
      console.warn('SW falhou:', err);
    }
  }
})();

// Ao voltar à app (ex.: aberta há dias em segundo plano), gera os recorrentes entretanto vencidos.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  await loadState(); // o que entretanto foi registado noutra janela já conta
  const posted = await processRecurring();
  if (!posted.length) return;
  render();
  showToast(autoPostedText(posted), 'info');
});
