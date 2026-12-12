/* =========================================================
   core/colors.js — Cores de categorias, contas, metas e aplicações.
   Guarda-se o número da cor ("c1"…"c8"; "c0" = neutro), não o tom: o CSS define cada uma
   para o escuro e para o claro (app.css, --c0…--c8), e a troca de tema é automática.
   Valores antigos em hexadecimal continuam a funcionar tal como estão.
   ========================================================= */

/** As 8 cores que se podem escolher, na ordem fixa (validada para daltonismo). */
export const COLOR_KEYS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'];

/** Valor CSS de uma cor guardada: "c3" → "var(--c3)"; hex → o próprio hex; vazio → neutro. */
export function colorVar(c) {
  if (!c) return 'var(--c0)';
  return /^c\d$/.test(c) ? `var(--${c})` : c;
}

/** Atributo style para azulejos/anéis que se tingem com a cor (--tc no CSS). */
export function tintStyle(c) {
  return `--tc:${colorVar(c)}`;
}

/** Cor seguinte para um item novo, a rodar pelas 8 (evita repetir a do item anterior). */
export function nextColor(n) {
  return COLOR_KEYS[((n * 3) % COLOR_KEYS.length + COLOR_KEYS.length) % COLOR_KEYS.length];
}
