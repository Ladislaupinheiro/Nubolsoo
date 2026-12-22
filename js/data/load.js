/* =========================================================
   data/load.js — Lê tudo do IndexedDB para o STATE (com a migração e os dados iniciais, se for preciso).
   ========================================================= */

import { DEFAULT_EXPENSE_CATS, DEFAULT_INCOME_CATS } from '../core/constants.js';
import { pad } from '../core/dates.js';
import { uid } from '../core/ids.js';
import { migrate } from '../core/migrate.js';
import { STATE } from '../core/state.js';
import { DB } from './db.js';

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
    const base = uid();
    const seeds = [
      ...DEFAULT_EXPENSE_CATS.map((c) => ({ name: c.name, type: 'expense', color: c.color, icon: c.icon, subs: [...c.subs] })),
      ...DEFAULT_INCOME_CATS.map((c) => ({ name: c.name, type: 'income', color: c.color, icon: c.icon }))
    ].map((c, i) => ({ id: base + pad(i), ...c }));
    STATE.categories = await DB.seed('categories', seeds);
  }

  await ensureAccounts();
}

/** Garante que existe pelo menos uma conta (primeira utilização). */
async function ensureAccounts() {
  if (STATE.accounts.length > 0) return;
  STATE.accounts = await DB.seed('accounts', [{ id: uid(), name: 'Carteira', type: 'cash', openingBalance: 0, color: 'c6' }]);
}
