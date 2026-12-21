/* =========================================================
   sw.js — Service Worker (cache-first, app shell offline)
   ========================================================= */
const PREFIX = 'nubolso-';
const CACHE_NAME = PREFIX + 'v87';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  
  './css/app.css',
  './css/inicio.css',
  './css/movimentos.css',
  './css/analises.css',
  './css/recorrentes.css',
  './css/futuro.css',
  './css/pessoas.css',
  './css/ajustes.css',
  './fonts/manrope.woff2',
  './js/db.js',
  './js/main.js',
  './js/router.js',
  './js/actions.js',
  './js/data-io.js',
  './js/app-update.js',
  './js/core/constants.js',
  './js/core/state.js',
  './js/core/theme.js',
  './js/core/security.js',
  './js/core/dom.js',
  './js/core/format.js',
  './js/core/finance-selectors.js',
  './js/core/budget.js',
  './js/core/kilapes.js',
  './js/core/people.js',
  './js/core/ledger.js',
  './js/core/migrate.js',
  './js/core/products.js',
  './js/core/banks.js',
  './js/core/analysis.js',
  './js/core/rec-insights.js',
  './js/core/savings.js',
  './js/core/recurring.js',
  './js/core/rec-match.js',
  './js/core/icons.js',
  './js/core/cat-icons.js',
  './js/core/colors.js',
  './js/core/look.js',
  './js/core/past.js',
  './js/ui/a11y.js',
  './js/ui/toast.js',
  './js/ui/sheet.js',
  './js/ui/hold.js',
  './js/ui/form.js',
  './js/ui/widgets.js',
  './js/ui/text.js',
  './js/ui/viz.js',
  './js/views/topbar.js',
  './js/views/onboarding.js',
  './js/views/nav.js',
  './js/views/profile.js',
  './js/views/theme-sheet.js',
  './js/views/categories.js',

  './js/views/security-sheet.js',
  './js/views/dashboard.js',
  './js/views/transactions.js',
  './js/views/tx-form.js',
  './js/views/budget.js',
  './js/views/fab.js',
  './js/views/install.js',
  './js/views/bills.js',
  './js/views/people.js',
  './js/views/savings.js',
  './js/views/form-parts.js',
  './js/views/bi.js',
  './js/views/accounts.js',
  './js/views/recurring.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/banks/bai.svg',
  './icons/banks/bfa.svg',
  './icons/banks/bic.svg',
  './icons/banks/atlantico.svg',
  './icons/banks/sol.svg',
];

self.addEventListener('install', (event) => {
  // Não chama self.skipWaiting() aqui: o novo SW fica em estado "waiting"
  // até a página pedir a ativação (ver listener de 'message' abaixo),
  // dando ao utilizador a oportunidade de aceitar ou adiar a atualização.
  event.waitUntil(
    caches.open(CACHE_NAME)
      // 'reload': vai mesmo à rede. Um ficheiro velho guardado pelo navegador não pode entrar na versão nova.
      .then((cache) => cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: 'reload' }))))
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

/* O app corre sempre de uma só versão, a que foi instalada inteira: os ficheiros guardados nunca se atualizam um a um
   (uma mistura de ficheiros novos e velhos podia não abrir). Uma versão nova entra toda de uma vez, quando a aceitas. */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      // A página abre com atalhos na morada (?action=new-tx): é sempre a mesma.
      const hit = await cache.match(request, { ignoreSearch: request.mode === 'navigate' })
        || (request.mode === 'navigate' ? await cache.match('./index.html') : null);
      return hit || fetch(request);
    })
  );
});
