/* =========================================================
   ui/a11y.js — Teclado e leitores de ecrã, num só sítio:
   • trapFocus(): o foco fica preso na camada aberta (folha, confirmação, bloqueio) e volta ao fechar;
   • keepFocus(): redesenhar o ecrã não perde o foco; mudar de ecrã leva-o ao título novo;
   • announce(): diz em voz alta o que só aparece por instantes (toasts, nova versão);
   • autoLabels(): liga cada rótulo ao seu campo e diz qual é a escolha ativa num grupo.
   ========================================================= */

import { qs, qsa } from '../core/dom.js';

/* ----------------------- Com que se está a navegar ----------------------- */
/* O contorno de foco é para quem usa o teclado: depois de um toque, o foco muda sem o desenhar (ver app.css). */
let lastTrigger = null;
export function setupInput() {
  const root = document.documentElement;
  document.addEventListener('keydown', (e) => { if (e.key === 'Tab' || e.key === 'Escape' || e.key.startsWith('Arrow')) root.dataset.keys = ''; }, true);
  document.addEventListener('pointerdown', () => { delete root.dataset.keys; }, true);
  // No iOS um botão tocado não recebe o foco: guarda-se aqui, para lhe devolver o foco ao fechar a folha.
  document.addEventListener('click', (e) => { lastTrigger = e.target.closest('button, a[href], summary, [role="button"]'); }, true);
  // Separadores (Lista | Análises, Saída | Entrada…): as setas passam de um para o outro.
  document.addEventListener('keydown', (e) => {
    const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    const group = dir && e.target.closest('.segmented, [role="tablist"]');
    if (!group || !e.target.matches('button')) return;
    const all = qsa('button', group);
    const next = all[(all.indexOf(e.target) + dir + all.length) % all.length];
    e.preventDefault();
    next.focus();
    next.click();
  });
}

/* ----------------------- Encontrar outra vez o mesmo elemento ----------------------- */
/** Seletor que reencontra `node` depois de o ecrã ser redesenhado (pelo id ou pelos data-*); '' se não der. */
function keyOf(node) {
  if (!node || node === document.body) return '';
  if (node.id) return `#${CSS.escape(node.id)}`;
  const data = [...node.attributes].filter((a) => a.name.startsWith('data-'));
  return data.length ? node.tagName.toLowerCase() + data.map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('') : '';
}

const focus = (node) => node && node.focus({ preventScroll: true });
const focusTitle = () => focus(qs('#topbar h1'));

/* ----------------------- Camadas: folha, confirmação, bloqueio, boas-vindas ----------------------- */
const layers = [];
const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled):not([type="hidden"]), select, textarea, summary, [tabindex="0"]';

/** Só a camada de cima responde: o resto da página fica inerte (nem foco, nem toque, nem leitor de ecrã). */
function syncInert() {
  const top = layers[layers.length - 1];
  [...document.body.children].forEach((n) => {
    if (n.matches('script, .toast, [aria-live]')) return;
    n.inert = !!top && n !== top.root || n.matches('.is-closing, .is-leaving');
  });
}

/**
 * Prende o foco em `root` (filho direto do body) e põe-no em `target` (por omissão, o próprio `root`).
 * `onEscape`: o que a tecla Esc faz. Devolve a função que o solta; o foco volta a quem abriu.
 */
export function trapFocus(root, { target = root, onEscape = null, opener = null } = {}) {
  const active = document.activeElement;
  const from = opener || (active && active !== document.body ? active : lastTrigger);
  const layer = { root, onEscape, opener: from, key: keyOf(from) };
  layers.push(layer);
  syncInert();
  focus(target);
  return () => {
    const i = layers.indexOf(layer);
    if (i < 0) return;
    const wasTop = i === layers.length - 1;
    layers.splice(i, 1);
    syncInert();
    if (wasTop) focus(from && from.isConnected && !from.closest('.is-closing') ? from : layer.key && qs(layer.key) || qs('#topbar h1'));
  };
}
/** Quem abriu a camada de `root`: uma folha que dá lugar a outra passa-o à seguinte. */
export const openerOf = (root) => (layers.find((l) => l.root === root) || {}).opener;
export const hasLayer = () => layers.length > 0;

