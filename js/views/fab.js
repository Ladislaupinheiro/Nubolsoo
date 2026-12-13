/* =========================================================
   views/fab.js — A ação principal de cada ecrã: um botão flutuante no canto inferior direito,
   ao alcance do polegar (lei de Fitts: alvo grande e perto de onde o dedo já está).
   Um ecrã, uma ação principal; as secundárias ficam no próprio ecrã.
   ========================================================= */

import { budgetOverview } from '../core/budget.js';
import { currentMonthKey } from '../core/format.js';
import { iconArrowIn, iconArrowOut, iconPie, iconPlus } from '../core/icons.js';
import { personBalance } from '../core/kilapes.js';
import { personById } from '../core/people.js';
import { goalById, potById } from '../core/savings.js';
import { UI } from '../core/state.js';
import { qs } from '../core/dom.js';

/** { action, label, icon, data } da ação principal do ecrã atual, ou null quando não há. */
function fabSpec() {
  switch (UI.tab) {
    case 'dashboard':
      return { action: 'open-tx-sheet', label: 'Movimento', icon: iconPlus };
    case 'transacoes': // numa conta, o movimento novo já vem com ela escolhida
      return { action: 'open-tx-sheet', label: 'Movimento', icon: iconPlus, data: UI.txAccount ? { account: UI.txAccount } : null };
    case 'orcamento': {
      if (UI.budgetCat || UI.budgetMonth < currentMonthKey()) return null; // a categoria tem o seu limite; os meses passados ficam como estavam
      const o = budgetOverview(UI.budgetMonth);
      if (!o.hasPlan || !(o.total > 0)) return null; // sem plano, a própria página traz os botões para o criar
      return { action: 'budget-plan', label: 'Editar plano', icon: iconPie };
    }
    case 'pessoas': {
      const p = UI.personId ? personById(UI.personId) : null;
      if (!p) return { action: 'pp-register', label: 'Registar', icon: iconPlus };
      const bal = personBalance(p.id);
      if (bal === 0) return { action: 'pp-register', label: 'Registar', icon: iconPlus, data: { 'person-id': p.id } };
      return { action: 'pp-settle', label: bal > 0 ? 'Recebi' : 'Paguei', icon: bal > 0 ? iconArrowIn : iconArrowOut, data: { id: p.id } };
    }
    case 'futuro': {
      const g = UI.goalId ? goalById(UI.goalId) : null;
      if (g) return { action: 'goal-save', label: 'Guardar', icon: iconPlus, data: { id: g.id } };
      const p = UI.potId ? potById(UI.potId) : null;
      if (p) return { action: 'pot-move', label: 'Guardar', icon: iconPlus, data: { kind: 'in', id: p.id } };
      return UI.futureView === 'aplicacoes'
        ? { action: 'new-pot', label: 'Nova aplicação', icon: iconPlus }
        : { action: 'new-goal', label: 'Nova meta', icon: iconPlus };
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
