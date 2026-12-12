/* =========================================================
   core/constants.js — Constantes estáticas de configuração (categorias por omissão, paleta de cores, navegação, textos fixos). Sem lógica.
   ========================================================= */

import { catIconSvg } from './cat-icons.js';
import { COLOR_KEYS } from './colors.js';
import { iconHandshake, iconHome, iconPie, iconSwap } from './icons.js';

/* ----------------------- Constantes ----------------------- */
/* Poucas categorias, com significado claro: menos escolhas ao lançar e orçamentos que dá para manter. */
export const DEFAULT_EXPENSE_CATS = [
  { name: 'Alimentação', color: 'c4' },
  { name: 'Transporte', color: 'c3' },
  { name: 'Moradia', color: 'c1' },
  { name: 'Saúde', color: 'c8' },
  { name: 'Educação', color: 'c7' },
  { name: 'Lazer', color: 'c2' },
  { name: 'Roupas & Calçados', color: 'c5' },
  { name: 'Família & Apoio', color: 'c6' },
  { name: 'Outros', color: 'c0' }
];

export const DEFAULT_INCOME_CATS = [
  { name: 'Salário', color: 'c6' },
  { name: 'Freelance', color: 'c3' },
  { name: 'Investimentos', color: 'c1' },
  { name: 'Outros', color: 'c0' }
];

export const CATEGORY_PALETTE = COLOR_KEYS;

/** Categoria dos acertos de saldo: não aparece nos seletores, mas conta como qualquer outra (análises, orçamento, saldos). */
export const ADJUST_CAT = 'Acerto de saldo';
/** Um acerto é um movimento normal: sobe o saldo → receita; desce → despesa. */
export const adjustTx = (id, accountId, diff, date) => ({ id, type: diff > 0 ? 'income' : 'expense', amount: Math.abs(diff), category: ADJUST_CAT, description: '', date, accountId, kind: 'adjust' });

export const MONTH_NAMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/* ----------------------- Tema (claro / escuro / automático) ----------------------- */
export const THEME_STORAGE_KEY = 'nubolso-theme';

export const THEME_LABELS = { light: 'Claro', dark: 'Escuro', system: 'Automático' };

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Início', icon: iconHome },
  { id: 'transacoes', label: 'Movimentos', icon: iconSwap },
  { id: 'kilapes', label: 'Kilapes', icon: iconHandshake },
  { id: 'orcamento', label: 'Orçamento', icon: iconPie },
  { id: 'futuro', label: 'Futuro', icon: catIconSvg('sprout') }
];

/* Ecrãs do menu ☰ do Início (os que não cabem na barra inferior): têm ‹ voltar ao Início. */
export const MENU_TABS = ['bi', 'contas'];

/* Título de cada ecrã. A ação principal de cada um vive no botão flutuante (views/fab.js). */
export const PAGE_META = {
  dashboard: { title: 'Início' },
  transacoes: { title: 'Movimentos' },
  orcamento: { title: 'Orçamento' },
  bi: { title: 'Análises' },
  contas: { title: 'Recorrentes' },
  kilapes: { title: 'Kilapes' },
  futuro: { title: 'Futuro' }
};

/* Sidebar de desktop: mostra mais itens de primeiro nível de uma vez, já que há espaço. */
