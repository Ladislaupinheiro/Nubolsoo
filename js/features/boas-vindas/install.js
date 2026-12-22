/* =========================================================
   features/boas-vindas/install.js — Pôr o app no ecrã principal.
   Android (Chrome e afins): o pedido do próprio sistema, se o navegador o deu (beforeinstallprompt, em main.js);
   senão, e sempre no iPhone, um guia curto e animado: um telemóvel desenhado mostra onde tocar, passo a passo.
   No iPhone, o app do ecrã principal tem os seus próprios dados (não vê os do Safari): com dados, o guia lembra
   primeiro a cópia de segurança, para a restaurares já no app.
   ========================================================= */

import { STATE } from '../../core/state.js';
import { el, qs, qsa } from '../../shared/dom.js';
import { iconCheck } from '../../shared/icons.js';
import { openSheet } from '../../shared/sheet.js';
import { brandMarkHtml } from '../../shared/widgets.js';

const LATER_KEY = 'nubolso-install-later';

/** Já está a correr como app (aberto pelo ícone)? */
const isStandalone = () => window.navigator.standalone === true
  || !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
/** iPhone ou iPad (o iPad recente apresenta-se como Mac com ecrã tátil). */
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** Faz sentido oferecer a instalação: no navegador, não no app já instalado. */
export const canInstall = () => !isStandalone();

/** "Agora não": o convite sai do Início (a opção continua nos Ajustes). */
export function installLater() { try { localStorage.setItem(LATER_KEY, String(Date.now())); } catch (e) { /* sem espaço: fica para a próxima */ } }
const saidLater = () => { try { return !!localStorage.getItem(LATER_KEY); } catch (e) { return false; } };

/** O convite no Início: só no navegador e até dizeres "Agora não". */
export function installCardHtml() {
  if (!canInstall() || saidLater()) return '';
  const ios = isIOS();
  return `
    <section class="card in-card in-install" aria-labelledby="inInstT">
      <div class="in-install__top">
        ${brandMarkHtml('in-install__mark')}
        <div class="in-install__body">
          <h2 class="in-head__q" id="inInstT">Põe o Nubolso no ecrã principal</h2>
          <p class="in-install__txt">Abre num toque, em ecrã inteiro, como os outros apps${ios ? '. No iPhone, os teus dados também ficam mais protegidos.' : '.'}</p>
        </div>
      </div>
      <div class="in-install__acts">
        <button type="button" class="btn btn-accent" data-action="install-app">${!ios && window.deferredInstallPrompt ? 'Instalar' : 'Ver como'}</button>
        <button type="button" class="btn btn-ghost" data-action="install-later">Agora não</button>
      </div>
    </section>`;
}

/** Instalar: o pedido do sistema quando existe; senão, o guia. */
export async function openInstall() {
  const ask = window.deferredInstallPrompt;
  if (ask && !isIOS()) {
    window.deferredInstallPrompt = null;
    try { await ask.prompt(); } catch (e) { openGuide('android'); }
    return;
  }
  openGuide(isIOS() ? 'ios' : 'android');
}

/* ----------------------------- O guia ----------------------------- */

/** Os passos de cada sistema (também nas boas-vindas, sem o desenho). */
export const INSTALL_STEPS = {
  ios: [
    { t: 'Toca em <b>Partilhar</b>', s: 'Em baixo, no Safari. Se não o vires, toca primeiro em <b>⋯</b>.' },
    { t: 'Escolhe <b>Adicionar ao ecrã principal</b>', s: 'Se não aparecer logo, desliza a lista para cima.' },
    { t: 'Toca em <b>Adicionar</b>', s: 'O Nubolso fica junto dos teus apps. Abre-o sempre pelo ícone.' }
  ],
  android: [
    { t: 'Toca em <b>⋮</b>', s: 'No canto de cima do navegador.' },
    { t: 'Escolhe <b>Instalar app</b>', s: 'Nalguns telemóveis diz <b>Adicionar ao ecrã principal</b>.' },
    { t: 'Confirma em <b>Instalar</b>', s: 'O Nubolso fica junto dos teus apps. Abre-o sempre pelo ícone.' }
  ]
};

const ICON = '<img class="ig-icon" src="icons/apple-touch-icon.png" alt="" width="40" height="40">';
const SHARE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg>';
const ADDSQ = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
const dots = (n) => Array.from({ length: n }, () => '<i></i>').join('');

