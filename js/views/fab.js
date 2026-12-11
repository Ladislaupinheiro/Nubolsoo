/* =========================================================
   views/fab.js — A ação principal de cada ecrã: um botão flutuante no canto inferior direito,
   ao alcance do polegar (lei de Fitts: alvo grande e perto de onde o dedo já está).
   Um ecrã, uma ação principal; as secundárias ficam no próprio ecrã.
   ========================================================= */

import { budgetOverview } from '../core/budget.js';
import { currentMonthKey } from '../core/format.js';
import { iconArrowIn, iconArrowOut, iconPie, iconPlus } from '../core/icons.js';
import { personBalance, personById } from '../core/kilapes.js';
import { potById } from '../core/savings.js';
import { UI } from '../core/state.js';
import { qs } from '../core/dom.js';

/** { action, label, icon, data } da ação principal do ecrã atual, ou null quando não há. */
function fabSpec() {
  switch (UI.tab) {
    case 'dashboard':
    case 'transacoes':
      return { action: 'open-tx-sheet', label: 'Movimento', icon: iconPlus };
    case 'orcamento': {
      if (UI.budgetMonth < currentMonthKey()) return null; // os meses passados ficam como estavam
      const o = budgetOverview(UI.budgetMonth);
      return { action: 'budget-plan', label: o.hasPlan && o.total > 0 ? 'Editar plano' : 'Planear o mês', icon: iconPie };
    }
    case 'kilapes': {
      const p = UI.kilapePerson ? personById(UI.kilapePerson) : null;
      if (!p) return { action: 'new-kilape', label: 'Novo kilape', icon: iconPlus };
      const bal = personBalance(p.id);
      if (bal === 0) return { action: 'new-kilape', label: 'Novo kilape', icon: iconPlus, data: { 'person-id': p.id } };
      return { action: 'kilape-settle', label: bal > 0 ? 'Recebi' : 'Paguei', icon: bal > 0 ? iconArrowIn : iconArrowOut, data: { id: p.id } };
    }
    case 'poupanca': {
      const p = UI.potId ? potById(UI.potId) : null;
      if (!p) return { action: 'new-pot', label: 'Novo mealheiro', icon: iconPlus };
      return { action: 'pot-move', label: 'Guardar', icon: iconPlus, data: { kind: 'in', id: p.id } };
    }
    case 'contas':
      return { action: 'open-recurring-form', label: 'Nova recorrente', icon: iconPlus };
    default:
      return null;
  }
}

export function renderFab() {
  const host = qs('#fab');
  const f = fabSpec();
  document.body.classList.toggle('has-fab', !!f);
  if (!f) { host.innerHTML = ''; return; }
  const data = Object.entries(f.data || {}).map(([k, v]) => ` data-${k}="${v}"`).join('');
  host.innerHTML = `<button type="button" class="fab" data-action="${f.action}"${data}>${f.icon}<span>${f.label}</span></button>`;
}
