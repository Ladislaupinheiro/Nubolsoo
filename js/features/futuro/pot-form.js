/* =========================================================
   features/futuro/pot-form.js — Criar e editar uma aplicação.
   ========================================================= */

import { accountById, ownBalance } from '../../core/balances.js';
import { COLOR_NAMES, colorVar, nextColor } from '../../core/colors.js';
import { CATEGORY_PALETTE } from '../../core/constants.js';
import { todayISO } from '../../core/dates.js';
import { formatKz } from '../../core/format.js';
import { uid } from '../../core/ids.js';
import { defaultPillar, guessIcon, INVEST_TYPES, investType, itemColor, potById, potMovesValue } from '../../core/savings.js';
import { STATE } from '../../core/state.js';
import { savePot } from '../../data/savings.js';
import { CAT_ICON_NAMES, CAT_ICON_ORDER, catIconSvg } from '../../shared/cat-icons.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { accountChipsHtml, moreFieldsHtml, singleChoice } from '../../shared/form-parts.js';
import { onSubmit } from '../../shared/form.js';
import { accountDotHtml } from '../../shared/marks.js';
import { render } from '../../shared/navigate.js';
import { closeSheet, openSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';
import { openGoal, openPot } from './open.js';
import { toastIfWarned } from './parts.js';

/** Chips de meta (Sem meta + metas). */
const goalChipsHtml = (activeId) => `
  <button type="button" class="chip${!activeId ? ' active' : ''}" data-goal="">Sem meta</button>
  ${STATE.goals.map((g) => `<button type="button" class="chip${g.id === activeId ? ' active' : ''}" data-goal="${g.id}">${escapeHtml(g.name)}</button>`).join('')}`;

/** Folha de aplicação. `presetGoal`: ao criar a partir de uma meta, já vem ligada a ela. */
export function openPotSheet(potId, presetGoal) {
  const existing = potId ? potById(potId) : null;
  let color = existing ? itemColor(existing) : nextColor(STATE.savings.length + 1);
  let icon = existing && existing.icon ? existing.icon : null;
  let type = existing ? existing.invest || 'cash' : 'cash';
  const goalId0 = existing ? existing.goalId || '' : presetGoal || '';
  const fromGoal = !existing && !!presetGoal; // vindo da meta: a meta já está escolhida, só falta dizer onde
  // Numa conta tua: qualquer conta que ainda não guarde outra aplicação.
  const holdable = STATE.accounts.filter((a) => !STATE.savings.some((p) => p.holdIn === a.id && (!existing || p.id !== existing.id)));
  let hold = existing && existing.holdIn && holdable.some((a) => a.id === existing.holdIn) ? existing.holdIn : '';
  let where = hold ? 'acc' : 'out';

  const body = el(`
    <form class="stack" id="svForm">
      <div class="cat-preview"><div class="cat-dot cat-dot--lg" id="svPreview"></div></div>
      ${holdable.length ? `<div class="field">
        <label>Onde está o dinheiro?</label>
        <div class="segmented" id="svWhere" role="group" aria-label="Onde está o dinheiro">
          <button type="button" data-where="acc" aria-pressed="${where === 'acc'}" class="${where === 'acc' ? 'active' : ''}">Numa conta tua</button>
          <button type="button" data-where="out" aria-pressed="${where === 'out'}" class="${where === 'out' ? 'active' : ''}">Noutro sítio</button>
        </div>
        <div class="stack-sm${where === 'acc' ? '' : ' hidden'}" id="svHoldBox">
          <div class="hscroll" id="svHold">${holdable.map((a) => `<button type="button" class="chip${a.id === hold ? ' active' : ''}" data-hold="${a.id}" aria-pressed="${a.id === hold}">${accountDotHtml(a)}${escapeHtml(a.name)}</button>`).join('')}</div>
          <p class="sv-note" id="svHoldHint"></p>
        </div>
      </div>` : ''}
      <div class="field">
        <label id="svTypeL">${fromGoal || where === 'acc' ? 'Tipo' : holdable.length ? 'Que tipo?' : 'Onde está o dinheiro?'}</label>
        <div class="hscroll" id="svType">${INVEST_TYPES.map((t) => `<button type="button" class="chip${t.key === type ? ' active' : ''}" data-type="${t.key}">${catIconSvg(t.icon)}${t.label}</button>`).join('')}</div>
        <span id="svTypeHint"></span>
      </div>
      <div class="field"><label>Nome</label><input class="input" type="text" name="name" maxlength="30" placeholder="Ex: Depósito BAI, Poupança BFA" value="${existing ? escapeHtml(existing.name) : ''}" required></div>
      <div class="grid-2" id="svYield">
        <div class="field"><label>Taxa anual <span class="opt">(%)</span></label><input class="input" type="number" inputmode="decimal" step="0.01" min="0" name="rate" placeholder="Ex: 12" value="${existing && existing.rate ? existing.rate : ''}"></div>
        <div class="field"><label>Vencimento <span class="opt">(opc.)</span></label><input class="input" type="date" name="maturity" value="${existing && existing.maturity ? existing.maturity : ''}"></div>
      </div>
      ${STATE.goals.length && !fromGoal ? `
      <div class="field">
        <label>Para que meta?</label>
        <div class="hscroll" id="svGoal">${goalChipsHtml(goalId0)}</div>
      </div>` : ''}
      <div class="field" id="svPillarF">
        <label>Para quê?</label>
        <div class="chip-group" id="svPillar">
          <button type="button" class="chip" data-pillar="saving">Guardar (Poupança)</button>
          <button type="button" class="chip" data-pillar="invest">Pôr a render (Investimento)</button>
        </div>
        <span id="svPillarHint"></span>
      </div>
      ${existing ? '' : `
      <div class="field" id="svOpenF">
        <label>Já tens algum valor aqui? <span class="opt">(opcional)</span></label>
        <input class="input" type="number" inputmode="decimal" step="0.01" min="0" name="opening" placeholder="Kz 0">
        <div class="stack-sm hidden" id="svOpenFrom">
          <div class="hscroll" id="svAcc">${accountChipsHtml('', 'Fora das contas')}</div>
          <span>Se este dinheiro ainda está numa conta do app, escolhe-a: o saldo dela desce o mesmo valor.</span>
        </div>
      </div>`}
      ${moreFieldsHtml('Ícone e cor', `
        <div class="chip-group" id="svColors">${CATEGORY_PALETTE.map((c) => `<button type="button" class="color-swatch${c === color ? ' active' : ''}" data-color="${c}" style="background:${colorVar(c)}" aria-label="${COLOR_NAMES[c]}"></button>`).join('')}</div>
        <div class="icon-grid" id="svIcons">${CAT_ICON_ORDER.map((k) => `<button type="button" class="icon-grid__btn" data-icon="${k}" aria-label="${CAT_ICON_NAMES[k]}">${catIconSvg(k)}</button>`).join('')}</div>`)}
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : fromGoal ? 'Guardar' : 'Criar aplicação'}</button></div>
    </form>`);
  const form = body;
  const preview = qs('#svPreview', form);
  const grid = qs('#svIcons', form);
  const TYPE_HINT = {
    cash: 'Dinheiro posto de parte, sem rendimento: em casa ou numa conta à parte.',
    poupanca: 'Rende pouco, mas podes levantar quando precisares.',
    dp: 'Rende mais, mas o dinheiro fica preso até ao vencimento.',
    ot: 'Títulos do Estado: rendimento fixo até ao vencimento.',
    fundo: 'O valor oscila. Atualiza-o de vez em quando.',
    acoes: 'O valor sobe e desce: só para prazos longos.',
    cripto: 'Muito volátil: só para prazos longos e dinheiro que podes perder.',
    imovel: 'Não se transforma em dinheiro depressa.',
    outro: ''
  };

  const sync = () => {
    const key = icon || guessIcon(form.name.value, type !== 'cash' ? type : null);
    preview.style.setProperty('--tc', colorVar(color));
    preview.innerHTML = catIconSvg(key);
    grid.style.setProperty('--c', colorVar(color));
    qsa('.icon-grid__btn', grid).forEach((b) => b.classList.toggle('active', b.dataset.icon === key));
    qs('#svYield', form).classList.toggle('hidden', !investType(type).yields);
    qs('#svTypeHint', form).textContent = TYPE_HINT[type] || '';
  };
  form.name.addEventListener('input', sync);
  qsa('#svColors .color-swatch', form).forEach((sw) => sw.addEventListener('click', () => {
    qsa('#svColors .color-swatch', form).forEach((x) => x.classList.toggle('active', x === sw));
    color = sw.dataset.color;
    sync();
  }));
  qsa('.icon-grid__btn', grid).forEach((b) => b.addEventListener('click', () => { icon = b.dataset.icon; sync(); }));
  // Para quê? Só sem meta (com meta, a meta decide: Reserva ou Poupança). Sem escolha tua, segue o produto.
  let pillar = existing && existing.pillar ? existing.pillar : '';
  const syncPillar = () => {
    const free = !getGoal();
    qs('#svPillarF', form).classList.toggle('hidden', !free);
    const k = pillar || defaultPillar(type);
    qsa('#svPillar .chip', form).forEach((c) => c.classList.toggle('active', c.dataset.pillar === k));
    qs('#svPillarHint', form).textContent = k === 'invest' ? 'Conta no Investimento: quanto puseste e quanto rendeu.' : 'Conta na Poupança, como dinheiro guardado sem destino.';
  };
  qsa('#svPillar .chip', form).forEach((c) => c.addEventListener('click', () => { pillar = c.dataset.pillar; syncPillar(); }));
  singleChoice(form, '#svType .chip', 'type', (v) => { type = v; sync(); syncPillar(); });
  // Numa conta tua: o valor passa a ser o saldo dessa conta, e ela sai do dinheiro disponível.
  const syncHold = () => {
    const box = qs('#svHoldBox', form);
    if (!box) return;
    box.classList.toggle('hidden', where !== 'acc');
    qsa('#svWhere button', form).forEach((b) => { b.classList.toggle('active', b.dataset.where === where); b.setAttribute('aria-pressed', b.dataset.where === where); });
    qsa('#svHold .chip', form).forEach((c) => { c.classList.toggle('active', c.dataset.hold === hold); c.setAttribute('aria-pressed', c.dataset.hold === hold); });
    qs('#svTypeL', form).textContent = fromGoal || where === 'acc' ? 'Tipo' : 'Que tipo?';
    const open = qs('#svOpenF', form);
    if (open) open.classList.toggle('hidden', where === 'acc');
    const acc = where === 'acc' && hold ? accountById(hold) : null;
    const nm = form.name.value.trim() || 'Esta aplicação';
    qs('#svHoldHint', form).innerHTML = acc
      ? `<span><b>${escapeHtml(nm)}</b> passa a valer o saldo de <b>${escapeHtml(acc.name)}</b>: ${formatKz(ownBalance(acc.id) + (existing ? potMovesValue(existing.id) : 0))} hoje. ${escapeHtml(acc.name)} deixa de contar no dinheiro disponível e continua no teu património. Passar dinheiro para lá conta como guardar, não como gasto.</span>`
      : '<span>Escolhe a conta onde está o dinheiro.</span>';
  };
  qsa('#svWhere button', form).forEach((b) => b.addEventListener('click', () => { where = b.dataset.where; syncHold(); }));
  qsa('#svHold .chip', form).forEach((c) => c.addEventListener('click', () => { hold = c.dataset.hold; if (!form.name.value.trim() && !existing) form.name.value = accountById(hold).name; syncHold(); sync(); }));
  form.name.addEventListener('input', syncHold);
  syncHold();
  const getGoal = fromGoal ? () => presetGoal : STATE.goals.length ? singleChoice(form, '#svGoal .chip', 'goal', () => syncPillar()) : () => '';
  syncPillar();
  let getAcc = () => '';
  if (!existing) {
    getAcc = singleChoice(form, '#svAcc .chip', 'acc');
    form.opening.addEventListener('input', () => qs('#svOpenFrom', form).classList.toggle('hidden', !(parseFloat(form.opening.value) > 0)));
  }
  sync();

  onSubmit(form, async () => {
    const name = form.name.value.trim();
    if (!name) { showToast('Dá um nome à aplicação', 'warn'); return; }
    const yields = investType(type).yields;
    const record = {
      id: existing ? existing.id : uid(),
      name, color, icon: icon || null,
      invest: type,
      rate: yields ? parseFloat(form.rate.value) || null : null,
      maturity: yields ? form.maturity.value || null : null,
      goalId: getGoal() || null,
      pillar: getGoal() ? null : pillar || null,
      createdAt: existing ? existing.createdAt : todayISO()
    };
    if (where === 'acc') {
      if (!hold) { showToast('Escolhe a conta onde está o dinheiro', 'warn'); return; }
      record.holdIn = hold;
    }
    const opening = existing || where === 'acc' ? 0 : parseFloat(form.opening.value) || 0;
    await savePot(record, opening, getAcc() || null);
    if (existing) { closeSheet(); render(); showToast('Aplicação atualizada'); }
    else if (presetGoal && record.goalId === presetGoal) { openGoal(presetGoal); showToast(`${record.name} ligada à meta`); }
    else { openPot(record.id); showToast('Aplicação criada'); }
    toastIfWarned(record);
  });

  openSheet(existing ? 'Editar aplicação' : presetGoal ? 'Onde está o dinheiro?' : 'Nova aplicação', body);
}
