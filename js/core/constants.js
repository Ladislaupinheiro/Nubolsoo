/* =========================================================
   core/constants.js — Constantes estáticas de configuração (categorias por omissão, paleta de cores, navegação, textos fixos). Sem lógica.
   ========================================================= */

import { catIconSvg } from './cat-icons.js';
import { COLOR_KEYS } from './colors.js';
import { iconHome, iconPlan, iconSwap, iconUsers } from './icons.js';

/* ----------------------- Constantes ----------------------- */
/* Poucas categorias, com significado claro: menos escolhas ao lançar e orçamentos que dá para manter. */
/* Cada uma traz poucas subcategorias (opcionais, editáveis em Categorias) para ver para onde vai o dinheiro lá dentro. */
export const DEFAULT_EXPENSE_CATS = [
  { name: 'Alimentação', color: 'c4', subs: ['Supermercado', 'Mercado', 'Restaurantes', 'Lanches'] },
  { name: 'Transporte', color: 'c3', subs: ['Táxi e candongueiro', 'Combustível', 'Manutenção'] },
  { name: 'Moradia', color: 'c1', subs: ['Renda', 'Água', 'Luz', 'Internet', 'Gás'] },
  { name: 'Saúde', color: 'c8', subs: ['Farmácia', 'Consultas', 'Análises'] },
  { name: 'Educação', color: 'c6', subs: ['Propinas', 'Material', 'Cursos'] },
  { name: 'Lazer', color: 'c2', subs: ['Saídas', 'Viagens', 'Assinaturas'] },
  { name: 'Roupas & Calçados', color: 'c5', subs: [] },
  { name: 'Apoio a pessoas', color: 'c7', subs: [] },
  { name: 'Outros', color: 'c0', subs: [] }
];

export const DEFAULT_INCOME_CATS = [
  { name: 'Salário', color: 'c6' },
  { name: 'Freelance', color: 'c3' },
  { name: 'Investimentos', color: 'c1' },
  { name: 'Outros', color: 'c0' }
];

export const CATEGORY_PALETTE = COLOR_KEYS;

/** Categoria dos acertos de saldo: não aparece nos seletores. */
export const ADJUST_CAT = 'Acerto de saldo';
/**
 * Um acerto põe o saldo de uma conta igual ao real. Mexe no saldo (sobe → type 'income', desce → 'expense', só para
 * o sinal), mas NÃO é receita nem despesa: fica fora das análises, do orçamento e do "quanto sobrou" (como uma transferência).
 */
export const adjustTx = (id, accountId, diff, date) => ({ id, type: diff > 0 ? 'income' : 'expense', amount: Math.abs(diff), category: ADJUST_CAT, description: '', date, accountId, kind: 'adjust' });

/** Gasto ou receita que aconteceu mas não foi registado (descoberto ao conferir): conta como os outros, em Outros. */
export const UNRECORDED = { expense: 'Gasto sem registo', income: 'Receita sem registo' };

/** Categoria do apoio a pessoas (dinheiro dado, não emprestado): despesa como as outras, ligada à pessoa (personId). */
export const SUPPORT_CAT = 'Apoio a pessoas';

export const MONTH_NAMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/* ----------------------- Tema (claro / escuro / automático) ----------------------- */
export const THEME_STORAGE_KEY = 'nubolso-theme';

export const THEME_LABELS = { light: 'Claro', dark: 'Escuro', system: 'Automático' };

/*
 * A barra inferior segue os pilares do dinheiro. Movimentos e Plano têm dois níveis cada,
 * escolhidos no topo do ecrã (`subs` dá o nome de cada nível, pela ordem de `tabs`).
 */
export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Início', icon: iconHome, tabs: ['dashboard'] },
  { id: 'movimentos', label: 'Movimentos', icon: iconSwap, tabs: ['transacoes', 'analises'], subs: ['Lista', 'Análises'] },
  { id: 'plano', label: 'Plano', icon: iconPlan, tabs: ['orcamento', 'recorrentes'], subs: ['Orçamento', 'Recorrentes'] },
  { id: 'futuro', label: 'Futuro', icon: catIconSvg('sprout'), tabs: ['futuro'] },
  { id: 'pessoas', label: 'Pessoas', icon: iconUsers, tabs: ['pessoas'] }
];

/* Ecrãs fora da barra (os Ajustes, pelo avatar do Início): têm ‹ voltar ao Início. */
export const MENU_TABS = ['ajustes'];

/* Título de cada ecrã. Os dois níveis de Movimentos e de Plano partilham o título. */
export const PAGE_META = {
  dashboard: { title: 'Início' },
  transacoes: { title: 'Movimentos' },
  analises: { title: 'Movimentos' },
  orcamento: { title: 'Plano' },
  recorrentes: { title: 'Plano' },
  pessoas: { title: 'Pessoas' },
  futuro: { title: 'Futuro' },
  ajustes: { title: 'Ajustes' }
};
