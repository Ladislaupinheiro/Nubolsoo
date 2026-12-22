/* =========================================================
   features/futuro/goal-form.js — Criar e editar uma meta.
   ========================================================= */

import { COLOR_NAMES, colorVar, nextColor } from '../../core/colors.js';
import { CATEGORY_PALETTE } from '../../core/constants.js';
import { shortDate, todayISO } from '../../core/dates.js';
import { formatKz } from '../../core/format.js';
import { avgMonthlyExpense } from '../../core/goals.js';
import { uid } from '../../core/ids.js';
import { goalById, guessIcon, isoInMonths, itemColor, potById } from '../../core/savings.js';
import { STATE } from '../../core/state.js';
import { saveGoal } from '../../data/savings.js';
import { CAT_ICON_NAMES, CAT_ICON_ORDER, catIconSvg } from '../../shared/cat-icons.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { moreFieldsHtml, singleChoice } from '../../shared/form-parts.js';
import { onSubmit } from '../../shared/form.js';
import { render } from '../../shared/navigate.js';
import { closeSheet, openSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';
import { openGoal } from './open.js';

const DEADLINE_OPTS = [['', 'Sem prazo'], ['6', '6 meses'], ['12', '1 ano'], ['24', '2 anos'], ['pick', 'Escolher…']];
/**
 * Folha de meta. Enquanto não houver fundo de emergência, a opção aparece recomendada.
 * `draft` (nova meta): { name, target, deadline, emergency } já preenchidos (ex.: guardar para uma anual das Recorrentes);
 * `potId`: a aplicação que fica logo ligada a ela.
 */
export function openGoalSheet(goalId, draft = {}) {
  const existing = goalId ? goalById(goalId) : null;
  let color = existing ? itemColor(existing) : nextColor(STATE.goals.length);
  let icon = existing && existing.icon ? existing.icon : null; // null = segue o nome
  const curDeadline = existing ? existing.deadline || null : draft.deadline || null;
  const emergency = existing ? !!existing.emergency : !!draft.emergency;
  // Só há um fundo de emergência: a opção aparece se ainda não existir (ou se é esta a meta).
  const otherEmergency = STATE.goals.some((g) => g.emergency && (!existing || g.id !== existing.id));
  const avg = avgMonthlyExpense();
  const suggest = avg > 0 ? [3, 6].map((n) => [avg * n, `${n} meses · ${formatKz(avg * n)}`]) : [];

  const body = el(`
    <form class="stack" id="goalForm">
      <div class="cat-preview"><div class="cat-dot cat-dot--lg" id="goalPreview"></div></div>
      <div class="field"><label>Para quê?</label><input class="input" type="text" name="name" maxlength="30" placeholder="Ex: Viagem, Carro, Propinas" value="${existing ? escapeHtml(existing.name) : escapeHtml(draft.name || '')}" required></div>
      ${otherEmergency ? '' : `<label class="check-row"><input type="checkbox" name="emergency" ${emergency ? 'checked' : ''}> <span>É a reserva para imprevistos${existing ? '' : ' <span class="opt">· recomendado para começar</span>'}</span></label>`}
      <div class="field">
        <label>Quanto queres juntar?</label>
        <input class="input" type="number" inputmode="decimal" step="0.01" min="0" name="target" placeholder="Kz" value="${existing && existing.target ? existing.target : !existing && draft.target ? draft.target : ''}">
        ${suggest.length ? `<div class="chip-group hidden" id="goalSuggest">${suggest.map(([v, l]) => `<button type="button" class="chip" data-v="${v}">${l}</button>`).join('')}</div>` : ''}
        <span id="goalHint"></span>
      </div>
      <div class="field">
        <label>Até quando? <span class="opt">(opcional)</span></label>
        <div class="chip-group" id="goalDeadline">
          ${curDeadline ? `<button type="button" class="chip active" data-dl="keep">${shortDate(curDeadline)}</button>` : ''}
          ${DEADLINE_OPTS.map(([v, l]) => `<button type="button" class="chip${!curDeadline && v === '' ? ' active' : ''}" data-dl="${v}">${l}</button>`).join('')}
        </div>
        <input class="input hidden" type="date" name="deadline" min="${todayISO()}">
      </div>
      ${moreFieldsHtml('Ícone e cor', `
        <div class="chip-group" id="goalColors">${CATEGORY_PALETTE.map((c) => `<button type="button" class="color-swatch${c === color ? ' active' : ''}" data-color="${c}" style="background:${colorVar(c)}" aria-label="${COLOR_NAMES[c]}"></button>`).join('')}</div>
        <div class="icon-grid" id="goalIcons">${CAT_ICON_ORDER.map((k) => `<button type="button" class="icon-grid__btn" data-icon="${k}" aria-label="${CAT_ICON_NAMES[k]}">${catIconSvg(k)}</button>`).join('')}</div>`)}
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Criar meta'}</button></div>
    </form>`);
  const form = body;
  const preview = qs('#goalPreview', form);
  const grid = qs('#goalIcons', form);
  const isEm = () => !!(form.emergency && form.emergency.checked);

  const sync = () => {
    const key = icon || (isEm() ? 'piggy' : guessIcon(form.name.value));
    preview.style.setProperty('--tc', colorVar(color));
    preview.innerHTML = catIconSvg(key);
    grid.style.setProperty('--c', colorVar(color));
    qsa('.icon-grid__btn', grid).forEach((b) => b.classList.toggle('active', b.dataset.icon === key));
    const em = isEm();
    const sg = qs('#goalSuggest', form);
    if (sg) sg.classList.toggle('hidden', !em);
    qs('#goalHint', form).textContent = em
      ? (avg > 0 ? 'Costuma-se guardar 3 a 6 meses dos gastos. Fica num sítio seguro e de acesso rápido.' : 'Costuma-se guardar 3 a 6 meses dos gastos, num sítio seguro e de acesso rápido.')
      : '';
  };
  form.name.addEventListener('input', sync);
  if (form.emergency) form.emergency.addEventListener('change', () => {
    if (form.emergency.checked && !form.name.value.trim()) form.name.value = 'Reserva';
    sync();
  });
  qsa('#goalSuggest .chip', form).forEach((c) => c.addEventListener('click', () => {
    form.target.value = c.dataset.v;
    form.target.dispatchEvent(new Event('input'));
    qsa('#goalSuggest .chip', form).forEach((x) => x.classList.toggle('active', x === c));
  }));
  qsa('#goalColors .color-swatch', form).forEach((sw) => sw.addEventListener('click', () => {
    qsa('#goalColors .color-swatch', form).forEach((x) => x.classList.toggle('active', x === sw));
    color = sw.dataset.color;
    sync();
  }));
  qsa('.icon-grid__btn', grid).forEach((b) => b.addEventListener('click', () => { icon = b.dataset.icon; sync(); }));
  const getDl = singleChoice(form, '#goalDeadline .chip', 'dl', (v) => {
    form.deadline.classList.toggle('hidden', v !== 'pick');
    if (v === 'pick') form.deadline.focus();
  });
  sync();

  onSubmit(form, async () => {
    const name = form.name.value.trim();
    if (!name) { showToast('Diz para que é a meta', 'warn'); return; }
    const target = parseFloat(form.target.value) || 0;
    if (target <= 0) { showToast('Indica quanto queres juntar', 'warn'); form.target.focus(); return; }
    const dl = getDl();
    if (dl === 'pick' && !form.deadline.value) { showToast('Escolhe a data', 'warn'); return; }
    const deadline = dl === 'keep' ? curDeadline : dl === 'pick' ? form.deadline.value : dl ? isoInMonths(Number(dl)) : null;
    const record = {
      ...(existing || {}),
      id: existing ? existing.id : uid(),
      name, color, icon: icon || null, target, deadline,
      emergency: isEm(),
      createdAt: existing ? existing.createdAt : todayISO()
    };
    const pot = !existing && draft.potId ? potById(draft.potId) : null;
    await saveGoal(record, pot);
    if (existing) { closeSheet(); render(); showToast('Meta atualizada'); } else { openGoal(record.id); showToast(pot ? `Meta criada, com ${pot.name}` : 'Meta criada · toca em Guardar para começar'); }
  });

  openSheet(existing ? 'Editar meta' : 'Nova meta', body);
  if (!existing) setTimeout(() => form.name.focus(), 320);
}
