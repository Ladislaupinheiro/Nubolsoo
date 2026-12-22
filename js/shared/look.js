/* =========================================================
   shared/look.js — A aparência que cada pessoa escolhe (Ajustes › Aparência e O teu Início):
   cor de destaque (uma pronta ou a tua: tom e intensidade), tamanho da letra, valores curtos ou por extenso, esconder valores ao abrir
   e os blocos do Início (quais e por que ordem).

   Fica no telemóvel (localStorage), como o tema: é uma preferência deste aparelho, não um dado
   financeiro, por isso não entra na cópia de segurança nem precisa de migração. O index.html
   aplica a cor e a letra antes da primeira pintura (sem "flash").
   ========================================================= */

import { FMT } from '../core/format.js';

const LOOK_KEY = 'nubolso-look';

/** As cores de destaque prontas a escolher (os tons escuros de cada uma estão no app.css). Os pilares não mudam com elas. */
export const ACCENTS = [
  { id: 'lima', name: 'Lima', fill: '#c5f24a' },
  { id: 'azul', name: 'Azul', fill: '#7ab8ff' },
  { id: 'menta', name: 'Menta', fill: '#7ee8c4' },
  { id: 'sol', name: 'Sol', fill: '#f2c94c' },
  { id: 'pessego', name: 'Pêssego', fill: '#ffb38a' },
  { id: 'rosa', name: 'Rosa', fill: '#f58bb8' },
  { id: 'lilas', name: 'Lilás', fill: '#cdb6ff' },
  { id: 'gelo', name: 'Gelo', fill: '#dce3f0' }
];

/** "A tua cor": escolhe-se o tom (0–359) e a intensidade (0–100); a luz acerta-se aqui. */
export const CUSTOM = 'tua';

/* Contas de cor (sRGB e contraste WCAG), só para a cor que a pessoa escolhe. */
const hslRgb = (h, s, l) => {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)];
};
const luminance = (rgb) => {
  const c = rgb.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (p, q) => { const x = luminance(p), y = luminance(q); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const hexOf = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
const INK = [11 / 255, 12 / 255, 16 / 255];
const LIGHT_BG = [241 / 255, 242 / 255, 245 / 255];

/**
 * Os três tons de uma cor escolhida: a cor cheia (com texto escuro por cima: contraste ≥ 8:1), o tom escuro para texto
 * e linhas no tema claro (≥ 6:1 sobre o fundo claro) e o secundário dentro do herói (≥ 5,5:1 sobre a cor cheia).
 */
export function customTones(h, t) {
  const hue = ((Number(h) % 360) + 360) % 360;
  const s = 12 + Math.max(0, Math.min(100, Number(t))) * 0.83;
  let L = 50; while (contrast(hslRgb(hue, s, L), INK) < 8 && L < 95) L += 1;
  const fillRgb = hslRgb(hue, s, L);
  const sd = Math.min(85, Math.max(45, s));
  let D = 45; while (contrast(hslRgb(hue, sd, D), LIGHT_BG) < 6 && D > 5) D -= 1;
  let O = 35; while (contrast(hslRgb(hue, sd, O), fillRgb) < 5.5 && O > 4) O -= 1;
  return { h: hue, t: Number(t), fill: hexOf(fillRgb), dark: hexOf(hslRgb(hue, sd, D)), olive: hexOf(hslRgb(hue, sd, O)) };
}

/** A cor cheia da escolha atual (para amostras). */
export function accentFill(look = getLook()) {
  if (look.accent === CUSTOM) return look.custom.fill;
  return (ACCENTS.find((a) => a.id === look.accent) || ACCENTS[0]).fill;
}

/** Os blocos do Início, pela ordem de origem. `locked`: está sempre (o saldo e a linha do mês). */
export const HOME_BLOCKS = [
  { id: 'saldo', name: 'Tens agora', sub: 'Saldo e a linha do mês', locked: true },
  { id: 'tratar', name: 'Para tratar', sub: 'Atrasos e o que vence' },
  { id: 'mes', name: 'Entrou e saiu', sub: 'O mês em dois blocos' },
  { id: 'onde', name: 'Para onde foi', sub: 'As categorias do mês' },
  { id: 'futuro', name: 'No Futuro', sub: 'Reserva, metas, investido' },
  { id: 'pessoas', name: 'Pessoas', sub: 'Kilapes por receber', off: true },
  { id: 'breve', name: 'O que vem aí', sub: 'Os próximos 7 dias', off: true }
];

const DEFAULTS = {
  accent: 'lima',
  custom: null,        // "A tua cor": { h, t, fill, dark, olive }
  text: 'normal',      // 'normal' | 'grande'
  numbers: 'curto',    // 'curto' (1,77 M) | 'extenso' (1.772.300)
  hide: false,         // esconder os valores ao abrir o app
  home: HOME_BLOCKS.map((b) => ({ id: b.id, on: !b.off }))
};

function read() {
  try { return JSON.parse(localStorage.getItem(LOOK_KEY) || '{}') || {}; } catch (e) { return {}; }
}

/** A aparência atual, já com os valores por omissão e os blocos do Início completos (um bloco novo entra no fim). */
export function getLook() {
  const raw = read();
  const look = { ...DEFAULTS, ...raw };
  const customOk = look.custom && typeof look.custom.fill === 'string';
  if (!customOk) look.custom = null;
  if (!ACCENTS.some((a) => a.id === look.accent) && !(look.accent === CUSTOM && customOk)) look.accent = DEFAULTS.accent;
  const known = new Set(HOME_BLOCKS.map((b) => b.id));
  const home = (Array.isArray(raw.home) ? raw.home : []).filter((b) => b && known.has(b.id));
  for (const b of HOME_BLOCKS) if (!home.some((h) => h.id === b.id)) home.push({ id: b.id, on: !b.off });
  // O saldo está sempre, e sempre em primeiro.
  look.home = [{ id: 'saldo', on: true }, ...home.filter((b) => b.id !== 'saldo')];
  return look;
}

/** Os blocos do Início a mostrar, por ordem. */
export const homeOrder = () => getLook().home.filter((b) => b.on).map((b) => b.id);

/** Grava uma parte da aparência e aplica-a logo. */
export function setLook(patch) {
  const next = { ...getLook(), ...patch };
  try { localStorage.setItem(LOOK_KEY, JSON.stringify(next)); } catch (e) {}
  applyLook(next);
  return next;
}

/** Valores escondidos nesta sessão (ao abrir, se a pessoa o pediu); o olho no Início mostra-os. */
let hiddenNow = null;
export const valuesHidden = () => !!hiddenNow;
export function setValuesHidden(on) {
  hiddenNow = !!on;
  document.documentElement.toggleAttribute('data-hide-values', hiddenNow);
}

/** Põe a aparência no documento: cor (data-accent), letra (data-text) e o formato dos valores. */
export function applyLook(look = getLook()) {
  const root = document.documentElement;
  if (look.accent === 'lima') root.removeAttribute('data-accent'); else root.setAttribute('data-accent', look.accent);
  // A tua cor vai direta para o documento (as prontas vêm do app.css).
  const custom = look.accent === CUSTOM && look.custom;
  [['--accent-fill', 'fill'], ['--accent-dark', 'dark'], ['--accent-olive', 'olive']].forEach(([v, k]) => {
    if (custom) root.style.setProperty(v, look.custom[k]); else root.style.removeProperty(v);
  });
  if (look.text === 'grande') root.setAttribute('data-text', 'grande'); else root.removeAttribute('data-text');
  FMT.full = look.numbers === 'extenso';
  if (hiddenNow === null) setValuesHidden(look.hide);
}
