/* =========================================================
   features/movimentos/index.js — O extrato e as folhas de um movimento, uma transferência e conferir uma conta.
   ========================================================= */

import { UI } from '../../core/state.js';
import { iconSearch } from '../../shared/icons.js';
import { topButton } from '../../shared/screens.js';
import { actions } from './actions.js';
import { renderTransactions } from './list.js';

export { openTransferSheet } from './transfer-form.js';
export { openTransactionSheet } from './tx-form.js';

export const movimentos = {
  screens: {
    transacoes: {
      title: 'Movimentos',
      render: renderTransactions,
      detail: () => UI.txSearch,
      top: () => (UI.txSearch
        ? { title: 'Pesquisa', back: { attrs: 'data-action="tx-search-close"', label: 'Voltar a Movimentos' } }
        : { title: 'Movimentos', actions: topButton('data-action="tx-search"', 'Pesquisar movimentos', iconSearch) }),
      // Numa conta, o movimento novo já vem com ela escolhida.
      fab: () => ({ action: 'open-tx-sheet', label: 'Novo movimento', data: { account: UI.txAccount } })
    }
  },
  actions
};
