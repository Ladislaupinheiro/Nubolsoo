/* =========================================================
   ui/widgets.js — Pequenos componentes de UI reutilizáveis (bolinha de categoria, avatar, redimensionamento de imagem para avatar).
   ========================================================= */

import { CAT_ICONS, catIconSvg, guessCatIcon } from '../core/cat-icons.js';
import { STATE } from '../core/state.js';
import { iconChevronLeft, iconChevronRight, iconUser } from '../core/icons.js';

/* ----------------------- Ícone de categoria (azulejo tingido) ----------------------- */
/** `size`: '' (40 px) ou 'sm' (30 px). O ícone vem da categoria (escolhido) ou é deduzido do nome.
 *  `label` (opcional): nome mais específico (ex.: "Internet" numa conta fixa de Moradia) — se dele se deduzir um ícone, ganha. */
export function catDotHtml(category, type, size, label) {
  const rec = STATE.categories.find((c) => c.type === type && c.name === category);
  const color = rec ? rec.color : '#8f8b80';
  const fromLabel = label ? guessCatIcon(label) : 'tag';
  const key = fromLabel !== 'tag' ? fromLabel : (rec && rec.icon) || guessCatIcon(category);
  return `<div class="cat-dot${size === 'sm' ? ' cat-dot--sm' : ''}" style="background:${color}24;color:${color}">${catIconSvg(key)}</div>`;
}

/* ----------------------- Ilustração dos estados vazios ----------------------- */
const ART_PATHS = {
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8.5 15l2 2 4-4"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  handshake: '<path d="M8 12l3.2-3.2a2 2 0 0 1 2.8 0L19 13.8"/><path d="M3 8l4-3 5 3M21 8l-4-3-2 1.2"/><path d="M5 11l5.5 5.5a1.5 1.5 0 0 0 2.1 0l.4-.4M9 14l2 2M11 12l3 3"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2a4.5 4.5 0 0 1 5 4.8"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>'
};
/** Pequena ilustração (azulejo com ícone, brilho dourado) para estados vazios. */
export function emptyArtHtml(key) {
  const paths = ART_PATHS[key] || CAT_ICONS[key] || CAT_ICONS.tag;
  return `<svg class="empty__art" viewBox="0 0 120 120" fill="none" aria-hidden="true">
    <circle cx="60" cy="60" r="54" fill="var(--accent)" opacity="0.07"/>
    <rect x="28" y="31" width="64" height="58" rx="17" fill="var(--surface-2)" transform="rotate(-9 60 60)"/>
    <rect x="28" y="31" width="64" height="58" rx="17" fill="var(--surface-3)" stroke="var(--accent-line)"/>
    <svg x="42" y="42" width="36" height="36" viewBox="0 0 24 24" stroke="var(--accent)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>
    <circle cx="97" cy="27" r="3" fill="var(--accent)" opacity="0.5"/>
    <circle cx="21" cy="93" r="2" fill="var(--accent)" opacity="0.35"/>
    <path d="M100 82l1.8 3.7 3.7 1.8-3.7 1.8-1.8 3.7-1.8-3.7-3.7-1.8 3.7-1.8z" fill="var(--accent)" opacity="0.45"/>
  </svg>`;
}

/* ----------------------- Campo de valor grande ----------------------- */
/** Ajusta a largura do campo de valor ao que está escrito, para o "Kz" ficar colado ao número. */
export function fitAmountInput(input) {
  const fit = () => { input.style.width = (Math.max(1, String(input.value).length) + 0.6) + 'ch'; };
  fit();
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
    node.textContent = format(from + (to - from) * eased);
    if (p < 1) requestAnimationFrame(step);
  };
  node.textContent = format(from);
  requestAnimationFrame(step);
}

/* ----------------------- Avatar (foto, iniciais ou ícone genérico) ----------------------- */
const personInitial = (name) => (name || '?').trim().charAt(0).toUpperCase();
export function avatarHtml(photo, name, extraClass) {
  const cls = `avatar ${extraClass || ''}`.trim();
  if (photo) return `<div class="${cls} avatar--photo"><img src="${photo}" alt=""></div>`;
  if (name && name.trim()) return `<div class="${cls}">${personInitial(name)}</div>`;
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

/* ----------------------- Navegação de mês (‹ Dezembro 2026 ›) ----------------------- */
export function monthNavHtml(prevAction, nextAction, label) {
  return `
    <div class="monthnav">
      <button class="icon-btn" data-action="${prevAction}" aria-label="Mês anterior">${iconChevronLeft}</button>
      <strong>${label}</strong>
      <button class="icon-btn" data-action="${nextAction}" aria-label="Mês seguinte">${iconChevronRight}</button>
    </div>`;
}
