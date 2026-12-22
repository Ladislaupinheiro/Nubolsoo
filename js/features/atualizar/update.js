/* =========================================================
   features/atualizar/update.js — Versão nova sem sair do app, quando quiseres.
   Procura-se ao abrir, ao voltar ao app, quando a internet volta e de 30 em 30 min. O service worker descarrega-a
   inteira em fundo; só depois aparece o aviso, com "Atualizar" e "Depois". Nada se instala sem o pedires:
     • "Atualizar": o app recarrega, volta ao mesmo sítio e diz "Nubolso atualizado";
     • "Depois": o aviso sai e a linha fica nos Ajustes. Volta a lembrar um dia depois, ou se sair outra versão.
       Se entretanto o app for fechado por completo, o próprio navegador abre já com a nova.
   O aviso espera que acabes o que tens a meio: nunca aparece com uma folha, o bloqueio ou as boas-vindas à frente.
   Com código, atualizar não o volta a pedir (bloqueio/lock.js).
   ========================================================= */

import { render } from '../../shared/navigate.js';
import { announce, hasLayer } from '../../shared/a11y.js';
import { el, qs } from '../../shared/dom.js';
import { iconDownload } from '../../shared/icons.js';
import { showToast } from '../../shared/toast.js';

const HANDOFF = 'nubolso-update-handoff';
const CHECK_EVERY = 30 * 60 * 1000;
const REMIND_AFTER = 24 * 60 * 60 * 1000;
const GIVE_UP = 5000;

let registration = null;
let ready = false;    // há uma versão nova, já descarregada, à espera
let laterAt = 0;      // quando se tocou em "Depois"
let asked = false;    // tocou-se em "Atualizar"
let retry = null;

/** Há uma versão nova pronta a instalar? (a linha dos Ajustes) */
export const updateReady = () => ready;

/** Há alguma coisa a meio? (uma camada aberta ou um campo com o cursor) */
function busy() {
  const a = document.activeElement;
  return hasLayer() || !!(a && a.matches('input, textarea, select, [contenteditable="true"]'));
}

/* ------------------------------- O aviso ------------------------------- */

function hide() {
  const box = qs('#updateNotice');
  if (box) box.remove();
  document.body.classList.remove('has-update');
}

/** Mostra o aviso assim que não houver nada a meio. */
function show() {
  clearTimeout(retry);
  if (!ready || asked || qs('#updateNotice') || (laterAt && Date.now() - laterAt < REMIND_AFTER)) return;
  if (busy() || document.visibilityState === 'hidden') { retry = setTimeout(show, 1000); return; }
  const box = el(`
    <section class="update" id="updateNotice" aria-labelledby="updateT">
      <span class="update__icon" aria-hidden="true">${iconDownload}</span>
      <div class="update__txt"><h2 id="updateT">Há uma versão nova do Nubolso</h2><p>Os teus dados ficam iguais.</p></div>
      <div class="update__acts">
        <button type="button" class="btn btn-sm" data-action="update-later">Depois</button>
        <button type="button" class="btn btn-sm btn-accent" data-action="update-now">Atualizar</button>
      </div>
    </section>`);
  document.body.appendChild(box);
  // O + e as mensagens breves sobem para cima do aviso (css/app.css).
  document.body.style.setProperty('--update-h', `${box.offsetHeight + 12}px`);
  document.body.classList.add('has-update');
  announce('Há uma versão nova do Nubolso. Podes atualizar agora ou depois.');
}

/** "Depois": sai da frente, sem se perder. */
export function updateLater() {
  laterAt = Date.now();
  hide();
  render(); // nos Ajustes, a linha aparece já
  showToast('Fica nos Ajustes, para quando quiseres', 'info', null, 3500);
}

/** "Atualizar": a versão nova toma conta e a página recarrega (controllerchange). */
export function updateNow() {
  if (asked) return;
  asked = true;
  hide();
  showToast('A atualizar…', 'info', null, GIVE_UP);
  try {
    sessionStorage.setItem(HANDOFF, JSON.stringify({ at: Date.now(), unlocked: !qs('#lockScreen') }));
  } catch (e) { /* sem sessionStorage: recarrega na mesma */ }
  const w = registration && registration.waiting;
  if (w) w.postMessage({ type: 'SKIP_WAITING' });
  // Se o navegador não avisar que já mudou (ou outra janela já a instalou), recarrega-se na mesma.
  setTimeout(() => location.reload(), w ? GIVE_UP : 0);
}

/* ------------------------------ A procura ------------------------------ */

/** Outra janela instalou a versão nova: esta recarrega quando não houver nada a meio. */
function reloadWhenFree() {
  if (asked || !busy()) location.reload(); else setTimeout(reloadWhenFree, 1000);
}

/** Regista o service worker e fica à procura de versões novas. */
export async function setupUpdates() {
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  // Na primeira instalação ainda não há versão a correr: aí não se recarrega (interrompia as boas-vindas).
  let running = !!sw.controller, changed = false;
  sw.addEventListener('controllerchange', () => {
    if (!running) { running = true; return; }
    if (changed) return;
    changed = true;
    reloadWhenFree();
  });
  try {
    registration = await sw.register('./sw.js', { updateViaCache: 'none' });
  } catch (err) { console.warn('SW falhou:', err); return; }

  const reg = registration;
  const found = () => { ready = true; laterAt = 0; show(); };
  // Só há "controller" se já havia uma versão a correr: é uma atualização, não a primeira instalação.
  const follow = (w) => {
    if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && sw.controller) found(); });
  };
  if (reg.waiting && sw.controller) found();
  follow(reg.installing); // já a descarregar quando aqui se chegou
  reg.addEventListener('updatefound', () => follow(reg.installing));

  const check = () => { if (navigator.onLine !== false) reg.update().catch(() => {}); };
  const back = () => { if (document.visibilityState === 'visible') { check(); show(); } };
  document.addEventListener('visibilitychange', back);
  window.addEventListener('pageshow', (e) => { if (e.persisted) back(); });
  window.addEventListener('online', check);
  setInterval(back, CHECK_EVERY);
  check();
}

/** Depois de recarregar por uma atualização: { unlocked, hiddenAt } (uma vez só; null se não foi isso). */
export function takeUpdateHandoff() {
  try {
    const raw = sessionStorage.getItem(HANDOFF);
    sessionStorage.removeItem(HANDOFF);
    const h = raw ? JSON.parse(raw) : null;
    if (!h || Date.now() - h.at >= 60 * 1000) return null;
    // Saíste do app enquanto recarregava: o tempo fora conta para o bloqueio.
    return { unlocked: h.unlocked, hiddenAt: h.hiddenAt || (document.visibilityState === 'hidden' ? h.at : null) };
  } catch (e) { return null; }
}
