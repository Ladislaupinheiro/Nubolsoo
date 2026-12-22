/* =========================================================
   shared/widgets.js — Pequenos componentes de UI reutilizáveis (bolinha de categoria, avatar, redimensionamento de imagem para avatar).
   ========================================================= */

import { guessCatIcon, subIconKey } from '../core/cat-rules.js';
import { tintStyle } from '../core/colors.js';
import { amountInWords } from '../core/format.js';
import { STATE } from '../core/state.js';
import { CAT_ICONS, catIconSvg } from './cat-icons.js';
import { escapeHtml } from './dom.js';
import { iconUser } from './icons.js';

/* ----------------------- Ícone de categoria (azulejo tingido) ----------------------- */
/** `size`: '' (40 px) ou 'sm' (30 px). O ícone vem da categoria (escolhido) ou é deduzido do nome.
 *  `label` (opcional): nome mais específico (ex.: "Internet" numa conta fixa de Moradia) — se dele se deduzir um ícone, ganha. */
/** O ícone de uma categoria: o escolhido, ou o que o nome sugere. */
function catIconKey(category, type) {
  const rec = STATE.categories.find((c) => c.type === type && c.name === category);
  return (rec && rec.icon) || guessCatIcon(category);
}

/** O ícone (na cor da categoria); `label` (a subcategoria, ou a descrição de uma recorrente) afina-o: Praça → cesto. */
export function catDotHtml(category, type, size, label) {
  const rec = STATE.categories.find((c) => c.type === type && c.name === category);
  const color = rec ? rec.color : 'c0';
  const own = catIconKey(category, type);
  const key = label ? subIconKey(label, own) : own;
  return `<div class="cat-dot${size === 'sm' ? ' cat-dot--sm' : ''}" style="${tintStyle(color)}">${catIconSvg(key)}</div>`;
}

/** O ícone de uma subcategoria, para pôr num chip (traço simples, sem fundo). */
export const subIconHtml = (category, type, sub) => catIconSvg(subIconKey(sub, catIconKey(category, type)));

/* ----------------------- Ilustração dos estados vazios ----------------------- */
const ART_PATHS = {
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8.5 15l2 2 4-4"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  handshake: '<path d="M8 12l3.2-3.2a2 2 0 0 1 2.8 0L19 13.8"/><path d="M3 8l4-3 5 3M21 8l-4-3-2 1.2"/><path d="M5 11l5.5 5.5a1.5 1.5 0 0 0 2.1 0l.4-.4M9 14l2 2M11 12l3 3"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2a4.5 4.5 0 0 1 5 4.8"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>'
};
/** Pequena ilustração (azulejo com ícone) para estados vazios. */
export function emptyArtHtml(key) {
  const paths = ART_PATHS[key] || CAT_ICONS[key] || CAT_ICONS.tag;
  return `<svg class="empty__art" viewBox="0 0 120 120" fill="none" aria-hidden="true">
    <circle cx="60" cy="60" r="54" fill="var(--accent)" opacity="0.07"/>
    <rect x="28" y="31" width="64" height="58" rx="17" fill="var(--surface-2)" transform="rotate(-9 60 60)"/>
    <rect x="28" y="31" width="64" height="58" rx="17" fill="var(--surface-3)" stroke="var(--accent-line)"/>
    <svg x="42" y="42" width="36" height="36" viewBox="0 0 24 24" stroke="var(--accent-line)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>
    <circle cx="97" cy="27" r="3" fill="var(--accent)" opacity="0.5"/>
    <circle cx="21" cy="93" r="2" fill="var(--accent)" opacity="0.35"/>
    <path d="M100 82l1.8 3.7 3.7 1.8-3.7 1.8-1.8 3.7-1.8-3.7-3.7-1.8 3.7-1.8z" fill="var(--accent)" opacity="0.45"/>
  </svg>`;
}

