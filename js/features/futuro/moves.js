/* =========================================================
   features/futuro/moves.js — Guardar, retirar, atualizar o valor e corrigir um movimento.
   ========================================================= */

import { todayISO } from '../../core/dates.js';
import { barPct, formatKz, formatPct } from '../../core/format.js';
import { goalInfo, goalWarnings, potStats } from '../../core/goals.js';
import { r2 } from '../../core/num.js';
import { reconciledHits } from '../../core/reconciled.js';
import { goalById, goalOfPot, itemColor, itemIcon, potById, potsOfGoal } from '../../core/savings.js';
import { STATE } from '../../core/state.js';
import { deleteMove, newMove, newPotFor, putMove } from '../../data/savings.js';
import { catIconSvg } from '../../shared/cat-icons.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { accountChipsHtml, dateFieldHtml, moreFieldsHtml, noteFieldHtml, singleChoice, wireDate } from '../../shared/form-parts.js';
import { onSubmit, onTap } from '../../shared/form.js';
import { iconMoreDots, iconTrash } from '../../shared/icons.js';
import { tileHtml } from '../../shared/marks.js';
import { render } from '../../shared/navigate.js';
import { confirmReconciled, reconciledNote } from '../../shared/reconciled.js';
import { askConfirm, closeSheet, openSheet } from '../../shared/sheet.js';
import { compact } from '../../shared/text.js';
import { showToast } from '../../shared/toast.js';
import { fitAmountInput } from '../../shared/widgets.js';
import { goalPil, MOVE_COPY, signedKz } from './parts.js';

/** Conta do último movimento com conta (o hábito repete-se), ou a primeira conta. */
function lastAccountOfPots(potIds) {
  const m = STATE.savingMoves.filter((x) => potIds.includes(x.potId)).sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')))
    .find((x) => x.accountId && STATE.accounts.some((a) => a.id === x.accountId));
  return m ? m.accountId : (STATE.accounts[0] ? STATE.accounts[0].id : '');
}

/** Grava um movimento de uma aplicação (novo, ou a mudança de `old`). Devolve false se não chegou a gravar. */
async function saveMove(move, { old = null, ops = [] } = {}) {
  // Mudar o passado não pode deixar a aplicação abaixo de zero (ex.: baixar um "Guardaste" que já foi levantado).
  const after = potStats(move.potId).value - (old ? moveEffect(old) : 0) + moveEffect(move);
  if (old && after < -0.004) { showToast(`Assim a aplicação ficava com ${formatKz(after)}: já tiraste parte deste dinheiro`, 'warn'); return false; }
  const cash = !old || old.amount !== move.amount || old.date !== move.date || (old.accountId || null) !== move.accountId;
  const free = cash ? await confirmReconciled([...(old ? [{ accountId: old.accountId, date: old.date }] : []), { accountId: move.accountId, date: move.date, fresh: !old }]) : [];
  if (!free) return false;
  await putMove(move, [...free, ...ops]);
  return true;
}

/** Quanto um movimento muda o valor da aplicação. */
const moveEffect = (m) => (m.kind === 'out' ? -m.amount : m.amount);

/** Chips de valor rápido para guardar numa meta: o do mês e o que falta. */
function goalQuick(goal) {
  if (!goal) return [];
  const g = goalInfo(goal);
  const q = [];
  if (g.monthly) q.push([g.monthly, `<span class="v">${compact(g.monthly)}</span> · o do mês`]);
  if (g.remaining > 0 && g.remaining !== g.monthly) q.push([g.remaining, `O que falta · <span class="v">${compact(g.remaining)}</span>`]);
  return q;
}

