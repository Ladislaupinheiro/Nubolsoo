/* =========================================================
   features/ajustes/actions.js — O que os botões dos Ajustes fazem: contas, categorias, perfil, aparência e apagar tudo.
   ========================================================= */

import { accountInUse } from '../../core/balances.js';
import { STATE, UI } from '../../core/state.js';
import { save } from '../../data/save.js';
import { openSettingsPage, render } from '../../shared/navigate.js';
import { askConfirm, closeSheet } from '../../shared/sheet.js';
import { setThemePref } from '../../shared/theme.js';
import { showToast } from '../../shared/toast.js';
import { confirmDeleteAccount, openAccountSheet, openAccountsSheet } from './accounts.js';
import { openCategoriesSheet } from './categories.js';
import { openCategorySheet } from './category-form.js';
import { openProfileSheet } from './profile.js';
import { wipeAllData } from './wipe.js';

const byId = (list, id) => (id ? list.find((x) => x.id === id) : null);

async function removeAccount(t) {
  const { id } = t.dataset;
  if (STATE.accounts.length <= 1) { showToast('Precisas de pelo menos uma conta', 'warn'); return; }
  if (accountInUse(id)) { showToast('Esta conta já está em uso: não dá para a apagar.', 'warn'); return; }
  if (!(await confirmDeleteAccount(byId(STATE.accounts, id)))) return;
  await save([['delete', 'accounts', id]]);
  if (UI.txAccount === id) UI.txAccount = null;
  closeSheet();
  openAccountsSheet();
  render();
  showToast('Conta apagada');
}

async function removeCategory(t) {
  const cat = byId(STATE.categories, t.dataset.id);
  const inUse = STATE.transactions.some((tx) => tx.category === cat?.name);
  const detail = inUse
    ? 'Os movimentos que já tem ficam com este nome, mas a categoria deixa de aparecer para escolher.'
    : 'Não dá para desfazer.';
  if (!(await askConfirm('Apagar esta categoria?', 'Apagar', true, detail))) return;
  await save([['delete', 'categories', t.dataset.id]]);
  openCategoriesSheet();
  render();
  showToast('Categoria apagada');
}

export const actions = {
  'open-accounts-sheet': () => openAccountsSheet(),
  'open-account-sheet': (t) => openAccountSheet(byId(STATE.accounts, t.dataset.id)),
  'delete-account': removeAccount,
  'open-categories-sheet': () => openCategoriesSheet(),
  'open-category-sheet': (t) => openCategorySheet(byId(STATE.categories, t.dataset.id), t.dataset.type, { from: t.dataset.from }),
  'delete-category': removeCategory,
  'open-profile-sheet': () => openProfileSheet(),
  'open-theme-sheet': () => openSettingsPage('aparencia'), // a antiga folha do tema
  'set-page': (t) => openSettingsPage(t.dataset.page), // Aparência, O teu Início, Os teus dados
  'set-theme': (t) => { setThemePref(t.dataset.theme); closeSheet(); render(); },
  'wipe-data': () => wipeAllData()
};