/* ----------------------- Campo de valor grande ----------------------- */
/** Ajusta a largura do campo de valor ao que está escrito, para o "Kz" ficar colado ao número. */
export function fitAmountInput(input) {
  enhanceAmountInput(input);
  // Mede o texto com a letra real do campo (a Manrope tem algarismos de larguras diferentes).
  const ctx = document.createElement('canvas').getContext('2d');
  const fit = () => {
    const t = String(input._display ? input._display() : input.value) || input.placeholder || '0';
    const cs = getComputedStyle(input);
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = cs.letterSpacing;
    input.style.width = `${Math.ceil(ctx.measureText(t).width) + 6}px`;
  };
  fit();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  input.addEventListener('input', fit);
}

/* ----------------------- Contagem animada de valores ----------------------- */
/** Anima o texto de `node` de `from` até `to` (≈ 0,7 s, a abrandar no fim). */
export function countUp(node, from, to, format) {
  if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const start = performance.now(), dur = 700;
  const step = (now) => {
    const p = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - p, 4);
    node.textContent = format(p < 1 ? from + (to - from) * eased : to);
    if (p < 1) requestAnimationFrame(step);
  };
  node.textContent = format(from);
  requestAnimationFrame(step);
}

/* ----------------------- Avatar (foto, iniciais ou ícone genérico) ----------------------- */
const personInitial = (name) => (name || '?').trim().charAt(0).toUpperCase();
export function avatarHtml(photo, name, extraClass) {
  const cls = `avatar ${extraClass || ''}`.trim();
  if (photo) return `<div class="${cls} avatar--photo"><img src="${escapeHtml(photo)}" alt=""></div>`;
  if (name && name.trim()) return `<div class="${cls}">${escapeHtml(personInitial(name))}</div>`;
  return `<div class="${cls}">${iconUser}</div>`;
}

/** Lê um ficheiro de imagem, redimensiona e comprime para um data-URL leve (evita encher o IndexedDB). */
export function fileToResizedDataUrl(file, maxSize, quality) {
  maxSize = maxSize || 320;
  quality = quality || 0.85;
  return new Promise((resolve, reject) => {
    if (!file || !file.type || !file.type.startsWith('image/')) { reject(new Error('invalid-file')); return; }
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error('read-error'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('image-error'));
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxSize) { height = Math.round(height * (maxSize / width)); width = maxSize; }
        else if (height >= width && height > maxSize) { width = Math.round(width * (maxSize / height)); height = maxSize; }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ----------------------- Valores com milhares ----------------------- */
/* Os campos numéricos passam a mostrar "1.234.567,50" enquanto se escreve. Por fora continuam a
   devolver "1234567.5" em `.value`, por isso o resto do código não muda. */
let nativeValue = null;

/**
 * Um valor colado de outro lado ("Kz 1.234,56", "1,234.56", "1234.56") → "1234.56". O último separador é o decimal
 * se tiver 1 ou 2 algarismos à direita; senão todos são milhares.
 */
function pastedAmount(text) {
  const s = String(text).replace(/[^\d.,−-]/g, '');
  const neg = /^[−-]/.test(s) ? '-' : '';
  const digits = s.replace(/[−-]/g, '');
  const at = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','));
  const dec = at >= 0 && /^\d{1,2}$/.test(digits.slice(at + 1)) ? digits.slice(at + 1) : '';
  const int = (dec ? digits.slice(0, at) : digits).replace(/[.,]/g, '');
  return int || dec ? `${neg}${int || '0'}${dec ? `.${dec}` : ''}` : '';
}

function groupDisplay(raw, allowNeg) {
  let s = String(raw).replace(/\s/g, '').replace(',', '.');
  const neg = allowNeg && s.startsWith('-');
  s = s.replace(/[^\d.]/g, '');
  const dot = s.indexOf('.');
  let int = dot < 0 ? s : s.slice(0, dot);
  const dec = dot < 0 ? null : s.slice(dot + 1).replace(/\./g, '').slice(0, 2);
  int = int.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (neg ? '-' : '') + int + (dec === null ? '' : ',' + dec);
}

/** Linha com o valor por extenso: por baixo do valor grande (.amount-field) ou do campo de um .field. */
function attachWords(input) {
  const big = input.closest('.amount-field');
  const anchor = big || (input.parentElement && input.parentElement.classList.contains('field') ? input : null);
  if (!anchor) return null;
  const box = document.createElement('div');
  box.className = 'amount-words';
  box.setAttribute('aria-live', 'polite');
  anchor.after(box);
  return box;
}

