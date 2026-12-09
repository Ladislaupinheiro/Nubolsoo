/* =========================================================
   views/goals.js — Metas de poupança.
   O progresso pode ser manual, ou seguir automaticamente o saldo de uma conta
   (ex.: "Conta poupança") ou o valor de um investimento.
   ========================================================= */

import { el, escapeHtml, qs } from '../core/dom.js';
import { goalCurrent, goalMonthlyNeeded, goalSourceName } from '../core/finance-selectors.js';
import { formatKz } from '../core/format.js';
import { STATE, loadState } from '../core/state.js';
import { render } from '../router.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { emptyArtHtml } from '../ui/widgets.js';

export function goalProgressRow(g) {
  const cur = goalCurrent(g);
  const pct = g.target > 0 ? Math.max(0, Math.min(100, Math.round((cur / g.target) * 100))) : 0;
  const done = cur >= g.target && g.target > 0;
  const src = goalSourceName(g);
  const need = goalMonthlyNeeded(g);
  return el(`
    <div class="stack gap-2" data-action="open-goal-sheet" data-id="${g.id}">
      <div class="row-between">
        <span class="t-strong">${escapeHtml(g.name)}</span>
        ${done ? `<span class="stamp paid">Concluída</span>` : `<span class="t-sub">${pct}%</span>`}
      </div>
      <div class="progress"><div class="progress__fill" style="width:${pct}%;background:${done ? 'var(--pos)' : 'var(--accent)'}"></div></div>
      <div class="row-between t-foot">
        <span>${formatKz(cur)} de ${formatKz(g.target)}</span>
        ${g.deadline ? `<span>até ${g.deadline.split('-').reverse().join('/')}</span>` : ''}
      </div>
      ${src || need ? `<div class="t-foot">${src ? `Segue: ${escapeHtml(src)}` : ''}${src && need ? ' · ' : ''}${need ? `Guardar ${formatKz(need)}/mês` : ''}</div>` : ''}
    </div>
  `);
}

export function renderGoals(main) {
  const wrap = el(`<div class="stack"></div>`);
  if (!STATE.goals.length) {
    wrap.appendChild(el(`<div class="empty card">${emptyArtHtml('target')}<p class="display">Nenhuma meta ainda</p><p>Uma viagem, um fundo de emergência… Liga a meta a uma conta e o progresso atualiza-se sozinho.</p><button type="button" class="btn btn-accent" data-action="open-goal-sheet">Criar meta</button></div>`));
  } else {
    STATE.goals.forEach((g) => {
      const card = el(`<div class="card"></div>`);
      card.appendChild(goalProgressRow(g));
      wrap.appendChild(card);
    });
  }
  main.appendChild(wrap);
}

export function openGoalSheet(existing) {
  const source = existing && existing.source ? existing.source : '';
  const sourceOpts = [
    `<option value="">Eu atualizo manualmente</option>`,
    ...STATE.accounts.map((a) => `<option value="acc:${a.id}" ${source === 'acc:' + a.id ? 'selected' : ''}>Conta: ${escapeHtml(a.name)}</option>`),
    ...STATE.investments.map((i) => `<option value="inv:${i.id}" ${source === 'inv:' + i.id ? 'selected' : ''}>Investimento: ${escapeHtml(i.name)}</option>`)
  ].join('');
  const body = el(`
    <form class="stack" id="goalForm">
      <div class="field"><label>Nome da meta</label><input class="input" type="text" name="name" placeholder="Ex: Fundo de emergência" value="${existing ? escapeHtml(existing.name) : ''}" required></div>
      <div class="field"><label>Valor-alvo (Kz)</label><input class="input" type="number" inputmode="decimal" step="0.01" min="0" name="target" value="${existing ? existing.target : ''}" required></div>
      <div class="field">
        <label>De onde vem o progresso?</label>
        <select class="input" name="source" id="goalSource">${sourceOpts}</select>
      </div>
      <div class="field" id="goalCurrentField"><label>Valor já guardado (Kz)</label><input class="input" type="number" inputmode="decimal" step="0.01" min="0" name="current" value="${existing ? existing.current || 0 : 0}"></div>
      <div class="field"><label>Prazo (opcional)</label><input class="input" type="date" name="deadline" value="${existing && existing.deadline ? existing.deadline : ''}"></div>
      ${existing ? `<div class="row gap-2" id="contribRow">
          <input class="input flex-1" type="number" inputmode="decimal" step="0.01" id="contribInput" placeholder="Adicionar valor">
          <button type="button" class="btn" data-action="add-contribution" data-id="${existing.id}">Contribuir</button>
        </div>` : ''}
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Criar meta'}</button>
        ${existing ? `<button type="button" class="btn btn-danger btn-block" data-action="delete-goal" data-id="${existing.id}">Eliminar meta</button>` : ''}
      </div>
    </form>
  `);

  // Com origem automática o valor manual deixa de fazer sentido: esconde-o.
  const syncSource = () => {
    const manual = !qs('#goalSource', body).value;
    qs('#goalCurrentField', body).style.display = manual ? '' : 'none';
    const row = qs('#contribRow', body);
    if (row) row.style.display = manual ? '' : 'none';
  };
  qs('#goalSource', body).addEventListener('change', syncSource);
  syncSource();

  body.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const record = {
      id: existing ? existing.id : DB.uid(),
      name: f.name.value.trim(),
      target: parseFloat(f.target.value) || 0,
      current: parseFloat(f.current.value) || 0,
      source: f.source.value || null,
      deadline: f.deadline.value || null
    };
    await DB.put('goals', record);
    await loadState();
    closeSheet();
    render();
    showToast(existing ? 'Meta atualizada' : 'Meta criada');
  });
  if (existing) {
    qs('[data-action="add-contribution"]', body).addEventListener('click', async () => {
      const input = qs('#contribInput', body);
      const val = parseFloat(input.value);
      if (!val || val <= 0) { showToast('Indica um valor válido', 'warn'); return; }
      const g = STATE.goals.find((x) => x.id === existing.id);
      g.current = (g.current || 0) + val;
      await DB.put('goals', g);
      await loadState();
      closeSheet();
      render();
      showToast('Contribuição adicionada');
    });
  }
  openSheet(existing ? 'Editar meta' : 'Nova meta', body);
}