/** O telemóvel desenhado: as quatro cenas (passo 1, 2, 3 e o ícone no ecrã principal), uma de cada vez. */
function phoneHtml(os) {
  const page = `<div class="ig-page">${'<i></i>'.repeat(5)}</div>`;
  const home = `
    <div class="ig-scene ig-home">
      <div class="ig-grid">${dots(11)}<span class="ig-new">${ICON}<small>Nubolso</small></span></div>
    </div>`;
  if (os === 'ios') {
    return `
      <div class="ig-phone ig-phone--ios">
        <div class="ig-scene ig-browser">
          ${page}
          <div class="ig-url">nubolso</div>
          <div class="ig-bar"><i>‹</i><i>›</i><b class="ig-share">${SHARE}</b><i>⧉</i><i>⋯</i></div>
        </div>
        <div class="ig-scene ig-shares">
          <div class="ig-sheet">
            <div class="ig-sheet__app">${ICON}<span><b>Nubolso</b><small>nubolso</small></span></div>
            <div class="ig-row">Copiar</div>
            <div class="ig-row">Adicionar aos favoritos</div>
            <div class="ig-row is-hit">Adicionar ao ecrã principal${ADDSQ}</div>
          </div>
        </div>
        <div class="ig-scene ig-add">
          <div class="ig-panel">
            <div class="ig-panel__head"><span>Cancelar</span><b>Adicionar</b></div>
            <div class="ig-panel__app">${ICON}<span>Nubolso</span></div>
          </div>
        </div>
        ${home}
        <span class="ig-tap" aria-hidden="true"></span>
      </div>`;
  }
  return `
    <div class="ig-phone ig-phone--android">
      <div class="ig-scene ig-browser">
        <div class="ig-top"><div class="ig-url">nubolso</div><b class="ig-kebab">⋮</b></div>
        ${page}
      </div>
      <div class="ig-scene ig-shares">
        <div class="ig-menu">
          <div class="ig-row">Novo separador</div>
          <div class="ig-row">Histórico</div>
          <div class="ig-row">Transferências</div>
          <div class="ig-row is-hit">Instalar app</div>
        </div>
      </div>
      <div class="ig-scene ig-add">
        <div class="ig-dialog">
          <b>Instalar app?</b>
          <div class="ig-panel__app">${ICON}<span>Nubolso</span></div>
          <div class="ig-dialog__acts"><span>Cancelar</span><b>Instalar</b></div>
        </div>
      </div>
      ${home}
      <span class="ig-tap" aria-hidden="true"></span>
    </div>`;
}

function openGuide(os = isIOS() ? 'ios' : 'android') {
  const steps = INSTALL_STEPS[os];
  // iPhone com dados no Safari (movimentos ou contas já com saldo): o app instalado começa vazio.
  // Primeiro a cópia, depois restaurá-la lá (as boas-vindas do app instalado oferecem isso logo).
  const carry = os === 'ios' && (STATE.transactions.length > 0 || STATE.accounts.some((a) => a.openingBalance));
  const body = el(`
    <div class="stack ig" data-s="0">
      ${carry ? `
      <div class="ig-carry">
        <p><b>Antes, faz uma cópia dos teus dados.</b> No iPhone, o app do ecrã principal começa vazio: lá, toca em <b>Restaura a cópia</b> logo nas boas-vindas.</p>
        <button type="button" class="btn btn-sm" data-action="export-data">Fazer a cópia agora</button>
      </div>` : ''}
      <div class="ig-stage" aria-hidden="true">${phoneHtml(os)}</div>
      <ol class="ig-steps">
        ${steps.map((s, i) => `
        <li><button type="button" class="ig-step" data-go="${i}">
          <span class="ig-step__n"><span>${i + 1}</span>${iconCheck}</span>
          <span class="ig-step__body"><span class="ig-step__t">${s.t}</span><span class="ig-step__s">${s.s}</span></span>
        </button></li>`).join('')}
      </ol>
      <button type="button" class="btn btn-accent btn-block" data-action="close-sheet">Percebi</button>
    </div>`);
  openSheet(os === 'ios' ? 'No iPhone, em 3 toques' : 'No Android, em 3 toques', body);

  // A animação: cada cena fica ~2,4 s; a última (o ícone já no ecrã) um pouco mais; depois recomeça.
  // Com "reduzir movimento", não avança sozinha: tocar num passo mostra-o.
  const tap = qs('.ig-tap', body);
  const show = (s) => {
    body.dataset.s = String(s);
    tap.style.animation = 'none'; void tap.offsetWidth; tap.style.animation = ''; // o toque recomeça em cada cena
    qsa('.ig-step', body).forEach((b, i) => { b.classList.toggle('is-on', i === s); b.classList.toggle('is-done', i < s); b.setAttribute('aria-current', i === s ? 'step' : 'false'); });
  };
  show(0);
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let s = 0, timer = null;
  const tick = () => {
    if (!body.isConnected) return; // a folha fechou: pára
    s = (s + 1) % 4;
    show(s);
    timer = setTimeout(tick, s === 3 ? 3200 : 2400);
  };
  if (!still) timer = setTimeout(tick, 2400);
  qsa('.ig-step', body).forEach((b) => b.addEventListener('click', () => {
    clearTimeout(timer);
    s = Number(b.dataset.go);
    show(s);
    if (!still) timer = setTimeout(tick, 4000);
  }));
  qs('.ig-stage', body).addEventListener('click', () => { clearTimeout(timer); tick(); });
}
