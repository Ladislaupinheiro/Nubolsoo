/* =========================================================
   core/look.js — A aparência que cada pessoa escolhe (Ajustes › Aparência e O teu Início):
   cor de destaque, tamanho da letra, valores curtos ou por extenso, esconder valores ao abrir
   e os blocos do Início (quais e por que ordem).

   Fica no telemóvel (localStorage), como o tema: é uma preferência deste aparelho, não um dado
   financeiro, por isso não entra na cópia de segurança nem precisa de migração. O index.html
   aplica a cor e a letra antes da primeira pintura (sem "flash").
   ========================================================= */

import { FMT } from './format.js';

export const LOOK_KEY = 'nubolso-look';

/** As cores de destaque que se podem escolher. Os pilares (entradas, saídas, Futuro) não mudam com elas. */
export const ACCENTS = [
  { id: 'lima', name: 'Lima', fill: '#c5f24a' },
  { id: 'rosa', name: 'Rosa', fill: '#f58bb8' },
  { id: 'sol', name: 'Sol', fill: '#f2c94c' },
  { id: 'gelo', name: 'Gelo', fill: '#dce3f0' }
];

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
  if (!ACCENTS.some((a) => a.id === look.accent)) look.accent = DEFAULTS.accent;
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
  if (look.text === 'grande') root.setAttribute('data-text', 'grande'); else root.removeAttribute('data-text');
  FMT.full = look.numbers === 'extenso';
  if (hiddenNow === null) setValuesHidden(look.hide);
}
