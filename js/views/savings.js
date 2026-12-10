/* =========================================================
   views/savings.js — Poupança: mealheiros que são metas, investimentos ou as duas coisas.
   Lista (#/poupanca) → página do mealheiro (#/poupanca/<id>) com valor, anel da meta, ações e histórico.
   Folhas: criar/editar mealheiro, Guardar, Retirar, Atualizar valor, editar movimento.
   ========================================================= */

import { CAT_ICON_ORDER, catIconSvg, guessCatIcon } from '../core/cat-icons.js';
import { CATEGORY_PALETTE } from '../core/constants.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { formatKz, shortDate, todayISO } from '../core/format.js';
import { iconArrowIn, iconArrowOut, iconCalendar, iconCheck, iconChevronRight, iconTrend } from '../core/icons.js';
import {
  INVEST_TYPES, goalInfo, goalReachedMoveId, inDaysText, investType, isGoal, isInvest, isoInMonths,
  maturityDays, monthlyYield, movesFor, potById, potStats, savingsSummary
} from '../core/savings.js';
import { STATE, UI, loadState } from '../core/state.js';
import { render } from '../router.js';
import { askConfirm, closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { emptyArtHtml, fitAmountInput } from '../ui/widgets.js';
import { accountChipsHtml, dateFieldHtml, moreFieldsHtml, noteFieldHtml, singleChoice, wireDate } from './form-parts.js';

const signed = (v) => `${v >= 0 ? '+' : '−'}${formatKz(Math.abs(v))}`;
const pctText = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')}%`;

/* ======================= Aparência de um mealheiro ======================= */

const POT_RULES = [
  [/emergenc|imprevist|reserva|almofada/, 'piggy'],
  [/viage|ferias|lisboa|dubai|brasil|praia/, 'plane'],
  [/carro|viatura|mota/, 'car'],
  [/casa|terreno|obra|apartamento|renda/, 'home'],
  [/estud|propina|faculdade|universidade|curso|mestrado/, 'cap'],
  [/casament|lobolo|alambamento|festa|aniversar/, 'gift'],
  [/telemovel|iphone|telefone/, 'phone'],
  [/computador|portatil|laptop|macbook/, 'laptop'],
  [/negocio|loja|kitanda/, 'briefcase'],
  [/filho|bebe|crianca/, 'baby']
];
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function guessPotIcon(name, invest) {
  const n = norm(name);
  const hit = POT_RULES.find(([re]) => re.test(n));
  if (hit) return hit[1];
  if (invest) return investType(invest).icon;
  const cat = guessCatIcon(name);
  return cat === 'tag' ? 'piggy' : cat;
}
const potIcon = (p) => p.icon || guessPotIcon(p.name, p.invest);
const potColor = (p) => p.color || CATEGORY_PALETTE[0];

/** Azulejo do mealheiro (ícone escolhido, do tipo de aplicação ou deduzido do nome). */
export function tileHtml(p, size = '') {
  const c = potColor(p);
  return `<div class="cat-dot${size ? ' cat-dot--' + size : ''}" style="background:${c}24;color:${c}">${catIconSvg(potIcon(p))}</div>`;
}

/** Anel de progresso (0–100). `inner`: HTML no centro (ícone ou %). */
function ringHtml(pct, color, inner, big) {
  const p = Math.max(0, Math.min(100, pct));
  return `
    <div class="ring${big ? ' ring--lg' : ''}" style="--c:${color}">
      <svg class="ring__svg" viewBox="0 0 44 44" aria-hidden="true">
        <circle class="ring__track" cx="22" cy="22" r="19"/>
        <circle class="ring__bar" cx="22" cy="22" r="19" pathLength="100" style="--off:${100 - p}"/>
      </svg>
      <div class="ring__in">${inner}</div>
    </div>`;
}

/** Frase de estado de uma meta (lista e Início). */
function goalStatusHtml(g) {
  switch (g.status) {
    case 'done': return '<span class="t-pos">Meta atingida 🎉</span>';
    case 'late': return `<span class="t-neg">O prazo passou · faltam ${formatKz(g.remaining)}</span>`;
    case 'behind': return `<span class="t-warn">Atrasada · guarda ${formatKz(g.monthly)}/mês</span>`;
    case 'ontrack': return `Vais a tempo · ${formatKz(g.monthly)}/mês`;
    default: return `Faltam ${formatKz(g.remaining)}`;
  }
}

function investSubHtml(p) {
  const t = investType(p.invest);
  const days = maturityDays(p);
  const bits = [t ? t.label : 'Mealheiro'];
  if (p.rate > 0) bits.push(`${String(p.rate).replace('.', ',')}%/ano`);
  if (days !== null) bits.push(days < 0 ? '<span class="t-warn">venceu</span>' : days <= 7 ? `<span class="t-warn">vence ${inDaysText(days)}</span>` : `vence ${shortDate(p.maturity)}`);
  return bits.join(' · ');
}

/** Linha de um mealheiro (lista da Poupança e cartão de metas do Início). */
export function potRowHtml(p) {
  if (isGoal(p)) {
    const g = goalInfo(p);
    const color = g.status === 'done' ? 'var(--pos)' : potColor(p);
    return `
      <button type="button" class="kp-row sv-row" data-action="open-pot" data-id="${p.id}">
        ${ringHtml(g.pct, color, catIconSvg(potIcon(p)))}
        <span class="kp-row__body">
          <span class="kp-row__name">${escapeHtml(p.name)}</span>
          <span class="kp-row__sub">${goalStatusHtml(g)}</span>
        </span>
        <span class="sv-row__end"><span class="kp-row__amount">${formatKz(g.value)}</span><span class="t-foot">de ${formatKz(g.target)}</span></span>
        ${iconChevronRight}
      </button>`;
  }
  const s = potStats(p.id);
  return `
    <button type="button" class="kp-row" data-action="open-pot" data-id="${p.id}">
      ${tileHtml(p)}
      <span class="kp-row__body">
        <span class="kp-row__name">${escapeHtml(p.name)}</span>
        <span class="kp-row__sub">${investSubHtml(p)}</span>
      </span>
      <span class="sv-row__end">
        <span class="kp-row__amount">${formatKz(s.value)}</span>
        ${s.gain !== 0 ? `<span class="t-foot ${s.gain > 0 ? 't-pos' : 't-neg'}">${signed(s.gain)}${s.gainPct !== null ? ` · ${pctText(s.gainPct)}` : ''}</span>` : ''}
      </span>
      ${iconChevronRight}
    </button>`;
}

/** Metas por ordem de atenção: atrasadas, a tempo, sem prazo, concluídas. */
export function goalsInOrder() {
  const order = { late: 0, behind: 1, ontrack: 2, open: 3, done: 4 };
  return STATE.savings.filter(isGoal)
    .map((p) => ({ p, g: goalInfo(p) }))
    .sort((a, b) => order[a.g.status] - order[b.g.status] || (a.p.deadline || '9999').localeCompare(b.p.deadline || '9999'))
    .map((x) => x.p);
}

/* ======================= Navegação ======================= */

export function openPot(id) {
  closeSheet();
  UI.tab = 'poupanca';
  UI.potId = id;
  history.pushState(null, '', '#/poupanca/' + id);
  render();
  window.scrollTo(0, 0);
}

/* ======================= Lista ======================= */

export function renderSavings(main) {
  if (UI.potId) {
    const p = potById(UI.potId);
    if (p) { renderPot(main, p); return; }
    UI.potId = null;
  }
  const wrap = el('<div class="stack"></div>');
  main.appendChild(wrap);

  if (!STATE.savings.length) {
    wrap.appendChild(el(`
      <div class="empty card">${emptyArtHtml('piggy')}
        <p class="display">Nada guardado ainda</p>
        <p>Cria um mealheiro para uma meta (uma viagem, um fundo de emergência) ou para um investimento, como um depósito a prazo.</p>
      </div>`));
    return;
  }

  const { total, yearGain, monthSaved } = savingsSummary();
  wrap.appendChild(el(`
    <section class="hero" aria-label="Resumo da poupança">
      <div class="hero__label">Poupado e investido</div>
      <div class="hero__value"><span class="cur">Kz</span>${formatKz(total).replace('Kz ', '')}</div>
      <div class="hero__split">
        <div class="hero__pill"><div class="l"><i class="bg-pos"></i>Guardado este mês</div><div class="v${monthSaved > 0 ? ' pos' : monthSaved < 0 ? ' neg' : ''}">${monthSaved ? signed(monthSaved) : formatKz(0)}</div></div>
        <div class="hero__pill"><div class="l"><i style="background:var(--accent)"></i>Rendeu em ${todayISO().slice(0, 4)}</div><div class="v${yearGain > 0 ? ' pos' : yearGain < 0 ? ' neg' : ''}">${yearGain ? signed(yearGain) : formatKz(0)}</div></div>
      </div>
    </section>`));

  const section = (title, pots) => {
    if (!pots.length) return;
    const card = el(`<div class="card"><p class="section-title">${title} <span class="t-foot">${pots.length}</span></p></div>`);
    pots.forEach((p) => card.appendChild(el(potRowHtml(p))));
    wrap.appendChild(card);
  };
  const byValue = (a, b) => potStats(b.id).value - potStats(a.id).value;
  section('Metas', goalsInOrder());
  section('Investimentos', STATE.savings.filter((p) => !isGoal(p) && isInvest(p)).sort(byValue));
  section('Mealheiros', STATE.savings.filter((p) => !isGoal(p) && !isInvest(p)).sort(byValue));
}

/* ======================= Página do mealheiro ======================= */

function renderPot(main, p) {
  const s = potStats(p.id);
  const goal = isGoal(p) ? goalInfo(p) : null;
  const t = investType(p.invest);
  const mDays = maturityDays(p);
  const wrap = el('<div class="stack"></div>');
  main.appendChild(wrap);

  // Cabeçalho: anel da meta (ou azulejo), valor e um chip de estado.
  let chip = '';
  if (goal) {
    const dl = p.deadline ? shortDate(p.deadline) : '';
    chip = {
      done: `<span class="due-chip ok">${iconCheck}Meta atingida</span>`,
      late: `<button type="button" class="due-chip late" data-action="edit-pot" data-id="${p.id}">${iconCalendar}O prazo passou a ${dl}</button>`,
      behind: `<button type="button" class="due-chip soon" data-action="edit-pot" data-id="${p.id}">${iconCalendar}Atrasada · ${formatKz(goal.monthly)}/mês até ${dl}</button>`,
      ontrack: `<button type="button" class="due-chip" data-action="edit-pot" data-id="${p.id}">${iconCalendar}Vais a tempo · até ${dl}</button>`,
      open: `<button type="button" class="due-chip" data-action="edit-pot" data-id="${p.id}">${iconCalendar}Sem prazo · faltam ${formatKz(goal.remaining)}</button>`
    }[goal.status];
  } else if (s.gain !== 0) {
    chip = `<span class="due-chip ${s.gain > 0 ? 'ok' : 'late'}">${iconTrend}${signed(s.gain)}${s.gainPct !== null ? ` · ${pctText(s.gainPct)}` : ''}</span>`;
  }
  const ringColor = goal && goal.status === 'done' ? 'var(--pos)' : potColor(p);
  wrap.appendChild(el(`
    <section class="hero kp-head">
      ${goal ? ringHtml(goal.pct, ringColor, `${Math.floor(goal.pct)}<small>%</small>`, true) : tileHtml(p, 'lg')}
      ${goal ? '' : `<p class="kp-head__line">${t ? t.label : 'Mealheiro'}</p>`}
      <div class="kp-head__amount">${formatKz(s.value)}</div>
      ${goal ? `<p class="kp-head__sub">de ${formatKz(goal.target)}</p>` : ''}
      ${chip}
    </section>`));

  // Ficha do investimento
  if (t) {
    const yieldM = monthlyYield(p);
    const facts = [
      ['Investido', formatKz(s.contributed)],
      ['Rendimento', s.gain ? `<span class="${s.gain > 0 ? 't-pos' : 't-neg'}">${signed(s.gain)}</span>` : formatKz(0)],
      p.rate > 0 ? ['Taxa', `${String(p.rate).replace('.', ',')}% ao ano`] : null,
      yieldM ? ['Rende por mês', `≈ ${formatKz(yieldM)} <span class="opt">bruto</span>`] : null,
      p.maturity ? ['Vencimento', `${shortDate(p.maturity)}${mDays !== null ? ` <span class="${mDays <= 7 ? 't-warn' : 'opt'}">· ${mDays < 0 ? 'venceu' : inDaysText(mDays)}</span>` : ''}`] : null
    ].filter(Boolean);
    wrap.appendChild(el(`<div class="card sv-facts">${facts.map(([l, v]) => `<div class="sv-fact"><span class="l">${l}</span><span class="v">${v}</span></div>`).join('')}</div>`));
  }

  const action = (attrs, ic, label) => `
    <button type="button" class="kp-action" ${attrs}><span class="kp-action__ic">${ic}</span>${label}</button>`;
  // "Guardar" é a ação principal do ecrã (botão flutuante); aqui ficam só as secundárias.
  const secondary = [
    s.value > 0 ? action(`data-action="pot-move" data-kind="out" data-id="${p.id}"`, iconArrowOut, 'Retirar') : '',
    t ? action(`data-action="pot-move" data-kind="value" data-id="${p.id}"`, iconTrend, 'Atualizar valor') : ''
  ].join('');
  if (secondary) wrap.appendChild(el(`<div class="kp-actions">${secondary}</div>`));

  // Histórico, com a marca do dia em que a meta foi atingida.
  const moves = movesFor(p.id);
  const reached = goalReachedMoveId(p);
  const card = el(`<div class="card"><p class="section-title">Histórico</p><div class="kp-timeline"></div></div>`);
  const list = qs('.kp-timeline', card);
  if (!moves.length) list.appendChild(el('<p class="t-foot">Ainda sem movimentos. Toca em Guardar para começar.</p>'));
  moves.forEach((m) => {
    if (m.id === reached) list.appendChild(el(`<div class="kp-mark">🎉 Meta atingida · ${shortDate(m.date)}</div>`));
    list.appendChild(el(moveRowHtml(m)));
  });
  wrap.appendChild(card);

  wrap.appendChild(el(`
    <div class="menu-list">
      <button type="button" class="menu-row" data-action="edit-pot" data-id="${p.id}">
        <span class="menu-row__label">Editar mealheiro<span>${goal ? 'Objetivo, prazo' : 'Nome'}${t ? ', taxa e vencimento' : ''}, ícone e cor</span></span>${iconChevronRight}
      </button>
      <button type="button" class="menu-row" data-action="delete-pot" data-id="${p.id}">
        <span class="menu-row__label t-neg">Eliminar mealheiro</span>
      </button>
    </div>`));
}

const MOVE_COPY = {
  in: { title: 'Guardaste', ic: iconArrowIn, cls: 'in' },
  out: { title: 'Retiraste', ic: iconArrowOut, cls: 'out' }
};
function moveRowHtml(m) {
  const acc = m.accountId ? STATE.accounts.find((a) => a.id === m.accountId) : null;
  const sub = [shortDate(m.date), acc ? escapeHtml(acc.name) : '', m.note ? escapeHtml(m.note) : ''].filter(Boolean).join(' · ');
  const c = m.kind === 'value'
    ? { title: m.amount >= 0 ? 'Rendimento' : 'Desvalorização', ic: iconTrend, cls: m.amount >= 0 ? 'gain' : 'loss' }
    : MOVE_COPY[m.kind];
  const delta = m.kind === 'out' ? -m.amount : m.amount;
  return `
    <button type="button" class="kp-entry" data-action="edit-pot-move" data-id="${m.id}">
      <span class="kp-entry__ic ${c.cls}">${c.ic}</span>
      <span class="kp-entry__body"><span class="kp-entry__title">${c.title}</span><span class="kp-entry__sub">${sub}</span></span>
      <span class="kp-entry__amount${m.kind === 'value' ? (delta >= 0 ? ' t-pos' : ' t-neg') : ''}">${signed(delta)}</span>
    </button>`;
}

/** Conta do último movimento com conta (o hábito repete-se), ou a primeira conta. */
function lastAccountFor(potId) {
  const m = movesFor(potId).find((x) => x.accountId && STATE.accounts.some((a) => a.id === x.accountId));
  return m ? m.accountId : (STATE.accounts[0] ? STATE.accounts[0].id : '');
}

async function saveMove(move) {
  await DB.put('savingMoves', move);
  await loadState();
}

/* ======================= Criar / editar mealheiro ======================= */

const DEADLINE_OPTS = [['', 'Sem prazo'], ['6', '6 meses'], ['12', '1 ano'], ['24', '2 anos'], ['pick', 'Escolher…']];
const MODE_HINT = {
  goal: 'Juntar um valor até uma data. A app diz-te se vais a tempo.',
  invest: 'Dinheiro aplicado que rende: depósito a prazo, OT, fundo…',
  both: 'Uma meta guardada numa aplicação que rende (ex.: um depósito para a viagem).'
};

export function openPotSheet(potId) {
  const existing = potId ? potById(potId) : null;
  let mode = existing ? (isGoal(existing) && isInvest(existing) ? 'both' : isInvest(existing) ? 'invest' : 'goal') : 'goal';
  let color = existing ? potColor(existing) : CATEGORY_PALETTE[(STATE.savings.length * 5) % CATEGORY_PALETTE.length];
  let icon = existing && existing.icon ? existing.icon : null; // null = segue o nome
  const curDeadline = existing && existing.deadline ? existing.deadline : null;

  const body = el(`
    <form class="stack" id="svForm">
      <div class="cat-preview"><div class="cat-dot cat-dot--lg" id="svPreview"></div></div>
      <div class="field"><label>Nome</label><input class="input" type="text" name="name" maxlength="30" placeholder="Ex: Fundo de emergência, Viagem, Depósito BAI" value="${existing ? escapeHtml(existing.name) : ''}" required></div>
      <div class="field">
        <label>O que é?</label>
        <div class="segmented" id="svMode">
          <button type="button" data-mode="goal">Meta</button>
          <button type="button" data-mode="invest">Investimento</button>
          <button type="button" data-mode="both">Os dois</button>
        </div>
        <span id="svModeHint"></span>
      </div>
      <div class="stack" id="svGoal">
        <div class="field"><label>Quanto queres juntar?</label><input class="input" type="number" inputmode="decimal" step="0.01" min="0" name="target" placeholder="Kz" value="${existing && existing.target ? existing.target : ''}"></div>
        <div class="field">
          <label>Até quando? <span class="opt">(opcional)</span></label>
          <div class="chip-group" id="svDeadline">
            ${curDeadline ? `<button type="button" class="chip active" data-dl="keep">${shortDate(curDeadline)}</button>` : ''}
            ${DEADLINE_OPTS.map(([v, l]) => `<button type="button" class="chip${!curDeadline && v === '' ? ' active' : ''}" data-dl="${v}">${l}</button>`).join('')}
          </div>
          <input class="input hidden" type="date" name="deadline" min="${todayISO()}">
        </div>
      </div>
      <div class="stack" id="svInvest">
        <div class="field">
          <label>Tipo de aplicação</label>
          <div class="hscroll" id="svType">${INVEST_TYPES.map((t) => `<button type="button" class="chip${existing && existing.invest === t.key ? ' active' : ''}" data-type="${t.key}">${catIconSvg(t.icon)}${t.label}</button>`).join('')}</div>
        </div>
        <div class="grid-2">
          <div class="field"><label>Taxa anual <span class="opt">(%)</span></label><input class="input" type="number" inputmode="decimal" step="0.01" min="0" name="rate" placeholder="Ex: 12" value="${existing && existing.rate ? existing.rate : ''}"></div>
          <div class="field"><label>Vencimento <span class="opt">(opc.)</span></label><input class="input" type="date" name="maturity" value="${existing && existing.maturity ? existing.maturity : ''}"></div>
        </div>
      </div>
      ${existing ? '' : `
      <div class="field">
        <label>Já tens algum valor aqui? <span class="opt">(opcional)</span></label>
        <input class="input" type="number" inputmode="decimal" step="0.01" min="0" name="opening" placeholder="Kz 0">
        <div class="stack-sm hidden" id="svOpenFrom">
          <div class="hscroll" id="svAcc">${accountChipsHtml('', 'Fora das contas')}</div>
          <span>Se este dinheiro ainda está numa conta da app, escolhe-a: o saldo dela desce o mesmo valor.</span>
        </div>
      </div>`}
      ${moreFieldsHtml('Ícone e cor', `
        <div class="chip-group" id="svColors">${CATEGORY_PALETTE.map((c) => `<button type="button" class="color-swatch${c === color ? ' active' : ''}" data-color="${c}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('')}</div>
        <div class="icon-grid" id="svIcons">${CAT_ICON_ORDER.map((k) => `<button type="button" class="icon-grid__btn" data-icon="${k}" aria-label="${k}">${catIconSvg(k)}</button>`).join('')}</div>`)}
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Criar mealheiro'}</button></div>
    </form>`);
  const form = body;
  const preview = qs('#svPreview', form);
  const grid = qs('#svIcons', form);
  let type = existing ? existing.invest || '' : '';

  const sync = () => {
    const key = icon || guessPotIcon(form.name.value, mode !== 'goal' ? type : null);
    preview.style.background = color + '24';
    preview.style.color = color;
    preview.innerHTML = catIconSvg(key);
    grid.style.setProperty('--c', color);
    qsa('.icon-grid__btn', grid).forEach((b) => b.classList.toggle('active', b.dataset.icon === key));
  };
  const setMode = (m) => {
    mode = m;
    qsa('#svMode button', form).forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
    qs('#svModeHint', form).textContent = MODE_HINT[m];
    qs('#svGoal', form).classList.toggle('hidden', m === 'invest');
    qs('#svInvest', form).classList.toggle('hidden', m === 'goal');
    sync();
  };
  qsa('#svMode button', form).forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  form.name.addEventListener('input', sync);
  qsa('#svColors .color-swatch', form).forEach((sw) => sw.addEventListener('click', () => {
    qsa('#svColors .color-swatch', form).forEach((x) => x.classList.toggle('active', x === sw));
    color = sw.dataset.color;
    sync();
  }));
  qsa('.icon-grid__btn', grid).forEach((b) => b.addEventListener('click', () => { icon = b.dataset.icon; sync(); }));
  singleChoice(form, '#svType .chip', 'type', (v) => { type = v; sync(); });
  const getDl = singleChoice(form, '#svDeadline .chip', 'dl', (v) => {
    form.deadline.classList.toggle('hidden', v !== 'pick');
    if (v === 'pick') form.deadline.focus();
  });
  let getAcc = () => '';
  if (!existing) {
    getAcc = singleChoice(form, '#svAcc .chip', 'acc');
    form.opening.addEventListener('input', () => qs('#svOpenFrom', form).classList.toggle('hidden', !(parseFloat(form.opening.value) > 0)));
  }
  setMode(mode);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = form.name.value.trim();
    if (!name) { showToast('Dá um nome ao mealheiro', 'warn'); return; }
    const goal = mode !== 'invest', inv = mode !== 'goal';
    const target = parseFloat(form.target.value) || 0;
    if (goal && target <= 0) { showToast('Indica quanto queres juntar', 'warn'); form.target.focus(); return; }
    if (inv && !type) { showToast('Escolhe o tipo de aplicação', 'warn'); return; }
    const dl = getDl();
    if (goal && dl === 'pick' && !form.deadline.value) { showToast('Escolhe a data', 'warn'); return; }
    const deadline = !goal ? null : dl === 'keep' ? curDeadline : dl === 'pick' ? form.deadline.value : dl ? isoInMonths(Number(dl)) : null;
    const record = {
      id: existing ? existing.id : DB.uid(),
      name, color, icon: icon || null,
      target: goal ? target : 0,
      deadline,
      invest: inv ? type : null,
      rate: inv ? parseFloat(form.rate.value) || null : null,
      maturity: inv ? form.maturity.value || null : null,
      createdAt: existing ? existing.createdAt : todayISO()
    };
    await DB.put('savings', record);
    const opening = existing ? 0 : parseFloat(form.opening.value) || 0;
    if (opening > 0) {
      await DB.put('savingMoves', { id: DB.uid(), potId: record.id, kind: 'in', amount: opening, date: todayISO(), accountId: getAcc() || null, note: 'Valor inicial', createdAt: new Date().toISOString() });
    }
    await loadState();
    if (existing) { closeSheet(); render(); showToast('Mealheiro atualizado'); } else { openPot(record.id); showToast('Mealheiro criado'); }
  });

  openSheet(existing ? 'Editar mealheiro' : 'Novo mealheiro', body);
  if (!existing) setTimeout(() => form.name.focus(), 320);
}

/* ======================= Guardar / Retirar / Atualizar valor ======================= */

export function openPotMoveSheet(potId, kind) {
  const p = potById(potId);
  if (!p) return;
  if (kind === 'value') { openValueSheet(p); return; }
  const s = potStats(p.id);
  const goal = isGoal(p) ? goalInfo(p) : null;
  const isIn = kind === 'in';
  const quick = [];
  if (isIn && goal && goal.monthly) quick.push([goal.monthly, `${formatKz(goal.monthly)} · o do mês`]);
  if (isIn && goal && goal.remaining > 0 && goal.remaining !== goal.monthly) quick.push([goal.remaining, `O que falta · ${formatKz(goal.remaining)}`]);
  if (!isIn) quick.push([s.value, 'Tudo'], [Math.round(s.value / 2 * 100) / 100, 'Metade']);

  const body = el(`
    <form class="stack" id="svMove">
      <div class="amount-field${isIn ? ' income' : ''}"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" ${isIn ? '' : `max="${s.value}"`} name="amount" placeholder="0" required aria-label="Valor em kwanzas"></div>
      ${quick.length ? `<div class="chip-group center-row" id="svQuick">${quick.map(([v, l]) => `<button type="button" class="chip" data-v="${v}">${l}</button>`).join('')}</div>` : ''}
      ${STATE.accounts.length ? `
      <div class="field">
        <label>${isIn ? 'Sai de' : 'Entra em'}</label>
        <div class="hscroll" id="svAcc">${accountChipsHtml(lastAccountFor(p.id))}</div>
        <span>${isIn ? 'O saldo da conta desce e o mealheiro sobe. Não conta como despesa.' : 'O dinheiro volta à conta. Não conta como receita.'}</span>
      </div>` : ''}
      ${moreFieldsHtml('Data e nota', dateFieldHtml(todayISO()) + noteFieldHtml('', isIn ? 'Ex: parte do salário' : 'Ex: para a propina'))}
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">${isIn ? 'Guardar' : 'Retirar'}</button></div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const chips = qsa('#svQuick .chip', form);
  const syncQuick = () => chips.forEach((c) => c.classList.toggle('active', Number(form.amount.value) === Number(c.dataset.v)));
  chips.forEach((c) => c.addEventListener('click', () => { form.amount.value = c.dataset.v; form.amount.dispatchEvent(new Event('input')); }));
  form.amount.addEventListener('input', syncQuick);
  const getAcc = STATE.accounts.length ? singleChoice(form, '#svAcc .chip', 'acc') : () => '';

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = parseFloat(form.amount.value) || 0;
    if (amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    if (!isIn && amount > s.value + 0.001) { showToast(`Só tens ${formatKz(s.value)} neste mealheiro`, 'warn'); return; }
    const wasDone = goal && goal.status === 'done';
    await saveMove({ id: DB.uid(), potId: p.id, kind, amount, date: form.date.value || todayISO(), accountId: getAcc() || null, note: form.note.value.trim(), createdAt: new Date().toISOString() });
    closeSheet();
    render();
    const nowDone = isGoal(p) && goalInfo(p).status === 'done';
    showToast(nowDone && !wasDone ? `Meta atingida: ${p.name}! 🎉` : isIn ? `Guardaste ${formatKz(amount)}` : `Retiraste ${formatKz(amount)}`);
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
    return Math.round((mode === 'total' ? v - current : v) * 100) / 100;
  };
  const hint = qs('#svValHint', form);
  const syncHint = () => {
    const d = delta();
    hint.innerHTML = mode === 'total'
      ? `Registado: ${formatKz(current)} · ${d === 0 ? 'sem alteração' : `<b class="${d > 0 ? 't-pos' : 't-neg'}">${d > 0 ? 'rendeu' : 'perdeu'} ${signed(d)}</b>`}`
      : 'Juros ou ganho recebidos dentro da aplicação. Para uma perda, usa um valor negativo.';
  };
  qsa('#svValMode button', form).forEach((b) => b.addEventListener('click', () => {
    mode = b.dataset.mode;
    qsa('#svValMode button', form).forEach((x) => x.classList.toggle('active', x === b));
    form.amount.value = mode === 'total' ? current : '';
    form.amount.dispatchEvent(new Event('input'));
    form.amount.focus();
  }));
  form.amount.addEventListener('input', syncHint);
  syncHint();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = delta();
    if (d === 0) { showToast('O valor não mudou', 'warn'); return; }
    if (current + d < 0) { showToast('O valor não pode ficar negativo', 'warn'); return; }
    await saveMove({ id: DB.uid(), potId: p.id, kind: 'value', amount: d, date: form.date.value || todayISO(), accountId: null, note: form.note.value.trim(), createdAt: new Date().toISOString() });
    closeSheet();
    render();
    showToast(d > 0 ? `Rendeu ${formatKz(d)}` : `Desvalorizou ${formatKz(-d)}`);
  });
  openSheet('Atualizar valor', body);
  setTimeout(() => { form.amount.focus(); form.amount.select(); }, 320);
}

