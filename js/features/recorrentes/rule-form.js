/* =========================================================
   features/recorrentes/rule-form.js — Formulário de recorrente (renda, internet, salário, assinaturas).
   A listagem vive em Movimentos › Recorrentes (recorrentes/list.js). Apagar fica no ⋮ da folha.
   ========================================================= */

import { dailyAccounts } from '../../core/balances.js';
import { catList, withOwnCat } from '../../core/categories.js';
import { MONTH_NAMES, todayISO } from '../../core/dates.js';
import { formatNum } from '../../core/format.js';
import { uid } from '../../core/ids.js';
import {
  autoPostedText, firstIndexFrom, FREQUENCY_LABELS, isAuto, movedDates, paused, resumed, settlePlan, usualAmount
} from '../../core/recurring.js';
import { STATE } from '../../core/state.js';
import { suggestCategory } from '../../core/suggest.js';
import { linkTx, processRecurring, saveRule, settleOccurrence } from '../../data/recurring.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { catOrder, dateFieldHtml, limitChips, moreFieldsHtml, wireDate } from '../../shared/form-parts.js';
import { onSubmit, onTap } from '../../shared/form.js';
import { iconMoreDots, iconTrash } from '../../shared/icons.js';
import { accountDotHtml } from '../../shared/marks.js';
import { render } from '../../shared/navigate.js';
import { confirmReconciled } from '../../shared/reconciled.js';
import { closeSheet, openSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';
import { catDotHtml, fitAmountInput } from '../../shared/widgets.js';

const WEEKDAY = ['ao domingo', 'à segunda', 'à terça', 'à quarta', 'à quinta', 'à sexta', 'ao sábado'];

/** "Depois, todos os meses no dia 12." — o que a primeira data e a frequência querem dizer, em palavras. */
function firstTimeText(startISO, freq) {
  if (!startISO) return '';
  const [y, m, day] = startISO.split('-').map(Number);
  if (freq === 'weekly') return `Depois, todas as semanas ${WEEKDAY[new Date(y, m - 1, day).getDay()]}.`;
  if (freq === 'yearly') return `Depois, todos os anos a ${day} de ${MONTH_NAMES[m - 1].toLowerCase()}.`;
  return `Depois, todos os meses no dia ${day}${day > 28 ? ' (ou no último dia, nos meses mais curtos)' : ''}.`;
}

export function openRecurringFormSheet(existing, forcedType, draft) {
  const type = forcedType || (existing ? existing.type : 'expense');
  const income = type === 'income';
  const cats = withOwnCat(catList(type), existing && existing.type === type ? existing.category : '', type);
  const d = draft || {};
  const freq = d.frequency || (existing ? existing.frequency : 'monthly');
  const accId = d.accountId || (existing ? existing.accountId : (dailyAccounts()[0] || STATE.accounts[0]).id);
  // Por omissão nada é automático: marcas "Paguei" / "Recebi" quando acontece. Automático só se o escolheres.
  const auto = d.auto !== undefined ? d.auto : (existing ? isAuto(existing) : false);
  const variable = d.variable !== undefined ? d.variable : !!(existing && existing.variable);
  const nameVal = d.description !== undefined ? d.description : (existing ? existing.description || '' : '');
  // Categoria: a da regra (ao editar) → a sugerida pelo nome → a primeira.
  const suggested = !existing && nameVal.trim() ? suggestCategory(nameVal, type) : null;
  const activeCat = d.category && cats.some((c) => c.name === d.category) ? d.category
    : existing && existing.type === type ? existing.category
      : suggested || (cats[0] && cats[0].name);
  const startVal = d.start || (existing ? existing.startDate : todayISO());
  const endVal = d.end !== undefined ? d.end : (existing && existing.endDate ? existing.endDate : '');

  const more = `
      <div class="field">
        <label>Repete</label>
        <div class="chip-group" id="recFreqChips">
          ${Object.entries(FREQUENCY_LABELS).map(([k, v]) => `<button type="button" class="chip ${k === freq ? 'active' : ''}" data-freq="${k}">${v}</button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label>Como registar</label>
        <div class="segmented" id="recModeSeg">
          <button type="button" class="${!auto ? 'active neutral' : ''}" data-auto="0">${income ? 'Marco quando entrar' : 'Marco quando pagar'}</button>
          <button type="button" class="${auto ? 'active neutral' : ''}" data-auto="1">Automático</button>
        </div>
        <p class="t-foot" id="recModeHint"></p>
        <label class="check-row"><input type="checkbox" name="variable" ${variable ? 'checked' : ''}> O valor varia <span class="opt">(confirmo o valor ao marcar)</span></label>
      </div>
      ${dailyAccounts(accId).length > 1 ? `<div class="field"><label>Conta</label><div class="hscroll" id="recAccChips">${dailyAccounts(accId).map((a) => `<button type="button" class="chip${a.id === accId ? ' active' : ''}" data-acc="${a.id}">${accountDotHtml(a)}${escapeHtml(a.name)}</button>`).join('')}</div></div>` : ''}
      <div class="field"><label>Termina em <span class="opt">(opcional)</span></label><input class="input" type="date" name="end" value="${endVal}"></div>
      ${existing ? `<label class="check-row"><input type="checkbox" name="active" ${existing.active !== false ? 'checked' : ''}> Ativa</label>` : ''}`;

  const body = el(`
    <form class="stack" id="recForm">
      ${existing ? `<div class="rc-menu more-menu hidden" id="recMenu"><button type="button" class="more-menu__item" data-action="delete-recurring" data-id="${existing.id}">${iconTrash}Apagar recorrente</button></div>` : ''}
      <div class="segmented" id="recTypeSeg">
        <button type="button" class="${!income ? 'active expense' : ''}" data-type="expense">Saída</button>
        <button type="button" class="${income ? 'active income' : ''}" data-type="income">Entrada</button>
      </div>
      <div class="amount-field ${type}">
        <span class="cur">Kz</span>
        <input type="number" inputmode="decimal" step="0.01" min="0" name="amount" placeholder="0" value="${d.amount !== undefined ? d.amount : (existing ? existing.amount : '')}" required aria-label="Valor em kwanzas">
      </div>
      <div class="field"><label>Nome</label><input class="input" type="text" name="description" placeholder="Ex: Renda, Internet, Salário, Netflix" value="${escapeHtml(nameVal)}" required autocomplete="off"></div>
      <div class="field">
        <label>Categoria <span class="cat-why" id="recCatWhy">${suggested ? '· pelo nome' : ''}</span></label>
        <div class="chip-group" id="recCatChips">
          ${catOrder(cats, type, [activeCat]).map((c) => `<button type="button" class="chip ${c.name === activeCat ? 'active' : ''}" data-cat="${escapeHtml(c.name)}">${catDotHtml(c.name, type)}${escapeHtml(c.name)}</button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label>Primeira vez</label>
        <input class="input" type="date" name="start" value="${startVal}" required>
        <span class="rec-when" id="recWhen"></span>
      </div>
      ${moreFieldsHtml('Mais detalhes<span class="rec-sum" id="recSum"></span>', more)}
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Adicionar'}</button>
      </div>
    </form>
  `);

  const form = body;
  const hint = () => {
    const isAutoNow = qs('#recModeSeg button.active', body).dataset.auto === '1';
    qs('#recModeHint', body).textContent = isAutoNow
      ? 'O movimento é criado sozinho na data, e o app avisa-te quando o fizer.'
      : `Aparece em Recorrentes como “por ${income ? 'receber' : 'pagar'}” e só vira movimento quando tocares em ${income ? 'Recebi' : 'Paguei'}. Sem digitar nada.`;
  };
  // Resumo das opções escondidas, sempre à vista: nada fica decidido sem se ver.
  const summary = () => {
    const f = qs('#recFreqChips .chip.active', body).dataset.freq;
    const isAutoNow = qs('#recModeSeg button.active', body).dataset.auto === '1';
    const accChip = qs('#recAccChips .chip.active', body);
    const bits = [
      FREQUENCY_LABELS[f],
      isAutoNow ? 'automática' : (income ? 'marcas quando entrar' : 'marcas quando pagar'),
      form.variable.checked ? 'valor varia' : '',
      accChip ? accChip.textContent.trim() : '',
      form.end.value ? `até ${form.end.value.split('-').reverse().join('/')}` : '',
      form.active && !form.active.checked ? 'pausada' : ''
    ].filter(Boolean);
    qs('#recSum', body).textContent = bits.join(' · ');
    qs('#recWhen', body).textContent = firstTimeText(form.start.value, f);
  };
  hint();

  fitAmountInput(form.amount);
  limitChips(qs('#recCatChips', body), 'Outra…');

  ['#recModeSeg button', '#recCatChips .chip', '#recFreqChips .chip', '#recAccChips .chip'].forEach((sel) => {
    qsa(sel, body).forEach((item) => item.addEventListener('click', () => {
      qsa(sel, body).forEach((c) => c.classList.remove('active', 'neutral'));
      item.classList.add('active');
      if (sel.startsWith('#recMode')) { item.classList.add('neutral'); hint(); }
    }));
  });

  // Escrever o nome escolhe a categoria, até tocares numa.
  const why = qs('#recCatWhy', body);
  let picked = !!existing;
  qsa('#recCatChips .chip', body).forEach((chip) => chip.addEventListener('click', () => { picked = true; why.textContent = ''; }));
  form.description.addEventListener('input', () => {
    if (picked) return;
    const s = suggestCategory(form.description.value, type);
    const chip = s && qsa('#recCatChips .chip', body).find((c) => c.dataset.cat === s);
    if (!chip) return;
    chip.classList.remove('hidden');
    qsa('#recCatChips .chip', body).forEach((c) => c.classList.toggle('active', c === chip));
    why.textContent = '· pelo nome';
    chip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  body.addEventListener('click', (e) => { if (e.target.closest('#recFreqChips, #recModeSeg, #recAccChips')) summary(); });
  body.addEventListener('change', summary);
  summary();

  const collect = () => ({
    amount: form.amount.value, description: form.description.value, start: form.start.value, end: form.end.value,
    auto: qs('#recModeSeg button.active', body).dataset.auto === '1',
    variable: form.variable.checked,
    frequency: qs('#recFreqChips .chip.active', body).dataset.freq,
    accountId: qs('#recAccChips .chip.active', body) ? qs('#recAccChips .chip.active', body).dataset.acc : accId
  });
  qsa('#recTypeSeg button', body).forEach((btn) => btn.addEventListener('click', () => {
    if (btn.dataset.type === type) return;
    const draftNow = collect();
    closeSheet();
    openRecurringFormSheet(existing, btn.dataset.type, draftNow);
  }));

  onSubmit(body, async () => {
    const f = body;
    const amount = parseFloat(f.amount.value);
    if (!amount || amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    if (f.end.value && f.end.value < f.start.value) { showToast('A data final é anterior ao início', 'warn'); return; }
    const chip = qs('#recCatChips .chip.active', body);
    const c = collect();
    const today = todayISO();
    let record = {
      ...(existing || {}),
      id: existing ? existing.id : uid(),
      type,
      category: chip ? chip.dataset.cat : (cats[0] ? cats[0].name : 'Outros'),
      amount,
      description: f.description.value.trim(),
      frequency: c.frequency,
      accountId: c.accountId,
      startDate: f.start.value,
      endDate: f.end.value || null,
      autoPost: c.auto,
      variable: f.variable.checked
    };
    const ops = [];
    if (!existing) {
      // Uma automática começa neste mês: o que é de antes já está no saldo com que começaste.
      Object.assign(record, { active: true, createdAt: today, nextIndex: firstIndexFrom(record, `${today.slice(0, 7)}-01`) });
    } else {
      if (existing.category !== record.category || existing.type !== record.type) delete record.sub;
      const moved = existing.startDate !== record.startDate || existing.frequency !== record.frequency;
      if (moved) {
        // Mudar o dia ou o ritmo: o que já estava pago continua pago, na data nova do mesmo período.
        const to = movedDates(existing, record);
        ops.push(...to.ops);
        record.skipped = to.skipped;
      }
      // As datas mudaram, ou só agora é automática: regista a partir de hoje, sem repor as vezes que já passaram.
      if (moved || isAuto(record) !== isAuto(existing)) record.nextIndex = firstIndexFrom(record, today);
      const was = existing.active !== false, on = f.active.checked;
      if (was !== on) record = on ? resumed(record, today) : paused(record, today);
    }
    await saveRule(record, ops);
    const created = await processRecurring();
    closeSheet();
    render();
    showToast(created.length ? autoPostedText(created) : (existing ? 'Recorrente atualizada' : 'Recorrente adicionada'));
  });

  // Apagar não fica à vista: o ⋮ do topo mostra-o (e pede para manter o dedo, em actions.js).
  openSheet(existing ? 'Editar recorrente' : 'Nova recorrente', body, existing ? { head: `<button type="button" class="sheet__more" id="recMoreBtn" aria-label="Mais opções" aria-expanded="false" aria-controls="recMenu">${iconMoreDots}</button>` } : {});
  const moreBtn = existing && document.getElementById('recMoreBtn');
  if (moreBtn) moreBtn.addEventListener('click', () => {
    const menu = qs('#recMenu', body);
    const show = menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !show);
    moreBtn.setAttribute('aria-expanded', String(show));
    if (show) menu.scrollIntoView({ block: 'nearest' });
  });
}

/** Confirma o valor e o dia de uma ocorrência antes de a marcar (o valor varia, ou a data prevista já passou). */
export function openSettleOccurrenceSheet(rule, date) {
  const income = rule.type === 'income';
  const late = date < todayISO();
  const plan = settlePlan(rule, date);
  const planned = late ? [[date, `Dia ${Number(date.slice(8, 10))}, previsto`]] : [];
  const body = el(`
    <form class="stack">
      <div class="field">
        <label>${income ? 'Valor recebido' : 'Valor pago'} <span class="opt">(${escapeHtml(rule.description || rule.category)})</span></label>
        <input class="input amount-input" name="amount" type="number" inputmode="decimal" step="0.01" min="0" value="${usualAmount(rule)}" required>
      </div>
      ${dateFieldHtml(plan.date, planned)}
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${income ? 'Recebi' : 'Paguei'}</button>
      </div>
    </form>
  `);
  wireDate(body);
  onSubmit(body, async () => {
    const amount = parseFloat(body.amount.value);
    if (!amount || amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    const on = body.date.value || plan.date;
    const ops = await confirmReconciled([{ accountId: plan.accountId, date: on, fresh: true }]);
    if (!ops) return;
    await settleOccurrence(rule.id, date, amount, ops, on);
    closeSheet();
    render();
    showToast(income ? 'Recebido e registado' : 'Pago e registado');
  });
  openSheet(`${late ? 'Quando' : 'Quanto'} ${income ? 'recebeste' : 'pagaste'}?`, body);
  if (!late || rule.variable) setTimeout(() => { body.amount.focus(); body.amount.select(); }, 60);
}

/**
 * Antes de marcar uma ocorrência: já registaste esse movimento à mão (candidateTx)? "Sim, é este" liga-o
 * (nada conta a dobrar); "Não" segue o caminho normal (`settle`).
 */
export function openLinkSheet(rule, date, tx, settle) {
  const income = rule.type === 'income';
  const d = `${Number(tx.date.slice(8, 10))} ${MONTH_NAMES[Number(tx.date.slice(5, 7)) - 1].slice(0, 3).toLowerCase()}`;
  const body = el(`
    <div class="stack">
      <p class="card__b">Já registaste um movimento que parece ser este. Se for, ligo-o à recorrente em vez de registar outro.</p>
      <div class="rc-found">
        ${catDotHtml(tx.category, tx.type)}
        <span class="rc-found__t"><b>${escapeHtml(tx.description || tx.category)}</b><small>${escapeHtml(tx.category)} · ${d}</small></span>
        <b class="rc-found__v v">${income ? '+' : '−'}${formatNum(tx.amount)}</b>
      </div>
      <div class="sheet-actions">
        <button type="button" class="btn btn-accent btn-block" data-link="yes">Sim, é este</button>
        <button type="button" class="btn btn-block" data-link="no">Não, ${income ? 'recebi' : 'paguei'} outro</button>
      </div>
    </div>`);
  onTap(qs('[data-link="yes"]', body), async () => {
    await linkTx(tx, rule, date);
    closeSheet();
    render();
    showToast(`Ligado: ${rule.description || rule.category} ${income ? 'recebido' : 'pago'}`);
  });
  onTap(qs('[data-link="no"]', body), async () => { closeSheet(); await settle(); });
  openSheet('Já registaste isto?', body);
}
