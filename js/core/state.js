/* =========================================================
   core/state.js — Estado global da app (STATE dos dados persistidos, UI do estado de interface) e o carregamento inicial a partir do IndexedDB.
   ========================================================= */

import { DEFAULT_EXPENSE_CATS, DEFAULT_INCOME_CATS } from './constants.js';
import { currentMonthKey } from './format.js';

/* ----------------------- Estado global ----------------------- */
/** Filtros de Movimentos sem nada escolhido (período = o mês do ecrã). */
export const emptyFilter = () => ({ period: 'month', from: '', to: '', types: [], cats: [], subs: [], tags: [], min: 0, max: 0 });

export let STATE = { transactions: [], budgetPlans: [], goals: [], savings: [], savingMoves: [], categories: [], security: null, kilapes: [], people: [], accounts: [], transfers: [], recurring: [], recDismissed: [], backup: null, profile: { name: '', photo: null } };

export let UI = {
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
  personId: null,
  peopleFilter: 'todos',
  personShowAll: false,
  potId: null,
  goalId: null,
  goalMovesAll: false,
  themePref: 'system',
  themeResolved: 'dark'
};

/** Fecha as páginas de detalhe e a pesquisa: volta ao primeiro nível de cada ecrã. */
export function closeDetails() {
  Object.assign(UI, { personId: null, potId: null, goalId: null, txSearch: false, biCat: null, recRule: null, budgetCat: null });
}

/** Os dados são outros (cópia restaurada, tudo apagado): nada do que estava escolhido no ecrã se mantém. */
export function resetView() {
  closeDetails();
  Object.assign(UI, { txAccount: null, txFilter: emptyFilter(), txQuery: '', txLimit: 80 });
}

/* ----------------------- Carregamento inicial ----------------------- */
export async function loadState() {
  const [transactions, budgetPlans, goals, savings, savingMoves, categories, security, kilapes, people, profile, accounts, transfers, recurring] = await Promise.all([
    DB.getAll('transactions'), DB.getAll('budgetPlans'), DB.getAll('goals'), DB.getAll('savings'), DB.getAll('savingMoves'),
    DB.getAll('categories'), DB.get('settings', 'security'), DB.getAll('kilapes'), DB.getAll('people'),
    DB.get('settings', 'profile'), DB.getAll('accounts'), DB.getAll('transfers'), DB.getAll('recurring')
  ]);
  STATE.transactions = transactions.sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
  STATE.budgetPlans = budgetPlans.sort((a, b) => a.month.localeCompare(b.month));
  STATE.goals = goals.sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  STATE.savings = savings.sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  STATE.savingMoves = savingMoves;
  STATE.categories = categories;
  STATE.security = security || null;
  STATE.kilapes = kilapes;
  STATE.people = people.sort((a, b) => a.name.localeCompare(b.name));
  STATE.profile = profile || { name: '', photo: null };
  STATE.accounts = accounts;
  STATE.transfers = transfers.sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
  STATE.recurring = recurring;
  STATE.backup = (await DB.get('settings', 'backup')) || null;
  // Sugestões de recorrentes dispensadas ("Não é").
  STATE.recDismissed = ((await DB.get('settings', 'recDismissed')) || {}).keys || [];

  if (STATE.categories.length === 0) {
    // As tabelas leem-se pela ordem do id: numerado, as categorias aparecem sempre por esta ordem (a mais usada primeiro).
    const base = DB.uid();
    const seeds = [
      ...DEFAULT_EXPENSE_CATS.map((c) => ({ name: c.name, type: 'expense', color: c.color, subs: [...c.subs] })),
      ...DEFAULT_INCOME_CATS.map((c) => ({ name: c.name, type: 'income', color: c.color }))
    ].map((c, i) => ({ id: base + String(i).padStart(2, '0'), ...c }));
    STATE.categories = await DB.seed('categories', seeds);
  }

  await ensureAccounts();
}

/** Garante que existe pelo menos uma conta (primeira utilização). */
async function ensureAccounts() {
  if (STATE.accounts.length > 0) return;
  STATE.accounts = await DB.seed('accounts', [{ id: DB.uid(), name: 'Carteira', type: 'cash', openingBalance: 0, color: 'c6' }]);
}
