/* =========================================================
   shared/sheet.js — Folha inferior (bottom sheet): abrir, fechar (toque fora, botão ×, Esc, ou arrastar para baixo)
   e confirmação própria (substitui o confirm() nativo, que em PWA no iOS parece uma página web).
   ========================================================= */

import { openerOf, trapFocus } from './a11y.js';
import { el, escapeHtml, qs } from './dom.js';
import { holdButtonHtml, holdOk } from './hold.js';

/** Põe a camada no ecrã com o foco preso nela. Devolve a função que a fecha, com a animação de saída. */
function mount(overlay, sheet, { onDismiss, opener, target }) {
  overlay.appendChild(sheet);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) onDismiss(); });
  enableDragToDismiss(sheet, onDismiss);
  document.body.appendChild(overlay);
  const release = trapFocus(overlay, { target: target || sheet, onEscape: onDismiss, opener });
  return (instant) => {
    if (instant) { overlay.remove(); release(); return; }
    overlay.classList.add('is-closing');
    release();
    overlay.addEventListener('animationend', (e) => { if (e.target === sheet) overlay.remove(); });
    setTimeout(() => overlay.remove(), 400); // se a animação não chegar a correr
  };
}

/* ----------------------- Sheet (modal inferior) ----------------------- */
let closeCurrent = null;

/**
 * Abre uma folha. `opts.head`: HTML extra no cabeçalho, antes do × (ex.: o botão ⋮ de mais opções, onde fica
 * o apagar: nunca à vista no corpo da folha).
 */
export function openSheet(titleHtml, bodyEl, opts = {}) {
  const previous = qs('#sheetOverlay');
  const overlay = el('<div class="sheet-overlay" id="sheetOverlay"></div>');
  const sheet = el(`
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">
      <div class="sheet__grab"><div class="sheet__handle"></div>
        <div class="sheet__head">
          <h2 class="sheet__title display" id="sheetTitle">${titleHtml}</h2>
          ${opts.head || ''}<button type="button" class="sheet__close" data-action="close-sheet" aria-label="Fechar">×</button>
        </div>
      </div>
      <div class="sheet__body"></div>
    </div>
  `);
  qs('.sheet__body', sheet).appendChild(bodyEl);
  // Trocar de folha (ex.: lista → formulário) é imediato: a nova entra sem esperar pela saída da anterior.
  const opener = previous ? openerOf(previous) : null;
  if (previous) { overlay.classList.add('is-swap'); closeCurrent(true); }
  closeCurrent = mount(overlay, sheet, { onDismiss: closeSheet, opener });
  const firstField = qs('[autofocus]', sheet);
  if (!firstField) return;
  // Só com a folha parada: o teclado a abrir a meio da subida fazia-a prender.
  const focus = () => { clearTimeout(late); if (!sheet.contains(document.activeElement) || document.activeElement === sheet) firstField.focus({ preventScroll: true }); };
  const late = setTimeout(focus, previous ? 0 : 700);
  sheet.addEventListener('animationend', (e) => { if (e.target === sheet) focus(); }, { once: true });
}

/** Fecha a folha com animação de saída (desce e esmaece). */
export function closeSheet() {
  const o = qs('#sheetOverlay');
  if (!o) return;
  o.removeAttribute('id');
  qs('#sheetTitle', o).removeAttribute('id');
  closeCurrent();
}

/** Arrastar o topo da folha para baixo fecha-a (gesto esperado no iOS): a folha segue o dedo e sai de onde ele a deixou. */
function enableDragToDismiss(sheet, onDismiss) {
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
    startY = null;
    sheet.style.transition = '';
    if (dy > 110) onDismiss(); else sheet.style.transform = '';
  };
  grab.addEventListener('touchend', end);
  grab.addEventListener('touchcancel', end);
}

/** O texto do botão de manter premido: "Apagar" → "Mantém premido para apagar". */
const holdLabel = (label) => `Mantém premido para ${label.charAt(0).toLowerCase()}${label.slice(1)}`;

/**
 * Pede confirmação numa folha; resolve true/false. `message` é a pergunta (em destaque) e `detail`,
 * opcional, diz o que acontece. Uso: if (await askConfirm('Apagar?', 'Apagar', true, 'Não dá para desfazer.')) …
 * Com `danger` (apagar, perdoar…) há atrito: confirma-se a manter o dedo no botão, e "Manter" é o botão principal.
 */