function enhanceAmountInput(input) {
  if (input._amountEnhanced || input.type !== 'number') return;
  input._amountEnhanced = true;
  if (!nativeValue) nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const allowNeg = !input.hasAttribute('min');
  const initial = input.value;
  input.type = 'text';
  input.setAttribute('inputmode', 'decimal');
  input.removeAttribute('step'); input.removeAttribute('min');
  const toRaw = (disp) => {
    const neg = allowNeg && disp.trim().startsWith('-');
    const s = disp.replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, '');
    return s === '' ? (neg ? '-' : '') : (neg ? '-' : '') + s;
  };
  const words = attachWords(input);
  const sayWords = () => { if (words) words.textContent = amountInWords(parseFloat(toRaw(nativeValue.get.call(input)))); };
  Object.defineProperty(input, 'value', {
    configurable: true,
    get() { return toRaw(nativeValue.get.call(input)); },
    set(v) { nativeValue.set.call(input, groupDisplay(v, allowNeg)); sayWords(); }
  });
  input._display = () => nativeValue.get.call(input);
  input.value = initial;
  if (allowNeg) addSignButton(input);
  input.addEventListener('paste', (e) => {
    const clean = pastedAmount(e.clipboardData ? e.clipboardData.getData('text') : '');
    e.preventDefault();
    if (!clean) return;
    input.value = clean;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  input.addEventListener('input', (e) => {
    let before = nativeValue.get.call(input);
    let caret = input.selectionStart == null ? before.length : input.selectionStart;
    // Um "." escrito vale como vírgula decimal (se ainda não houver uma); os outros pontos são milhares.
    if (e.data === '.' && before[caret - 1] === '.') {
      const rest = before.slice(0, caret - 1) + before.slice(caret);
      before = rest.includes(',') ? rest : before.slice(0, caret - 1) + ',' + before.slice(caret);
      if (rest.includes(',')) caret -= 1;
    }
    const sig = (t) => t.replace(/[^\d,-]/g, '').length;
    const wanted = sig(before.slice(0, caret));
    const next = groupDisplay(toRaw(before), allowNeg);
    if (next === nativeValue.get.call(input)) { sayWords(); return; }
    nativeValue.set.call(input, next);
    sayWords();
    let pos = 0, seen = 0;
    while (pos < next.length && seen < wanted) { if (/[\d,-]/.test(next[pos])) seen++; pos++; }
    try { input.setSelectionRange(pos, pos); } catch (_) { /* campo sem foco */ }
  });
}

/** Onde o valor pode ser negativo, um botão "±": o teclado numérico do telemóvel não tem o sinal de menos. */
function addSignButton(input) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sign-btn';
  b.textContent = '±';
  b.setAttribute('aria-label', 'Trocar o sinal (positivo ou negativo)');
  b.addEventListener('click', () => {
    const v = input.value;
    input.value = v.startsWith('-') ? v.slice(1) : `-${v}`;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  });
  if (input.closest('.amount-field')) { input.after(b); return; }
  const wrap = document.createElement('div');
  wrap.className = 'sign-wrap';
  input.replaceWith(wrap);
  wrap.append(input, b);
}

/** Aplica a formatação a todos os campos numéricos que apareçam (folhas, ecrãs, onboarding). */
export function autoFormatAmounts() {
  const scan = (root) => {
    if (root.nodeType !== 1) return;
    if (root.matches && root.matches('input[type="number"]')) enhanceAmountInput(root);
    root.querySelectorAll && root.querySelectorAll('input[type="number"]').forEach(enhanceAmountInput);
  };
  scan(document.body);
  new MutationObserver((muts) => muts.forEach((m) => m.addedNodes.forEach(scan)))
    .observe(document.body, { childList: true, subtree: true });
}

/* ----------------------- Marca da app ----------------------- */
/** O "n." do ícone, em lima: boas-vindas (grande) e bloqueio (`brand-mark--sm`). */
export function brandMarkHtml(extraClass = '') {
  return `<span class="brand-mark ${extraClass}" aria-hidden="true">n<i></i></span>`;
}
