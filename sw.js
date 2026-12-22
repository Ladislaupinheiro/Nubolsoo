/* =========================================================
   sw.js — Service Worker (cache-first, app shell offline)
   ========================================================= */
const PREFIX = 'nubolso-';
const CACHE_NAME = PREFIX + 'v-a9ea4ee05e22';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/ajustes.css',
  './css/analises.css',
  './css/app.css',
  './css/futuro.css',
  './css/inicio.css',
  './css/movimentos.css',
  './css/pessoas.css',
  './css/recorrentes.css',
  './fonts/manrope.woff2',
  './js/app/actions.js',
  './js/app/bottomnav.js',
  './js/app/fab.js',
  './js/app/features.js',
  './js/app/main.js',
  './js/app/router.js',
  './js/app/topbar.js',
  './js/core/analysis.js',
  './js/core/balances.js',
  './js/core/banks.js',
  './js/core/budget.js',
  './js/core/cat-rules.js',
  './js/core/categories.js',
  './js/core/colors.js',
  './js/core/constants.js',
  './js/core/dates.js',
  './js/core/format.js',
  './js/core/goals.js',
  './js/core/ids.js',
  './js/core/kilapes.js',
  './js/core/ledger.js',
  './js/core/memo.js',
  './js/core/migrate.js',
  './js/core/num.js',
  './js/core/past.js',
  './js/core/people.js',
  './js/core/products.js',
  './js/core/rec-insights.js',
  './js/core/rec-match.js',
  './js/core/reconciled.js',
  './js/core/recurring.js',
  './js/core/savings.js',
  './js/core/security.js',
  './js/core/state.js',
  './js/core/suggest.js',
  './js/core/tx.js',
  './js/data/accounts.js',
  './js/data/backup.js',
  './js/data/budget.js',
  './js/data/categories.js',
  './js/data/db.js',
  './js/data/load.js',
  './js/data/people.js',
  './js/data/recurring.js',
  './js/data/save.js',
  './js/data/savings.js',
  './js/data/settings.js',
  './js/data/transactions.js',
  './js/features/ajustes/accounts.js',
  './js/features/ajustes/actions.js',
  './js/features/ajustes/categories.js',
  './js/features/ajustes/category-form.js',
  './js/features/ajustes/category-subs.js',
  './js/features/ajustes/index.js',
  './js/features/ajustes/profile.js',
  './js/features/ajustes/settings.js',
  './js/features/ajustes/wipe.js',
  './js/features/analises/actions.js',
  './js/features/analises/analysis.js',
  './js/features/analises/category.js',
  './js/features/analises/flow.js',
  './js/features/analises/index.js',
  './js/features/analises/limits.js',
  './js/features/analises/parts.js',
  './js/features/analises/where.js',
  './js/features/analises/year.js',
  './js/features/atualizar/index.js',
  './js/features/atualizar/update.js',
  './js/features/bloqueio/index.js',
  './js/features/bloqueio/lock.js',
  './js/features/boas-vindas/benefits.js',
  './js/features/boas-vindas/index.js',
  './js/features/boas-vindas/install.js',
  './js/features/boas-vindas/onboarding.js',
  './js/features/boas-vindas/steps.js',
  './js/features/copia/backup.js',
  './js/features/copia/index.js',
  './js/features/futuro/actions.js',
  './js/features/futuro/future.js',
  './js/features/futuro/goal-form.js',
  './js/features/futuro/goal-page.js',
  './js/features/futuro/index.js',
  './js/features/futuro/links.js',
  './js/features/futuro/moves.js',
  './js/features/futuro/open.js',
  './js/features/futuro/parts.js',
  './js/features/futuro/pot-form.js',
  './js/features/futuro/pot-page.js',
  './js/features/futuro/remove.js',
  './js/features/inicio/actions.js',
  './js/features/inicio/hero.js',
  './js/features/inicio/home.js',
  './js/features/inicio/index.js',
  './js/features/inicio/todo.js',
  './js/features/inicio/top.js',
  './js/features/movimentos/actions.js',
  './js/features/movimentos/check.js',
  './js/features/movimentos/daily.js',
  './js/features/movimentos/entries.js',
  './js/features/movimentos/filters.js',
  './js/features/movimentos/form-parts.js',
  './js/features/movimentos/index.js',
  './js/features/movimentos/list.js',
  './js/features/movimentos/search.js',
  './js/features/movimentos/transfer-form.js',
  './js/features/movimentos/tx-detail.js',
  './js/features/movimentos/tx-form.js',
  './js/features/movimentos/tx-incomes.js',
  './js/features/movimentos/tx-items.js',
  './js/features/movimentos/tx-smart.js',
  './js/features/movimentos/tx-who.js',
  './js/features/pessoas/actions.js',
  './js/features/pessoas/contact.js',
  './js/features/pessoas/entry.js',
  './js/features/pessoas/index.js',
  './js/features/pessoas/open.js',
  './js/features/pessoas/parts.js',
  './js/features/pessoas/people.js',
  './js/features/pessoas/person-page.js',
  './js/features/pessoas/register.js',
  './js/features/pessoas/remind.js',
  './js/features/pessoas/settle.js',
  './js/features/pessoas/summary.js',
  './js/features/pessoas/terms.js',
  './js/features/recorrentes/actions.js',
  './js/features/recorrentes/balance.js',
  './js/features/recorrentes/index.js',
  './js/features/recorrentes/list.js',
  './js/features/recorrentes/next.js',
  './js/features/recorrentes/parts.js',
  './js/features/recorrentes/rule-form.js',
  './js/features/recorrentes/rule-page.js',
  './js/shared/a11y.js',
  './js/shared/cat-icons.js',
  './js/shared/dom.js',
  './js/shared/form-parts.js',
  './js/shared/form.js',
  './js/shared/hold.js',
  './js/shared/icons.js',
  './js/shared/look.js',
  './js/shared/marks.js',
  './js/shared/more-menu.js',
  './js/shared/navigate.js',
  './js/shared/photo.js',
  './js/shared/reconciled.js',
  './js/shared/screens.js',
  './js/shared/sheet.js',
  './js/shared/text.js',
  './js/shared/theme.js',
  './js/shared/toast.js',
  './js/shared/viz.js',
  './js/shared/widgets.js',
  './icons/apple-touch-icon.png',
  './icons/banks/atlantico.svg',
  './icons/banks/bai.svg',
  './icons/banks/bfa.svg',
  './icons/banks/bic.svg',
  './icons/banks/sol.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  // Não chama self.skipWaiting() aqui: o novo SW fica em "waiting" até tocares em "Atualizar"
  // (features/atualizar/update.js). Assim nada se perde a meio de um registo.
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