/* ======================= Editar movimento ======================= */

export function openPotMoveEditSheet(moveId) {
  const m = STATE.savingMoves.find((x) => x.id === moveId);
  if (!m) return;
  const p = potById(m.potId);
  const isValue = m.kind === 'value';
  const label = isValue ? (m.amount >= 0 ? 'Rendimento' : 'Desvalorização') : MOVE_COPY[m.kind].title;
  const body = el(`
    <form class="stack" id="svMoveEdit">
      <p class="t-sub center">${label}${p ? ` · ${escapeHtml(p.name)}` : ''}</p>
      <div class="amount-field"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" ${isValue ? '' : 'min="0"'} name="amount" value="${m.amount}" required aria-label="Valor em kwanzas"></div>
      ${isValue ? '<p class="t-foot center">Valor negativo = perda.</p>' : ''}
      ${!isValue && STATE.accounts.length ? `<div class="field"><label>Conta</label><div class="hscroll" id="svAcc">${accountChipsHtml(m.accountId || '')}</div></div>` : ''}
      ${dateFieldHtml(m.date)}
      ${noteFieldHtml(m.note || '')}
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">Guardar</button>
        <button type="button" class="btn btn-danger btn-block" id="svMoveDel">Eliminar movimento</button>
      </div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const getAcc = !isValue && STATE.accounts.length ? singleChoice(form, '#svAcc .chip', 'acc') : () => m.accountId || '';
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = parseFloat(form.amount.value);
    if (!Number.isFinite(amount) || amount === 0 || (!isValue && amount < 0)) { showToast('Indica um valor válido', 'warn'); return; }
    await saveMove({ ...m, amount, date: form.date.value || m.date, accountId: isValue ? null : getAcc() || null, note: form.note.value.trim() });
    closeSheet();
    render();
    showToast('Movimento atualizado');
  });
  qs('#svMoveDel', form).addEventListener('click', async () => {
    if (!(await askConfirm(`Eliminar “${label} ${formatKz(Math.abs(m.amount))}”?${m.accountId ? ' O saldo da conta volta ao que era.' : ''}`))) return;
    await DB.delete('savingMoves', m.id);
    await loadState();
    closeSheet();
    render();
    showToast('Movimento eliminado');
  });
  openSheet('Movimento', body);
}

/* ======================= Eliminar ======================= */

export async function deletePot(potId) {
  const p = potById(potId);
  if (!p) return;
  const moves = STATE.savingMoves.filter((m) => m.potId === p.id);
  const value = potStats(p.id).value;
  const linked = moves.some((m) => m.accountId);
  const msg = `Eliminar <b>${escapeHtml(p.name)}</b>${moves.length ? ` e o histórico (${moves.length} ${moves.length === 1 ? 'movimento' : 'movimentos'})` : ''}?`
    + (value > 0 ? ` Os ${formatKz(value)} deixam de contar na poupança.` : '')
    + (linked ? ' As contas ligadas voltam ao saldo que teriam sem estes movimentos. Se levantaste o dinheiro, usa antes <b>Retirar</b>.' : '');
  if (!(await askConfirm(msg, 'Eliminar'))) return;
  for (const m of moves) await DB.delete('savingMoves', m.id);
  await DB.delete('savings', p.id);
  await loadState();
  UI.potId = null;
  history.replaceState(null, '', '#/poupanca');
  render();
  showToast('Mealheiro eliminado');
}
