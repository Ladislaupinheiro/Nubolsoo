/* =========================================================
   data/load.js — Lê tudo do IndexedDB para o STATE (com a migração e os dados iniciais, se for preciso).
   ========================================================= */

import { DEFAULT_EXPENSE_CATS, DEFAULT_INCOME_CATS } from '../core/constants.js';
import { pad } from '../core/dates.js';
import { uid } from '../core/ids.js';
import { migrate } from '../core/migrate.js';
import { STATE } from '../core/state.js';
import { DB } from './db.js';

let asked = 0, shown = 0, reading = 0;
const byDay = (a, b) => (a.date === b.date ? b.id.localeCompare(a.id) : a.date < b.date ? 1 : -1);
const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt');
/** A ordem de cada lista (as outras ficam pela ordem do id, como a base de dados as dá). */
const ORDER = { transactions: byDay, transfers: byDay, goals: byName, savings: byName, people: byName };

/** Tudo o que está guardado, do mesmo instante e já na forma de agora. */
async function readAll() {
  const all = await DB.exportAll();
  // Dados de uma versão anterior do app: passam à forma de agora numa só gravação (tudo ou nada).
  // Se a gravação falhar, o app abre com os dados como estavam e tenta outra vez da próxima vez.
  const mig = migrate(all);
  if (!mig.changed) return all;
  try { await DB.batch(mig.ops); return mig.data; } catch (e) { return all; } // fica para a próxima abertura
}

export async function loadState() {
  const turn = ++asked;
  reading++;
  let all;
  try { all = await readAll(); } finally { reading--; }
  if (turn < shown) return;         // entretanto já entrou uma leitura mais recente: esta não a desfaz
  shown = turn;
  const setting = (key) => all.settings.find((s) => s.key === key) || null;
  STATE.transactions = all.transactions.sort(ORDER.transactions);
  STATE.budgetPlans = all.budgetPlans.sort((a, b) => a.month.localeCompare(b.month));
  STATE.goals = all.goals.sort(ORDER.goals);
  STATE.savings = all.savings.sort(ORDER.savings);
  STATE.savingMoves = all.savingMoves;
  STATE.categories = all.categories;
  STATE.security = setting('security');
  STATE.kilapes = all.kilapes;
  STATE.people = all.people.sort(ORDER.people);
  STATE.profile = setting('profile') || { name: '', photo: null };
  STATE.accounts = all.accounts;
  STATE.transfers = all.transfers.sort(ORDER.transfers);
  STATE.recurring = all.recurring;
  STATE.backup = setting('backup');
  STATE.catNotice = setting('catNotice');
  STATE.past = setting('past'); // registar o que já passou (core/past.js)
  // Sugestões de recorrentes dispensadas ("Não é").
  STATE.recDismissed = (setting('recDismissed') || {}).keys || [];

  if (STATE.categories.length === 0) {
    // As tabelas leem-se pela ordem do id: numerado, as categorias aparecem sempre por esta ordem (a mais usada primeiro).
    const base = uid();
    const seeds = [
      ...DEFAULT_EXPENSE_CATS.map((c) => ({ name: c.name, type: 'expense', color: c.color, icon: c.icon, subs: [...c.subs] })),
      ...DEFAULT_INCOME_CATS.map((c) => ({ name: c.name, type: 'income', color: c.color, icon: c.icon }))
    ].map((c, i) => ({ id: base + pad(i), ...c }));
    STATE.categories = await DB.seed('categories', seeds);
  }

  await ensureAccounts();
}

/**
 * Põe no STATE o que acabou de ser gravado, sem voltar a ler tudo do telemóvel: com milhares de movimentos, essa leitura
 * era o que mais demorava ao gravar. Fica igual ao que `loadState` leria (tests/integration/gravacoes.mjs prova-o).
 * Devolve false quando só reler dá a certeza: definições, uma tabela que fica vazia, ou uma leitura a meio.
 */
export function applyOps(ops) {
  const names = [...new Set(ops.map((o) => o[1]))];
  if (reading || names.includes('settings')) return false;
  const next = names.map((name) => {
    const key = name === 'budgetPlans' ? 'month' : 'id', changed = new Map();
    ops.forEach(([op, n, x]) => { if (n === name) changed.set(op === 'put' ? x[key] : x, op === 'put' ? structuredClone(x) : null); });
    const list = [...STATE[name].filter((x) => !changed.has(x[key])), ...[...changed.values()].filter(Boolean)];
    // Pelo id primeiro, como a base de dados: é o que desempata os nomes iguais. Por dia já não há empates.
    if (ORDER[name] !== byDay) list.sort((a, b) => (a[key] < b[key] ? -1 : 1));
    if (ORDER[name]) list.sort(ORDER[name]);
    return [name, list];
  });
  if (next.some(([name, list]) => !list.length && ['categories', 'accounts'].includes(name))) return false;
  next.forEach(([name, list]) => { STATE[name] = list; });
  return true;
}

/** Garante que existe pelo menos uma conta (primeira utilização). */
async function ensureAccounts() {
  if (STATE.accounts.length > 0) return;
  STATE.accounts = await DB.seed('accounts', [{ id: uid(), name: 'Carteira', type: 'cash', openingBalance: 0, color: 'c6' }]);
}