/** Corpo comum de Guardar/Retirar: valor grande, chips rápidos, onde, conta, data e nota. `opts.value` já preenchido; `opts.after` = a linha "a meta fica em…". */
function moveFormHtml(isIn, quick, accId, extra, max, opts = {}) {
  return `
    <form class="stack" id="svMove">
      <div class="amount-field"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" ${max !== undefined ? `max="${max}"` : ''} name="amount" placeholder="0" ${opts.value ? `value="${opts.value}"` : ''} required aria-label="Valor em kwanzas"></div>
      ${quick.length ? `<div class="chip-group center-row" id="svQuick">${quick.map(([v, l]) => `<button type="button" class="chip" data-v="${v}">${l}</button>`).join('')}</div>` : ''}
      ${extra || ''}
      ${STATE.accounts.length ? `
      <div class="field">
        <label>${isIn ? 'Sai de' : 'Entra em'}</label>
        <div class="hscroll" id="svAcc">${accountChipsHtml(accId)}</div>
        <span>${isIn ? 'O saldo da conta desce e o dinheiro passa a estar guardado. Não conta como gasto.' : 'O dinheiro volta à conta. Não conta como entrada.'}</span>
      </div>` : ''}
      ${moreFieldsHtml('Data e nota', dateFieldHtml(todayISO()) + noteFieldHtml('', isIn ? 'Ex: parte do salário' : 'Ex: para a propina'))}
      ${opts.after || ''}
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">${isIn ? 'Guardar' : 'Retirar'}</button></div>
    </form>`;
}

function wireMoveForm(form) {
  fitAmountInput(form.amount);
  wireDate(form);
  const chips = qsa('#svQuick .chip', form);
  const syncQuick = () => chips.forEach((c) => c.classList.toggle('active', Number(form.amount.value) === Number(c.dataset.v)));
  chips.forEach((c) => c.addEventListener('click', () => { form.amount.value = c.dataset.v; form.amount.dispatchEvent(new Event('input')); }));
  form.amount.addEventListener('input', syncQuick);
  syncQuick();
  return STATE.accounts.length ? singleChoice(form, '#svAcc .chip', 'acc') : () => '';
}

const reachedToast = (goal, wasDone, amount) => {
  const nowDone = goal && goalInfo(goal).status === 'done';
  showToast(nowDone && !wasDone ? `${goal.emergency ? 'Reserva completa' : `Meta atingida: ${goal.name}`}! 🎉` : `Guardaste ${formatKz(amount)}`);
};