document.addEventListener('keydown', (e) => {
  const top = layers[layers.length - 1];
  if (!top || e.defaultPrevented) return;
  if (e.key === 'Escape' && top.onEscape) { e.preventDefault(); top.onEscape(); return; }
  if (e.key !== 'Tab') return;
  const list = qsa(FOCUSABLE, top.root).filter((n) => n.getClientRects().length);
  if (!list.length) { e.preventDefault(); return; }
  const first = list[0], last = list[list.length - 1], now = document.activeElement;
  if (e.shiftKey && (now === first || !list.includes(now))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && now === last) { e.preventDefault(); first.focus(); }
});

/* ----------------------- Redesenhar sem perder o foco ----------------------- */
/** Corre `draw` e devolve o foco ao mesmo elemento. Se `draw` disser que o ecrã mudou (true), vai para o título. */
export function keepFocus(draw) {
  const now = document.activeElement;
  const inside = now && now !== document.body && now.closest('#app, #bottomnav, #fab');
  const key = inside ? keyOf(now) : '';
  const changed = draw();
  if (hasLayer()) return;
  if (changed) focusTitle();
  else if (inside && !now.isConnected) focus(key && qs(key) || qs('#topbar h1'));
}

/* ----------------------- Dizer em voz alta ----------------------- */
/** Anuncia `text` no leitor de ecrã. `urgent` interrompe o que estiver a ser lido (ex.: falta o valor). */
export function announce(text, urgent = false) {
  const box = qs(urgent ? '#sayNow' : '#say');
  if (!box) return;
  box.textContent = '';
  setTimeout(() => { box.textContent = text; }, 80);
}

/* ----------------------- Rótulos e escolhas ----------------------- */
let uid = 0;
const idOf = (n) => n.id || (n.id = `a${++uid}`);

/** `<div class="field"><label>…`: o rótulo fica ligado ao campo; se houver botões (chips, cores), dá nome ao grupo. */
function linkField(field) {
  const label = [...field.children].find((n) => n.matches('label'));
  if (!label || label.control) return;
  const input = qs('input:not([type="hidden"]):not([type="file"]), select, textarea', field);
  if (input && !input.closest('label')) label.htmlFor = idOf(input);
  if (qs('button', field)) { field.setAttribute('role', 'group'); field.setAttribute('aria-labelledby', idOf(label)); }
}

const CHOICE = '.chip:not(.chip--more), .segmented > button, .color-swatch, .icon-grid__btn, .onb__choice, .mv-hab';
/** Num grupo de escolhas (há, ou já houve, uma ativa) cada botão diz se está escolhido. Chips que são ações ficam de fora. */
function syncChoices(parent) {
  const all = [...parent.children].filter((n) => n.matches(CHOICE));
  const on = (n) => n.classList.contains('active') || n.classList.contains('is-on');
  if (!all.some((n) => on(n) || n.matches('[aria-pressed], [data-quickdate]'))) return;
  all.forEach((n) => n.setAttribute(n.getAttribute('role') === 'tab' ? 'aria-selected' : 'aria-pressed', on(n)));
}

/** Vale para tudo o que apareça: ecrãs, folhas e boas-vindas. */
export function autoLabels() {
  const scan = (root) => {
    if (root.nodeType !== 1) return;
    const all = (sel) => (root.matches(sel) ? [root] : []).concat(qsa(sel, root));
    all('.field').forEach(linkField);
    new Set(all(CHOICE).map((n) => n.parentElement).filter(Boolean)).forEach(syncChoices);
  };
  scan(document.body);
  new MutationObserver((muts) => {
    const groups = new Set();
    muts.forEach((m) => {
      if (m.type === 'childList') m.addedNodes.forEach(scan);
      else if (m.target.parentElement && m.target.matches(CHOICE)) groups.add(m.target.parentElement);
    });
    groups.forEach(syncChoices);
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
}
