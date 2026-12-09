/* =========================================================
   core/constants.js — Constantes estáticas de configuração (categorias por omissão, paleta de cores, navegação, textos fixos). Sem lógica.
   ========================================================= */

import { iconChart, iconHandshake, iconHome, iconMore, iconPie, iconPlus, iconReceipt, iconSwap, iconTarget, iconTrend } from './icons.js';

/* ----------------------- Constantes ----------------------- */
/* Poucas categorias, com significado claro: menos escolhas ao lançar e orçamentos que dá para manter.
   (Quem já tem categorias antigas pode fundi-las em Mais → Categorias → editar → "Fundir com…".) */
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

export const INVESTMENT_TYPES = ['Poupança', 'Ações', 'Fundos', 'Imóveis', 'Criptomoeda', 'Outros'];

export const MONTH_NAMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/* ----------------------- Tema (claro / escuro / automático) ----------------------- */
export const THEME_STORAGE_KEY = 'nubolso-theme';

export const THEME_LABELS = { light: 'Claro', dark: 'Escuro', system: 'Automático' };

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Início', icon: iconHome },
  { id: 'transacoes', label: 'Movimentos', icon: iconSwap },
  { id: 'novo', label: 'Novo', icon: iconPlus, center: true },
  { id: 'orcamento', label: 'Orçamento', icon: iconPie },
  { id: 'mais', label: 'Mais', icon: iconMore }
];

/* Ecrãs acessíveis pelo menu "Mais": o separador "Mais" fica aceso e o cabeçalho mostra "‹ Mais". */
export const MORE_TABS = ['contas', 'dividas', 'metas', 'investimentos', 'bi'];

/* Título de cada ecrã e ação de adicionar do cabeçalho (substitui o botão flutuante que mudava de função). */
export const PAGE_META = {
  dashboard: { title: 'Início' },
  transacoes: { title: 'Movimentos' },
  orcamento: { title: 'Orçamento' },
  bi: { title: 'Análises' },
  contas: { title: 'Contas fixas', add: { action: 'open-recurring-form', label: 'Nova' } },
  dividas: { title: 'Kilapes', add: { action: 'open-debt-sheet', label: 'Novo' } },
  metas: { title: 'Metas', add: { action: 'open-goal-sheet', label: 'Nova' } },
  investimentos: { title: 'Investimentos', add: { action: 'open-investment-sheet', label: 'Novo' } }
};

/* Sidebar de desktop: mostra mais itens de primeiro nível de uma vez, já que há espaço. */
export const SIDEBAR_ITEMS = [
  { id: 'dashboard', label: 'Início', icon: iconHome },
  { id: 'transacoes', label: 'Movimentos', icon: iconSwap },
  { id: 'orcamento', label: 'Orçamento', icon: iconPie },
  { id: 'bi', label: 'BI', icon: iconChart },
  { id: 'contas', label: 'Contas', icon: iconReceipt },
  { id: 'dividas', label: 'Kilapes', icon: iconHandshake },
  { id: 'investimentos', label: 'Investimentos', icon: iconTrend },
  { id: 'metas', label: 'Metas', icon: iconTarget }
];

