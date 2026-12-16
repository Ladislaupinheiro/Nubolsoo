/* =========================================================
   ui/sheet.js — Folha inferior (bottom sheet): abrir, fechar (toque fora, botão ×, ou arrastar para baixo)
   e confirmação própria (substitui o confirm() nativo, que em PWA no iOS parece uma página web).
   ========================================================= */

import { el, qs } from '../core/dom.js';

/* ----------------------- Sheet (modal inferior) ----------------------- */
export function openSheet(titleHtml, bodyEl) {
  const previous = qs('#sheetOverlay');
  const overlay = el(`<div class="sheet-overlay" id="sheetOverlay"></div>`);
  const sheet = el(`
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="sheet__grab"><div class="sheet__handle"></div>
        <div class="sheet__head">
          <h2 class="sheet__title display">${titleHtml}</h2>
          <button type="button" class="sheet__close" data-action="close-sheet" aria-label="Fechar">×</button>
        </div>
      </div>
      <div class="sheet__body"></div>
    </div>
  `);
  qs('.sheet__body', sheet).appendChild(bodyEl);
  overlay.appendChild(sheet);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeSheet(); });
  enableDragToDismiss(sheet);
  // Trocar de folha (ex.: lista → formulário) é imediato: a nova entra sem esperar pela saída da anterior.
  if (previous) { previous.remove(); overlay.style.animation = 'none'; sheet.style.animation = 'none'; }
  document.body.appendChild(overlay);
  const firstField = qs('[autofocus]', sheet);
  if (firstField) setTimeout(() => firstField.focus({ preventScroll: true }), previous ? 0 : 380);
}

/** Fecha a folha com animação de saída (desce e esmaece). */
export function closeSheet() {
  const o = qs('#sheetOverlay');
  if (!o) return;
  o.removeAttribute('id');
  o.classList.add('is-closing');
  setTimeout(() => o.remove(), 240);
}

/** Arrastar o topo da folha para baixo fecha-a (gesto esperado no iOS). */
function enableDragToDismiss(sheet) {
  const grab = qs('.sheet__grab', sheet);
  let startY = null, dy = 0;
  grab.addEventListener('touchstart', (e) => { startY = e.touches[0].clientY; dy = 0; sheet.style.transition = 'none'; }, { passive: true });
  grab.addEventListener('touchmove', (e) => {
    if (startY == null) return;
    dy = Math.max(0, e.touches[0].clientY - startY);
    sheet.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  const end = () => {
    if (startY == null) return;
    sheet.style.transition = '';
    if (dy > 110) { sheet.style.transform = ''; closeSheet(); } else sheet.style.transform = '';
    startY = null;
  };
  grab.addEventListener('touchend', end);
  grab.addEventListener('touchcancel', end);
}

/**
 * Pede confirmação numa folha; resolve true/false. `message` é a pergunta (em destaque) e `detail`,
 * opcional, diz o que acontece. Uso: if (await askConfirm('Apagar?', 'Apagar', true, 'Não dá para desfazer.')) …
 */
export function askConfirm(message, confirmLabel = 'Apagar', danger = true, detail = '') {
  return new Promise((resolve) => {
    const overlay = el(`<div class="sheet-overlay" id="confirmOverlay" style="z-index:80"></div>`);
    const box = el(`
      <div class="sheet confirm" role="alertdialog" aria-modal="true">
        <div class="sheet__grab"><div class="sheet__handle"></div></div>
        <p class="confirm__msg">${message}</p>
        ${detail ? `<p class="confirm__detail">${detail}</p>` : ''}
        <div class="stack-sm">
          <button type="button" class="btn btn-block ${danger ? 'btn-danger' : 'btn-accent'}" data-ok>${confirmLabel}</button>
          <button type="button" class="btn btn-block btn-ghost" data-cancel>Cancelar</button>
        </div>
      </div>
    `);
    overlay.appendChild(box);
    const done = (v) => {
      overlay.classList.add('is-closing');
      setTimeout(() => overlay.remove(), 240);
      resolve(v);
    };
    qs('[data-ok]', box).addEventListener('click', () => done(true));
    qs('[data-cancel]', box).addEventListener('click', () => done(false));
    overlay.addEventListener('click', (e) => { if (e.target === overlay) done(false); });
    document.body.appendChild(overlay);
  });
}
