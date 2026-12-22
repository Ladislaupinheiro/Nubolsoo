/* =========================================================
   shared/screens.js — Os ecrãs do app: a barra inferior, os títulos e as páginas dos Ajustes.
   ========================================================= */

import { catIconSvg } from './cat-icons.js';
import { escapeHtml } from './dom.js';
import { iconHome, iconSwap, iconUsers } from './icons.js';

/*
 * A barra inferior: quatro separadores (redesenho de 20 dez 2026). Movimentos, o que mais se usa, tem três
 * níveis escolhidos no topo do ecrã (`subs` dá o nome de cada nível, pela ordem de `tabs`). O antigo Plano
 * saiu: o orçamento é o limite de cada categoria e as recorrentes são o 3.º nível de Movimentos.
 */
export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Início', icon: iconHome, tabs: ['dashboard'] },
  { id: 'movimentos', label: 'Movimentos', icon: iconSwap, tabs: ['transacoes', 'analises', 'recorrentes'], subs: ['Lista', 'Análises', 'Recorrentes'] },
  { id: 'futuro', label: 'Futuro', icon: catIconSvg('sprout'), tabs: ['futuro'] },
  { id: 'pessoas', label: 'Pessoas', icon: iconUsers, tabs: ['pessoas'] }
];

/* Ecrãs fora da barra (os Ajustes, pelo avatar do Início): têm ‹ voltar ao Início. */
export const MENU_TABS = ['ajustes'];

/* As páginas dentro dos Ajustes (#/ajustes/<página>), com ‹ voltar aos Ajustes. */
export const SET_PAGES = { aparencia: 'Aparência', inicio: 'O teu Início', dados: 'Os teus dados' };

/** Um botão do cabeçalho de um ecrã. */
export const topButton = (attrs, label, iconSvg) => `<button type="button" class="topbar__btn" ${attrs} aria-label="${escapeHtml(label)}">${iconSvg}</button>`;
