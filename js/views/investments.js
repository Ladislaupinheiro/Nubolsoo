/* =========================================================
   views/investments.js — Investimentos com movimentos:
   o valor de cada ativo = valor inicial + aportes − resgates ± rendimento.
   Aportes e resgates podem sair de / entrar numa conta, por isso o saldo das contas fica certo.
   ========================================================= */

import { INVESTMENT_TYPES } from '../core/constants.js';
import { el, escapeHtml, qs } from '../core/dom.js';
import { investmentMoveDelta, investmentValue, totalInvestments } from '../core/finance-selectors.js';
import { formatKz, todayISO } from '../core/format.js';
import { STATE, loadState } from '../core/state.js';
import { render } from '../router.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { catDotHtml, emptyArtHtml } from '../ui/widgets.js';

const KIND_LABEL = { aporte: 'Aporte', resgate: 'Resgate', rendimento: 'Rendimento' };
const fmtDate = (iso) => iso.split('-').reverse().join('/');

/** Total aportado − resgatado e ganho acumulado, para mostrar "quanto rendeu". */
function investmentStats(inv) {
  const moves = inv.moves || [];
  const contributed = (inv.openingValue || 0) + moves.filter((m) => m.kind === 'aporte').reduce((s, m) => s + m.amount, 0) - moves.filter((m) => m.kind === 'resgate').reduce((s, m) => s + m.amount, 0);
  const gain = moves.filter((m) => m.kind === 'rendimento').reduce((s, m) => s + m.amount, 0);
  return { contributed, gain };
}

const signed = (v) => `${v >= 0 ? '+' : '−'}${formatKz(Math.abs(v))}`;

export function renderInvestments(main) {
  const wrap = el(`<div class="stack"></div>`);
  main.appendChild(wrap);
  const totalGain = STATE.investments.reduce((s, i) => s + investmentStats(i).gain, 0);
  wrap.appendChild(el(`
    <div class="stat">
      <div class="label">Total investido</div>
      <div class="value">${formatKz(totalInvestments())}</div>
      ${totalGain !== 0 ? `<div class="t-foot ${totalGain > 0 ? 't-pos' : 't-neg'}">${signed(totalGain)} de rendimento registado</div>` : ''}
    </div>`));

  if (STATE.investments.length > 1) {
    const byType = {};
    STATE.investments.forEach((i) => { byType[i.type] = (byType[i.type] || 0) + investmentValue(i); });
    const colors = ['#c9a227', '#4fa37b', '#7a8fa6', '#c0563e', '#8b6dae', '#5ea8a0'];
    const donutData = Object.entries(byType).filter(([, v]) => v > 0).map(([label, value], idx) => ({ label, value, color: colors[idx % colors.length] }));
    if (donutData.length > 1) {
      const donutCard = el(`<div class="card"><p class="section-title">Distribuição por tipo</p><div id="invDonutHolder"></div></div>`);
      wrap.appendChild(donutCard);
      Charts.renderDonutChart(qs('#invDonutHolder', donutCard), donutData, 'Total', (v) => formatKz(v));
    }
  }

  const listCard = el(`<div class="card"><p class="section-title">Ativos <span class="mono">${STATE.investments.length}</span></p><div class="stack" id="invList"></div></div>`);
  const holder = qs('#invList', listCard);
  if (!STATE.investments.length) {
    holder.appendChild(el(`<div class="empty">${emptyArtHtml('trend')}<p class="display">Nenhum ativo registado</p><p>Regista um depósito a prazo, um fundo ou outro investimento. Depois juntas aportes, resgates e rendimentos.</p><button type="button" class="btn btn-accent" data-action="open-investment-sheet">Registar ativo</button></div>`));
  } else {
    STATE.investments.forEach((i) => {
      const { gain } = investmentStats(i);
      holder.appendChild(el(`
        <div class="list-item" data-action="open-investment-detail" data-id="${i.id}">
          ${catDotHtml(i.type, 'income')}
          <div class="list-item__body">
            <div class="list-item__title">${escapeHtml(i.name)}</div>
            <div class="list-item__sub">${i.type}${gain !== 0 ? ` · <span class="${gain > 0 ? 't-pos' : 't-neg'}">${signed(gain)}</span>` : ''}</div>
          </div>
          <div class="list-item__amount">${formatKz(investmentValue(i))}</div>
        </div>
      `));
    });
  }
  wrap.appendChild(listCard);
}

