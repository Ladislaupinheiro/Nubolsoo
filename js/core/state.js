/* =========================================================
   core/state.js — O estado do app em memória: STATE (os dados guardados) e UI (o que está escolhido em cada ecrã).
   ========================================================= */

import { currentMonthKey } from './dates.js';

/* ----------------------- Estado global ----------------------- */
/** Filtros de Movimentos sem nada escolhido (período = o mês do ecrã). */
export const emptyFilter = () => ({ period: 'month', from: '', to: '', types: [], cats: [], subs: [], min: 0, max: 0 });

export const STATE = { transactions: [], budgetPlans: [], goals: [], savings: [], savingMoves: [], categories: [], security: null, kilapes: [], people: [], accounts: [], transfers: [], recurring: [], recDismissed: [], backup: null, catNotice: null, past: null, profile: { name: '', photo: null } };

/** Quantas gravações já ficaram feitas (data/db.js conta-as): quem apanha um erro sabe se foi antes ou depois de gravar. */
export const WRITES = { done: 0 };

export const UI = {
  tab: 'dashboard',
  txMonth: currentMonthKey(),
  txAccount: null,        // Movimentos de uma só conta (null = todas)
  txFilter: emptyFilter(),
  txLimit: 80,            // quantos movimentos mostrar antes de "Ver mais"
  txSearch: false,
  txQuery: '',
  txSearchFrom: 'all',    // pesquisa: 'all' (sempre), 'year' ou 'month'
  budgetMonth: currentMonthKey(),
  budgetCat: null,        // Orçamento: a página de uma categoria (nome)
  billsMonth: currentMonthKey(),
  recRule: null,          // Recorrentes: a página de uma regra (id)
  recDoneOpen: false,     // Recorrentes: a lista das feitas aberta
  biSection: 'mes',
  biMonth: currentMonthKey(),
  biYear: Number(currentMonthKey().slice(0, 4)),
  biCat: null,
  biProduct: null,        // Análises: a página de um produto (a chave do nome), dentro da categoria
  personId: null,
  peopleFilter: 'todos',
  personShowAll: false,
  potId: null,
  goalId: null,
  goalMovesAll: false,
  setPage: null,          // Ajustes: uma página dentro (aparencia, inicio, dados)
  themePref: 'system',
  themeResolved: 'dark'
};

/** Fecha as páginas de detalhe e a pesquisa: volta ao primeiro nível de cada ecrã. */
export function closeDetails() {
  Object.assign(UI, { personId: null, potId: null, goalId: null, txSearch: false, biCat: null, biProduct: null, recRule: null, budgetCat: null, setPage: null });
}

/** Tudo no mês atual e sem filtros: quem vem do Início ("Entrou", "Saiu"…) vê os números que lá leu. */
export function thisMonthView() {
  const m = currentMonthKey();
  return { txMonth: m, budgetMonth: m, billsMonth: m, biMonth: m, biYear: Number(m.slice(0, 4)), biSection: 'mes', txAccount: null, txFilter: emptyFilter(), txLimit: 80 };
}

/** O mês virou com o app aberto: o que estava no mês atual passa ao novo; um mês que escolheste fica onde está. */
let month = currentMonthKey();
export function followMonth() {
  const now = currentMonthKey();
  if (now === month) return;
  ['txMonth', 'budgetMonth', 'billsMonth', 'biMonth'].forEach((k) => { if (UI[k] === month) UI[k] = now; });
  if (UI.biYear === Number(month.slice(0, 4))) UI.biYear = Number(now.slice(0, 4));
  month = now;
}

/** Os dados são outros (cópia restaurada, tudo apagado): nada do que estava escolhido no ecrã se mantém. */
export function resetView() {
  closeDetails();
  Object.assign(UI, { txAccount: null, txFilter: emptyFilter(), txQuery: '', txLimit: 80 });
}
