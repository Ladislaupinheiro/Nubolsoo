/* =========================================================
   core/colors.js — Cores de categorias, contas, metas e aplicações.
   Guarda-se o número da cor ("c1"…"c8"; "c0" = neutro), não o tom: o CSS define cada uma
   para o escuro e para o claro (app.css, --c0…--c8), e a troca de tema é automática.
   ========================================================= */

/** As 8 cores que se podem escolher, na ordem fixa (validada para daltonismo). */
export const COLOR_KEYS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'];
/** O nome de cada cor, para quem não a vê (leitor de ecrã). */
export const COLOR_NAMES = { c1: 'Azul', c2: 'Laranja', c3: 'Verde-água', c4: 'Amarelo', c5: 'Rosa', c6: 'Verde', c7: 'Violeta', c8: 'Vermelho' };

/** Valor CSS de uma cor guardada: "c3" → "var(--c3)"; vazio → neutro. */
export function colorVar(c) {
  return /^c\d$/.test(c || '') ? `var(--${c})` : 'var(--c0)';
}

/** Atributo style para azulejos/anéis que se tingem com a cor (--tc no CSS). */
export function tintStyle(c) {
  return `--tc:${colorVar(c)}`;
}

/** Cor seguinte para um item novo, a rodar pelas 8 (evita repetir a do item anterior). */
export function nextColor(n) {
  return COLOR_KEYS[((n * 3) % COLOR_KEYS.length + COLOR_KEYS.length) % COLOR_KEYS.length];
}
