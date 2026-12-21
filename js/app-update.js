/* =========================================================
   app-update.js — Versão nova sem fechar o app.
   Procura-se uma versão nova ao abrir, ao voltar ao app, quando a internet volta e de 30 em 30 min.
   O service worker descarrega-a inteira em fundo; depois aplica-se sozinha num momento seguro:
     • quando sais do app (fica em segundo plano), sem folha aberta nem nada escrito a meio;
     • ou, com o app à vista, depois de 30 s sem lhe tocares, também sem nada a meio.
   Ao recarregar, o app volta ao mesmo sítio e diz "Nubolso atualizado". Com código, não pede o código por
   causa da atualização: conta o tempo como se o app nunca tivesse recarregado (security-sheet.js).
   ========================================================= */

const HANDOFF = 'nubolso-update-handoff';
const CHECK_EVERY = 30 * 60 * 1000;
const IDLE_MS = 30 * 1000;

let waiting = null;      // o service worker novo, já instalado, à espera
let lastTouch = Date.now();
let hiddenSince = null;

/** Há alguma coisa a meio? (uma folha aberta, as boas-vindas, um campo com o cursor) */
function busy() {
  if (document.querySelector('.sheet-overlay, #onboarding')) return true;
  const a = document.activeElement;
  return !!(a && a.matches && a.matches('input, textarea, select, [contenteditable="true"]'));
}

function apply() {
  if (!waiting) return;
  const w = waiting;
  waiting = null;
  try {
    sessionStorage.setItem(HANDOFF, JSON.stringify({
      at: Date.now(),
      unlocked: !document.getElementById('lockScreen'),
      hiddenAt: document.visibilityState === 'hidden' ? hiddenSince || Date.now() : null
    }));
  } catch (e) { /* sem sessionStorage: recarrega na mesma */ }
  w.postMessage({ type: 'SKIP_WAITING' }); // o controllerchange (main.js) recarrega a página
}

/** Aplica já, se for um bom momento; senão espera pelo próximo. */
function tryApply() {
  if (!waiting) return;
  const hidden = document.visibilityState === 'hidden';
  // Em segundo plano o ecrã de bloqueio não conta como "a meio": o app volta a pedi-lo igual.
  if (busy()) return;
  if (hidden || Date.now() - lastTouch >= IDLE_MS) apply();
}

/** Liga a procura e a aplicação automática a um registo do service worker. */
export function setupAutoUpdate(reg) {
  const check = () => { if (navigator.onLine !== false) reg.update().catch(() => {}); };
  const found = (w) => { waiting = w; tryApply(); };

  if (reg.waiting && navigator.serviceWorker.controller) found(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    if (!w) return;
    w.addEventListener('statechange', () => {
      // Só há "controller" se já havia uma versão a correr: é uma atualização, não a primeira instalação.
      if (w.state === 'installed' && navigator.serviceWorker.controller) found(w);
    });
  });

  ['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, () => { lastTouch = Date.now(); }, { capture: true, passive: true }));
  document.addEventListener('scroll', () => { lastTouch = Date.now(); }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenSince = Date.now(); tryApply(); return; }
    hiddenSince = null;
    lastTouch = Date.now();
    check();
  });
  window.addEventListener('online', check);
  setInterval(() => { if (document.visibilityState === 'visible') check(); }, CHECK_EVERY);
  setInterval(tryApply, 5000);
}

/** Depois de recarregar por uma atualização: { unlocked, hiddenAt } (uma vez só; null se não foi isso). */
export function takeUpdateHandoff() {
  try {
    const raw = sessionStorage.getItem(HANDOFF);
    sessionStorage.removeItem(HANDOFF);
    const h = raw ? JSON.parse(raw) : null;
    return h && Date.now() - h.at < 60 * 1000 ? h : null;
  } catch (e) { return null; }
}
