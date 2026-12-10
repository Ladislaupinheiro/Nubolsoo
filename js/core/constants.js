/* =========================================================
   core/constants.js — Constantes estáticas de configuração (categorias por omissão, paleta de cores, navegação, textos fixos). Sem lógica.
   ========================================================= */

import { catIconSvg } from './cat-icons.js';
import { iconHandshake, iconHome, iconPie, iconSwap } from './icons.js';

/* ----------------------- Constantes ----------------------- */
/* Poucas categorias, com significado claro: menos escolhas ao lançar e orçamentos que dá para manter.
   (Quem já tem categorias antigas pode fundi-las em Perfil → Categorias → editar → "Fundir com…".) */
export const DEFAULT_EXPENSE_CATS = [
  { name: 'Alimentação', color: '#c9a227' },
  { name: 'Transporte', color: '#4fa37b' },
  { name: 'Moradia', color: '#7a8fa6' },
  { name: 'Saúde', color: '#c0563e' },
  { name: 'Educação', color: '#8b6dae' },
  { name: 'Lazer', color: '#d4915d' },
  { name: 'Roupas & Calçados', color: '#c46f9e' },
  { name: 'Família & Apoio', color: '#9c7b4f' },
  { name: 'Outros', color: '#8fa396' }
];

export const DEFAULT_INCOME_CATS = [
  { name: 'Salário', color: '#4fa37b' },
  { name: 'Freelance', color: '#6fb88a' },
  { name: 'Investimentos', color: '#c9a227' },
  { name: 'Outros', color: '#8fa396' }
];

export const CATEGORY_PALETTE = ['#c9a227', '#4fa37b', '#c0563e', '#7a8fa6', '#8b6dae', '#d4915d', '#5ea8a0', '#8fa396', '#6fb88a', '#a8763e', '#5a7fc4', '#c46f9e', '#9c7b4f', '#5b8fae', '#a55b6b', '#7fa65a'];

export const MONTH_NAMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/* ----------------------- Tema (claro / escuro / automático) ----------------------- */
export const THEME_STORAGE_KEY = 'nubolso-theme';

export const THEME_LABELS = { light: 'Claro', dark: 'Escuro', system: 'Automático' };

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Início', icon: iconHome },
  { id: 'transacoes', label: 'Movimentos', icon: iconSwap },
  { id: 'kilapes', label: 'Kilapes', icon: iconHandshake },
  { id: 'orcamento', label: 'Orçamento', icon: iconPie },
  { id: 'poupanca', label: 'Poupança', icon: catIconSvg('piggy') }
];

/* Ecrãs do menu ☰ do Início (os que não cabem na barra inferior): têm ‹ voltar ao Início. */
export const MENU_TABS = ['bi', 'contas'];

/* Título de cada ecrã. A ação principal de cada um vive no botão flutuante (views/fab.js). */
export const PAGE_META = {
  dashboard: { title: 'Início' },
  transacoes: { title: 'Movimentos' },
  orcamento: { title: 'Orçamento' },
  bi: { title: 'Análises' },
  contas: { title: 'Contas fixas' },
  kilapes: { title: 'Kilapes' },
  poupanca: { title: 'Poupança' }
};

/* Sidebar de desktop: mostra mais itens de primeiro nível de uma vez, já que há espaço. */