/** Guardar numa meta: escolhe a aplicação (ou cria "Dinheiro guardado" se ainda não houver nenhuma). Vem com o valor do mês. */
export function openGoalSaveSheet(goalId) {
  const goal = goalById(goalId);
  if (!goal) return;
  const g0 = goalInfo(goal);
  const pots = potsOfGoal(goal.id);
  const warned = new Set(goalWarnings(goal).map((w) => w.potId));
  const ok = pots.filter((p) => !warned.has(p.id));
  const lastIn = STATE.savingMoves.filter((m) => m.kind === 'in' && ok.some((p) => p.id === m.potId))
    .sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')))[0];
  const def = lastIn ? lastIn.potId : (ok[0] || pots[0] || {}).id;
  const where = pots.length
    ? `<div class="field"><label>Onde guardas?</label><div class="hscroll" id="svWhere">${pots.map((p) => `<button type="button" class="chip sv-chip2${p.id === def ? ' active' : ''}" data-where="${p.id}"><b>${escapeHtml(p.name)}</b><small class="v">${compact(potStats(p.id).value)}</small></button>`).join('')}</div></div>`
    : '<p class="t-foot center">Fica como <b>Dinheiro guardado</b> desta meta. Podes mudar o tipo depois (ex.: conta poupança).</p>';
  const after = g0.target > 0 ? `<p class="sv-after sv-c-${goalPil(goal)} hidden" id="svAfter" aria-live="polite"></p>` : '';
  const body = el(moveFormHtml(true, goalQuick(goal), lastAccountOfPots(pots.map((p) => p.id)), where, undefined, { value: g0.monthly || '', after }));
  const form = body;
  const getAcc = wireMoveForm(form);
  const getWhere = pots.length ? singleChoice(form, '#svWhere .chip', 'where') : () => '';
  // O que acontece à meta com este valor, enquanto escreves.
  const afterEl = qs('#svAfter', form);
  const syncAfter = () => {
    if (!afterEl) return;
    const v = parseFloat(form.amount.value) || 0;
    const nv = g0.value + v;
    afterEl.classList.toggle('hidden', !(v > 0));
    afterEl.innerHTML = `${catIconSvg(itemIcon(goal))}<span>${goal.emergency ? 'A reserva' : 'A meta'} fica em <b class="v">${compact(nv)}</b> · ${formatPct(barPct(nv, g0.target))}</span>`;
  };
  form.amount.addEventListener('input', syncAfter);
  syncAfter();

  onSubmit(form, async () => {
    const amount = parseFloat(form.amount.value) || 0;
    if (amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    const wasDone = goalInfo(goal).status === 'done';
    let potId = getWhere();
    const made = potId ? null : newPotFor(goal, itemColor(goal));
    if (made) potId = made.pot.id;
    if (!(await saveMove(newMove({ potId, kind: 'in', amount, date: form.date.value || todayISO(), accountId: getAcc() || null, note: form.note.value.trim() }), { ops: made ? made.ops : [] }))) return;
    closeSheet();
    render();
    reachedToast(goal, wasDone, amount);
  });
  openSheet(`<span class="sv-title sv-title--${goalPil(goal)}">${tileHtml(goal)}<span>Guardar para ${escapeHtml(goal.name)}</span></span>`, body);
  setTimeout(() => form.amount.focus(), 320);
}

export function openPotMoveSheet(potId, kind) {
  const p = potById(potId);
  if (!p) return;
  if (kind === 'value') { openValueSheet(p); return; }
  const s = potStats(p.id);
  const goal = goalOfPot(p);
  const isIn = kind === 'in';
  const quick = isIn ? goalQuick(goal) : [[s.value, 'Tudo'], [r2(s.value / 2), 'Metade']];
  const body = el(moveFormHtml(isIn, quick, lastAccountOfPots([p.id]), '', isIn ? undefined : s.value));
  const form = body;
  const getAcc = wireMoveForm(form);

  onSubmit(form, async () => {
    const amount = parseFloat(form.amount.value) || 0;
    if (amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    if (!isIn && amount > s.value + 0.001) { showToast(`Só tens ${formatKz(s.value)} nesta aplicação`, 'warn'); return; }
    const wasDone = goal && goalInfo(goal).status === 'done';
    if (!(await saveMove(newMove({ potId: p.id, kind, amount, date: form.date.value || todayISO(), accountId: getAcc() || null, note: form.note.value.trim() })))) return;
    closeSheet();
    render();
    if (isIn) reachedToast(goal, wasDone, amount); else showToast(`Retiraste ${formatKz(amount)}`);
  });
  openSheet(isIn ? `Guardar em ${escapeHtml(p.name)}` : `Retirar de ${escapeHtml(p.name)}`, body);
  setTimeout(() => form.amount.focus(), 320);
}

/** Atualizar valor: diz-se quanto vale agora (ou quanto rendeu) e regista-se a diferença como rendimento. */
function openValueSheet(p) {
  const current = potStats(p.id).value;
  let mode = 'total';
  const body = el(`
    <form class="stack" id="svValue">
      <div class="segmented" id="svValMode">
        <button type="button" data-mode="total" class="active">Quanto vale agora</button>
        <button type="button" data-mode="delta">Quanto rendeu</button>
      </div>
      <div class="amount-field income"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" name="amount" value="${current}" required aria-label="Valor em kwanzas"></div>
      <p class="t-sub center" id="svValHint"></p>
      ${moreFieldsHtml('Data e nota', dateFieldHtml(todayISO()) + noteFieldHtml('', 'Ex: juros do trimestre'))}
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Atualizar</button></div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const delta = () => {
    const v = parseFloat(form.amount.value);
    if (!Number.isFinite(v)) return 0;
    return r2(mode === 'total' ? v - current : v);
  };
  const hint = qs('#svValHint', form);
  const syncHint = () => {
    const d = delta();
    hint.innerHTML = mode === 'total'
      ? `Registado: ${formatKz(current)} · ${d === 0 ? 'sem alteração' : `<b class="${d > 0 ? 't-pos' : 't-neg'}">${d > 0 ? 'rendeu' : 'perdeu'} ${signedKz(d)}</b>`}`
      : 'Juros ou ganho recebidos dentro da aplicação. Para uma perda, toca em ±.';
  };
  // O "±" só faz falta no "quanto rendeu" (uma perda); quanto vale nunca é negativo.
  const syncSign = () => { const s = qs('.sign-btn', form); if (s) s.classList.toggle('hidden', mode === 'total'); };
  syncSign();
  qsa('#svValMode button', form).forEach((b) => b.addEventListener('click', () => {
    mode = b.dataset.mode;
    syncSign();
    qsa('#svValMode button', form).forEach((x) => x.classList.toggle('active', x === b));
    form.amount.value = mode === 'total' ? current : '';
    form.amount.dispatchEvent(new Event('input'));
    form.amount.focus();
  }));
  form.amount.addEventListener('input', syncHint);
  syncHint();

  onSubmit(form, async () => {
    const d = delta();
    if (d === 0) { showToast('O valor não mudou', 'warn'); return; }
    if (current + d < 0) { showToast('O valor não pode ficar negativo', 'warn'); return; }
    await saveMove(newMove({ potId: p.id, kind: 'value', amount: d, date: form.date.value || todayISO(), accountId: null, note: form.note.value.trim() }));
    closeSheet();
    render();
    showToast(d > 0 ? `Rendeu ${formatKz(d)}` : `Desvalorizou ${formatKz(-d)}`);
  });
  openSheet('Atualizar valor', body);
  setTimeout(() => { form.amount.focus(); form.amount.select(); }, 320);
}

export function openPotMoveEditSheet(moveId) {
  const m = STATE.savingMoves.find((x) => x.id === moveId);
  if (!m) return;
  const p = potById(m.potId);
  const isValue = m.kind === 'value';
  const label = isValue ? (m.amount >= 0 ? 'Rendimento' : 'Desvalorização') : MOVE_COPY[m.kind].title;
  const body = el(`
    <form class="stack" id="svMoveEdit">
      <div class="more-menu sv-menu hidden" id="svMoveMenu"><button type="button" class="more-menu__item" id="svMoveDel" data-del>${iconTrash}Apagar movimento</button></div>
      <p class="t-sub center">${label}${p ? ` · ${escapeHtml(p.name)}` : ''}</p>
      <div class="amount-field"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" ${isValue ? '' : 'min="0"'} name="amount" value="${m.amount}" required aria-label="Valor em kwanzas"></div>
      ${isValue ? '<p class="t-foot center">Valor negativo = perda.</p>' : ''}
      ${!isValue && STATE.accounts.length ? `<div class="field"><label>Conta</label><div class="hscroll" id="svAcc">${accountChipsHtml(m.accountId || '')}</div></div>` : ''}
      ${dateFieldHtml(m.date)}
      ${noteFieldHtml(m.note || '')}
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">Guardar</button>
      </div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const getAcc = !isValue && STATE.accounts.length ? singleChoice(form, '#svAcc .chip', 'acc') : () => m.accountId || '';
  onSubmit(form, async () => {
    const amount = parseFloat(form.amount.value);
    if (!Number.isFinite(amount) || amount === 0 || (!isValue && amount < 0)) { showToast('Indica o valor', 'warn'); return; }
    if (!(await saveMove({ ...m, amount, date: form.date.value || m.date, accountId: isValue ? null : getAcc() || null, note: form.note.value.trim() }, { old: m }))) return;
    closeSheet();
    render();
    showToast('Movimento atualizado');
  });
  onTap(qs('#svMoveDel', form), async () => {
    const after = potStats(m.potId).value - moveEffect(m);
    if (after < -0.004) { showToast(`Sem este movimento a aplicação ficava com ${formatKz(after)}: já tiraste parte deste dinheiro`, 'warn'); return; }
    const hit = reconciledHits([{ accountId: m.accountId, date: m.date }]);
    if (!(await askConfirm(`Apagar “${label} ${formatKz(Math.abs(m.amount))}”?`, 'Apagar', true, `${m.accountId ? 'O saldo da conta volta ao que era. ' : ''}${reconciledNote(hit).trim()}`.trim()))) return;
    await deleteMove(m, hit);
    closeSheet();
    render();
    showToast('Movimento apagado');
  });
  // Apagar não fica à vista: está no ⋮ do topo da folha.
  openSheet('Movimento', body, { head: `<button type="button" class="sheet__more" id="svMoveMore" aria-label="Mais opções" aria-expanded="false" aria-controls="svMoveMenu">${iconMoreDots}</button>` });
  const moreBtn = document.getElementById('svMoveMore');
  if (moreBtn) moreBtn.addEventListener('click', () => {
    const menu = qs('#svMoveMenu', form);
    const show = menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !show);
    moreBtn.setAttribute('aria-expanded', String(show));
  });
}
