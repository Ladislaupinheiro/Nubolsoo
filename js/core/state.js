/* =========================================================
   core/state.js — Estado global da app (STATE dos dados persistidos, UI do estado de interface) e o carregamento inicial a partir do IndexedDB.
   ========================================================= */

import { DEFAULT_EXPENSE_CATS, DEFAULT_INCOME_CATS } from './constants.js';
import { currentMonthKey } from './format.js';
import { migrate } from './migrate.js';

/* ----------------------- Estado global ----------------------- */
/** Filtros de Movimentos sem nada escolhido (período = o mês do ecrã). */
export const emptyFilter = () => ({ period: 'month', from: '', to: '', types: [], cats: [], subs: [], min: 0, max: 0 });

export let STATE = { transactions: [], budgetPlans: [], goals: [], savings: [], savingMoves: [], categories: [], security: null, kilapes: [], people: [], accounts: [], transfers: [], recurring: [], recDismissed: [], backup: null, catNotice: null, past: null, profile: { name: '', photo: null } };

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

/* ----------------------- Carregamento inicial ----------------------- */
let asked = 0, shown = 0;
export async function loadState() {
  const turn = ++asked;
  let all = await DB.exportAll(); // tudo do mesmo instante
  // Dados de uma versão anterior do app: passam à forma de agora numa só gravação (tudo ou nada).
  // Se a gravação falhar, o app abre com os dados como estavam e tenta outra vez da próxima vez.
  const mig = migrate(all);
  if (mig.changed) {
    try { await DB.batch(mig.ops); all = mig.data; } catch (e) { /* fica para a próxima abertura */ }
  }
  if (turn < shown) return;         // entretanto já entrou uma leitura mais recente: esta não a desfaz
  shown = turn;
  const setting = (key) => all.settings.find((s) => s.key === key) || null;
  const byDay = (a, b) => (b.date + b.id).localeCompare(a.date + a.id);
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt');
  STATE.transactions = all.transactions.sort(byDay);
  STATE.budgetPlans = all.budgetPlans.sort((a, b) => a.month.localeCompare(b.month));
  STATE.goals = all.goals.sort(byName);
  STATE.savings = all.savings.sort(byName);
  STATE.savingMoves = all.savingMoves;
  STATE.categories = all.categories;
  STATE.security = setting('security');
  STATE.kilapes = all.kilapes;
  STATE.people = all.people.sort(byName);
  STATE.profile = setting('profile') || { name: '', photo: null };
  STATE.accounts = all.accounts;
  STATE.transfers = all.transfers.sort(byDay);
  STATE.recurring = all.recurring;
  STATE.backup = setting('backup');
  STATE.catNotice = setting('catNotice');
  STATE.past = setting('past'); // registar o que já passou (core/past.js)
  // Sugestões de recorrentes dispensadas ("Não é").
  STATE.recDismissed = (setting('recDismissed') || {}).keys || [];

  if (STATE.categories.length === 0) {
    // As tabelas leem-se pela ordem do id: numerado, as categorias aparecem sempre por esta ordem (a mais usada primeiro).
    const base = DB.uid();
    const seeds = [
      ...DEFAULT_EXPENSE_CATS.map((c) => ({ name: c.name, type: 'expense', color: c.color, icon: c.icon, subs: [...c.subs] })),
      ...DEFAULT_INCOME_CATS.map((c) => ({ name: c.name, type: 'income', color: c.color, icon: c.icon }))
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