export function askConfirm(message, confirmLabel = 'Apagar', danger = true, detail = '') {
  return new Promise((resolve) => {
    const overlay = el('<div class="sheet-overlay sheet-overlay--top" id="confirmOverlay"></div>');
    const box = el(`
      <div class="sheet confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirmMsg" ${detail ? 'aria-describedby="confirmDetail"' : ''} tabindex="-1">
        <div class="sheet__grab"><div class="sheet__handle"></div></div>
        <p class="confirm__msg" id="confirmMsg">${message}</p>
        ${detail ? `<p class="confirm__detail" id="confirmDetail">${detail}</p>` : ''}
        <div class="stack-sm">
          ${danger
    ? `${holdButtonHtml(holdLabel(confirmLabel), 'data-ok')}<button type="button" class="btn btn-block btn-accent" data-cancel>Manter</button>`
    : `<button type="button" class="btn btn-block btn-accent" data-ok>${confirmLabel}</button><button type="button" class="btn btn-block btn-ghost" data-cancel>Cancelar</button>`}
        </div>
      </div>
    `);
    let close = null;
    const done = (v) => { close(); resolve(v); };
    close = mount(overlay, box, { onDismiss: () => done(false) });
    qs('[data-ok]', box).addEventListener('click', (e) => { if (!danger || holdOk(e.currentTarget, e)) done(true); });
    qs('[data-cancel]', box).addEventListener('click', () => done(false));
  });
}

/**
 * Confirmação com atrito, para o que não se desfaz e custa muito: o botão só liga depois de escreveres a palavra,
 * e mesmo assim confirma-se a manter o dedo nele.
 * `extra`: { label, run, title, badge, done } é um caminho mais seguro, à vista, como 1.º passo (ex.: fazer a cópia
 * primeiro; `badge` diz há quanto tempo foi a última, `done` o que mostra quando correu bem). `keep`: o botão principal.
 * Resolve true/false.
 */
export function askTypedConfirm(message, word, confirmLabel, detail = '', extra = null, keep = 'Manter') {
  const w = escapeHtml(word);
  const same = (a, b) => a.trim().toLowerCase() === b.toLowerCase();
  return new Promise((resolve) => {
    const overlay = el('<div class="sheet-overlay sheet-overlay--top" id="confirmOverlay"></div>');
    const box = el(`
      <form class="sheet confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirmMsg" aria-describedby="confirmDetail" tabindex="-1">
        <div class="sheet__grab"><div class="sheet__handle"></div></div>
        <p class="confirm__msg" id="confirmMsg">${message}</p>
        <p class="confirm__detail" id="confirmDetail">${detail}</p>
        ${extra ? `<div class="aj-step">
          <div class="aj-step__head"><b>1 · ${extra.title || 'Faz uma cópia primeiro'}</b><span data-extra-badge>${extra.badge || ''}</span></div>
          <button type="button" class="btn btn-block confirm__extra" data-extra>${extra.label}</button>
        </div>` : ''}
        <div class="field confirm__type${extra ? ' aj-step' : ''}">
          <label for="confirmWord">${extra ? `2 · Escreve <b>${w}</b>` : `Para confirmar, escreve <b>${w}</b>`}</label>
          <input class="input" id="confirmWord" type="text" placeholder="Escreve aqui" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done">
        </div>
        <div class="stack-sm">
          ${holdButtonHtml(holdLabel(confirmLabel), 'data-ok disabled')}
          <button type="button" class="btn btn-block btn-accent" data-cancel>${keep}</button>
        </div>
      </form>
    `);
    let close = null;
    const done = (v) => { close(); resolve(v); };
    close = mount(overlay, box, { onDismiss: () => done(false) });
    const input = qs('#confirmWord', box), ok = qs('[data-ok]', box);
    input.addEventListener('input', () => { ok.disabled = !same(input.value, word); });
    box.addEventListener('submit', (e) => e.preventDefault()); // Enter no campo não apaga: só o botão, segurado
    ok.addEventListener('click', (e) => { if (same(input.value, word) && holdOk(ok, e)) done(true); });
    qs('[data-cancel]', box).addEventListener('click', () => done(false));
    if (extra) qs('[data-extra]', box).addEventListener('click', async () => {
      const made = await extra.run();
      if (made && extra.done) qs('[data-extra-badge]', box).innerHTML = extra.done;
    });
  });
}
