/* =========================================================
   features/movimentos/actions.js — O que os botões de Movimentos fazem: abrir, filtrar, pesquisar, repetir e apagar.
   ========================================================= */

import { shiftMonth } from '../../core/dates.js';
import { reconciledHits } from '../../core/reconciled.js';
import { emptyFilter, STATE, UI } from '../../core/state.js';
import { unlinkTx } from '../../data/recurring.js';
import { deleteRecord } from '../../data/save.js';
import { saving } from '../../shared/form.js';
import { render, setTab } from '../../shared/navigate.js';
import { reconciledNote } from '../../shared/reconciled.js';
import { askConfirm, closeSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';
import { openAccountsSheet, openAdjustInfoSheet } from '../ajustes/index.js';
import { openCheckSheet } from './check.js';
import { openDailySheet } from './daily.js';
import { openFilterSheet } from './filters.js';
import { openTransferSheet } from './transfer-form.js';
import { deleteTxDetail } from './tx-detail.js';
import { openTransactionSheet, repeatTransaction } from './tx-form.js';
import { openEntrySheet } from '../pessoas/index.js';

const byId = (list, id) => list.find((x) => x.id === id) || null;
/** Mostra a lista desde o princípio (muda o que se vê: volta aos primeiros 80). */
const relist = (change) => { Object.assign(UI, change, { txLimit: 80 }); render(); };
const UNDO_NOTE = '<span class="mv-del__undo">Depois de apagar, tens 5 segundos para desfazer.</span>';

function openTx(t) {
  const tx = t.dataset.id ? byId(STATE.transactions, t.dataset.id) : null;
  if (tx && tx.kind === 'adjust') openAdjustInfoSheet(tx);
  else if (tx && tx.forgiveId) openEntrySheet(tx.forgiveId); // apoio de um kilape perdoado: edita-se pelo perdão
  else if (t.dataset.date) openTransactionSheet(null, null, { date: t.dataset.date }); // um movimento de antes (O que já passou)
  else openTransactionSheet(tx, null, t.dataset.account ? { accountId: t.dataset.account } : null);
}

/** Depois de apagar (a folha fecha; quem veio das contas volta a elas), com 5 segundos para desfazer. */
function afterDelete(t, message, undo) {
  closeSheet();
  if (t.dataset.from === 'accounts') openAccountsSheet();
  render();
  showToast(message, 'ok', undo ? () => saving(async () => { await undo(); render(); }) : null);
}

async function deleteTx(t) {
  const tx = byId(STATE.transactions, t.dataset.id);
  const adj = tx && tx.kind === 'adjust';
  const hit = tx && !tx.offBook ? reconciledHits([{ accountId: tx.accountId, date: tx.date }]) : [];
  const detail = (tx ? deleteTxDetail(tx) : '') + (adj ? '<span class="mv-del__after">O saldo da conta volta ao que o app calculava antes do acerto.</span>' : '')
    + reconciledNote(hit) + (tx ? UNDO_NOTE : '');
  if (!(await askConfirm(adj ? 'Apagar este acerto?' : 'Apagar este movimento?', 'Apagar', true, detail))) return;
  const undo = await deleteRecord('transactions', t.dataset.id, hit);
  afterDelete(t, adj ? 'Acerto apagado' : 'Movimento apagado', undo);
}

async function deleteTransfer(t) {
  const tr = byId(STATE.transfers, t.dataset.id);
  const hit = tr ? reconciledHits([{ accountId: tr.fromId, date: tr.date }, { accountId: tr.toId, date: tr.date }]) : [];
  if (!(await askConfirm('Apagar esta transferência?', 'Apagar', true, 'Os saldos das duas contas voltam ao que eram.' + reconciledNote(hit) + (tr ? UNDO_NOTE : '')))) return;
  const undo = await deleteRecord('transfers', t.dataset.id, hit);
  afterDelete(t, 'Transferência apagada', undo);
}

async function unlink(t) {
  const tx = byId(STATE.transactions, t.dataset.id);
  if (!tx) return;
  await unlinkTx(tx);
  closeSheet();
  render();
  showToast('Desligado: a recorrente volta a ficar por marcar', 'info');
}

export const actions = {
  'open-tx-sheet': openTx,
  'delete-tx': deleteTx,
  'tx-unlink': unlink,
  'tx-repeat': (t) => { const tx = byId(STATE.transactions, t.dataset.id); if (tx) repeatTransaction(tx); },
  'tx-check': (t) => openCheckSheet(t.dataset.id, { from: t.dataset.from }),
  'open-transfer': (t) => openTransferSheet(t.dataset.id ? byId(STATE.transfers, t.dataset.id) : null, { from: t.dataset.from }),
  'delete-transfer': deleteTransfer,

  'tx-month-prev': () => { UI.txMonth = shiftMonth(UI.txMonth, -1); render(); },
  'tx-month-next': () => { UI.txMonth = shiftMonth(UI.txMonth, 1); render(); },
  'tx-account': (t) => relist({ txAccount: t.dataset.id || null }),
  'tx-filters': () => openFilterSheet(),
  'tx-daily': () => openDailySheet(),
  'tx-quick': (t) => {
    const { types } = UI.txFilter, { type } = t.dataset;
    relist({ txFilter: { ...UI.txFilter, types: types.includes(type) ? types.filter((k) => k !== type) : [...types, type] } });
  },
  'tx-clear-filters': () => relist({ txFilter: emptyFilter() }),
  'tx-more': () => { UI.txLimit += 80; render(); },
  'tx-search': () => { relist({ txSearch: true }); window.scrollTo(0, 0); },
  'tx-search-close': () => { relist({ txSearch: false }); window.scrollTo(0, 0); },
  'tx-find': (t) => { closeSheet(); setTab('transacoes', { txSearch: true, txQuery: t.dataset.q || '', txLimit: 80 }); }
};