/** Detalhe de um ativo: valor, botões de movimento e histórico. */
export function openInvestmentDetail(id) {
  const inv = STATE.investments.find((x) => x.id === id);
  if (!inv) return;
  const { contributed, gain } = investmentStats(inv);
  const moves = [...(inv.moves || [])].sort((a, b) => b.date.localeCompare(a.date));
  const body = el(`
    <div class="stack">
      <div class="stat">
        <div class="label">${escapeHtml(inv.name)} · ${inv.type}</div>
        <div class="value">${formatKz(investmentValue(inv))}</div>
        <div class="t-foot">Entrou ${formatKz(contributed)}${gain !== 0 ? ` · rendimento <b class="${gain > 0 ? 't-pos' : 't-neg'}">${signed(gain)}</b>` : ''}</div>
      </div>
      <div class="grid-2">
        <button class="btn btn-accent btn-block" data-action="open-investment-move" data-id="${inv.id}" data-kind="aporte">Aportar</button>
        <button class="btn btn-block" data-action="open-investment-move" data-id="${inv.id}" data-kind="resgate">Resgatar</button>
      </div>
      <button class="btn btn-block" data-action="open-investment-move" data-id="${inv.id}" data-kind="rendimento">Registar rendimento / atualizar valor</button>
      <p class="section-title mt-2">Histórico</p>
      <div id="invMoves"></div>
      <button class="btn btn-block" data-action="open-investment-sheet" data-id="${inv.id}">Editar ativo</button>
    </div>
  `);
  const list = qs('#invMoves', body);
  if (!moves.length) list.innerHTML = '<p class="t-foot">Ainda sem movimentos.</p>';
  moves.forEach((m) => {
    const acc = m.accountId ? STATE.accounts.find((a) => a.id === m.accountId) : null;
    const d = investmentMoveDelta(m);
    list.appendChild(el(`
      <div class="list-item">
        <div class="list-item__body">
          <div class="list-item__title">${KIND_LABEL[m.kind]}</div>
          <div class="list-item__sub">${fmtDate(m.date)}${acc ? ' · ' + escapeHtml(acc.name) : ''}${m.note ? ' · ' + escapeHtml(m.note) : ''}</div>
        </div>
        <div class="list-item__amount${d >= 0 ? ' t-pos' : ''}">${signed(d)}</div>
        <button type="button" class="icon-btn" data-action="delete-investment-move" data-id="${inv.id}" data-move="${m.id}" title="Eliminar">×</button>
      </div>`));
  });
  openSheet('Investimento', body);
}

/** Aporte, resgate ou rendimento. O rendimento aceita valor negativo (perda). */
export function openInvestmentMoveSheet(id, kind) {
  const inv = STATE.investments.find((x) => x.id === id);
  if (!inv) return;
  const accOpts = `<option value="">Não mexer em nenhuma conta</option>` + STATE.accounts.map((a, i) => `<option value="${a.id}" ${i === 0 ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('');
  const hint = {
    aporte: 'O dinheiro sai da conta escolhida e passa para este ativo.',
    resgate: 'O dinheiro sai do ativo e entra na conta escolhida.',
    rendimento: 'Juros ou ganho (use valor negativo para uma perda). Não mexe nas contas.'
  }[kind];
  const body = el(`
    <form class="stack">
      <p class="t-sub">${hint}</p>
      <div class="field"><label>Valor (Kz)</label><input class="input" type="number" inputmode="decimal" step="0.01" ${kind === 'rendimento' ? '' : 'min="0"'} name="amount" placeholder="0,00" required autofocus></div>
      ${kind === 'rendimento' ? '' : `<div class="field"><label>${kind === 'aporte' ? 'Sai de' : 'Entra em'}</label><select class="input" name="account">${accOpts}</select></div>`}
      <div class="field"><label>Data</label><input class="input" type="date" name="date" value="${todayISO()}" required></div>
      <div class="field"><label>Nota (opcional)</label><input class="input" type="text" name="note" maxlength="60"></div>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Guardar ${KIND_LABEL[kind].toLowerCase()}</button></div>
    </form>
  `);
  body.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const amount = parseFloat(f.amount.value);
    if (!Number.isFinite(amount) || amount === 0) { showToast('Indica um valor', 'warn'); return; }
    if (kind === 'resgate' && amount > investmentValue(inv)) { showToast('O resgate é maior do que o valor do ativo', 'warn'); return; }
    const move = { id: DB.uid(), kind, amount, date: f.date.value, note: f.note.value.trim() };
    if (kind !== 'rendimento' && f.account.value) move.accountId = f.account.value;
    await DB.put('investments', { ...inv, moves: [...(inv.moves || []), move] });
    await loadState();
    closeSheet();
    render();
    openInvestmentDetail(id);
    showToast(`${KIND_LABEL[kind]} registado`);
  });
  openSheet(KIND_LABEL[kind], body);
}

export function openInvestmentSheet(existing) {
  const body = el(`
    <form class="stack" id="invForm">
      <div class="field"><label>Nome do ativo</label><input class="input" type="text" name="name" placeholder="Ex: Poupança BAI, Tesouro..." value="${existing ? escapeHtml(existing.name) : ''}" required></div>
      <div class="field">
        <label>Tipo</label>
        <select class="input" name="type">
          ${INVESTMENT_TYPES.map((t) => `<option value="${t}" ${existing && existing.type === t ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label>${existing ? 'Valor inicial (Kz)' : 'Valor que já tens neste ativo (Kz)'}</label><input class="input" type="number" inputmode="decimal" step="0.01" min="0" name="value" placeholder="0,00" value="${existing ? existing.openingValue || 0 : ''}"></div>
      ${existing ? '<p class="t-foot">Para somar ou retirar dinheiro, usa Aportar / Resgatar no detalhe do ativo.</p>' : ''}
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Adicionar ativo'}</button>
        ${existing ? `<button type="button" class="btn btn-danger btn-block" data-action="delete-investment" data-id="${existing.id}">Eliminar ativo</button>` : ''}
      </div>
    </form>
  `);
  body.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    await DB.put('investments', {
      ...(existing || {}),
      id: existing ? existing.id : DB.uid(),
      name: f.name.value.trim(),
      type: f.type.value,
      openingValue: parseFloat(f.value.value) || 0,
      moves: existing ? existing.moves || [] : []
    });
    await loadState();
    closeSheet();
    render();
    showToast(existing ? 'Ativo atualizado' : 'Ativo adicionado');
  });
  openSheet(existing ? 'Editar ativo' : 'Novo ativo', body);
}
