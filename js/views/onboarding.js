/* =========================================================
   views/onboarding.js — Primeira utilização: boas-vindas → nome → primeira conta e saldo → pronto.
   Mostra-se uma só vez (settings 'onboarding'); nunca aparece se já houver movimentos (ex.: cópia restaurada).
   ========================================================= */

import { accountIconKey, catIconSvg } from '../core/cat-icons.js';
import { tintStyle } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { iconCheck, iconChevronLeft, iconPlus, iconShield, iconTrend } from '../core/icons.js';
import { STATE, loadState } from '../core/state.js';
import { render } from '../router.js';
import { fitAmountInput } from '../ui/widgets.js';
import { renderTopbar } from './topbar.js';

const KEY = 'onboarding';

const ACCOUNT_CHOICES = [
  { type: 'cash', label: 'Dinheiro', hint: 'Na carteira', name: 'Dinheiro', color: 'c6' },
  { type: 'bank', label: 'Banco', hint: 'Conta bancária', name: 'Banco', color: 'c1' },
  { type: 'wallet', label: 'Digital', hint: 'Multicaixa Express…', name: 'Carteira digital', color: 'c4' }
];

/* Marca: um bolso com uma moeda a cair lá dentro. */
const MARK = `
  <svg viewBox="0 0 132 132" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="onbCoin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3d77c"/><stop offset="1" stop-color="#c8952b"/></linearGradient>
      <linearGradient id="onbPocket" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--surface-3)"/><stop offset="1" stop-color="var(--surface-2)"/></linearGradient>
      <radialGradient id="onbGlow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#dcb24a" stop-opacity="0.35"/><stop offset="1" stop-color="#dcb24a" stop-opacity="0"/></radialGradient>
    </defs>
    <circle cx="66" cy="62" r="60" fill="url(#onbGlow)"/>
    <g class="onb-coin">
      <circle cx="66" cy="44" r="21" fill="url(#onbCoin)"/>
      <circle cx="66" cy="44" r="15.5" stroke="#9a6f16" stroke-opacity="0.45" stroke-width="2"/>
      <path d="M61 37v14M61 44l7-7M61 44l7 7" stroke="#7a5510" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
    <path d="M26 58h80v18c0 22-17.9 40-40 40S26 98 26 76V58Z" fill="url(#onbPocket)"/>
    <path d="M26 58h80v18c0 22-17.9 40-40 40S26 98 26 76V58Z" stroke="var(--accent-line)" stroke-width="1.5"/>
    <path d="M34 66h64" stroke="var(--accent)" stroke-opacity="0.55" stroke-width="1.6" stroke-dasharray="4 5" stroke-linecap="round"/>
  </svg>`;

/** Deve mostrar-se? Só numa app ainda vazia e nunca concluída. */
export async function shouldOnboard() {
  if (STATE.transactions.length > 0) return false;
  const s = await DB.get('settings', KEY);
  return !(s && s.done);
}

export function startOnboarding() {
  if (qs('#onboarding')) return;
  const firstAcc = STATE.accounts[0];
  const data = {
    name: STATE.profile.name || '',
    choice: ACCOUNT_CHOICES[0],
    accName: '',
    opening: firstAcc && firstAcc.openingBalance ? String(firstAcc.openingBalance) : ''
  };
  const root = el(`<div class="onb" id="onboarding" role="dialog" aria-modal="true" aria-label="Boas-vindas"></div>`);
  document.body.appendChild(root);
  document.body.classList.add('onb-open');

  const back = (n) => `<button type="button" class="onb__back" data-go="${n}" aria-label="Voltar">${iconChevronLeft}</button>`;

  const STEPS = [
    // 0 · Boas-vindas
    () => `
      <section class="onb__step onb__step--hero">
        <div class="onb__art">${MARK}</div>
        <h1 class="display onb__title">Nubolso</h1>
        <p class="onb__lead">O teu dinheiro, claro e tranquilo.</p>
        <ul class="onb__feats">
          <li><span class="onb__feat-ic">${iconPlus}</span><div><b>Regista em segundos</b><span>Um toque no + e está feito.</span></div></li>
          <li><span class="onb__feat-ic">${iconTrend}</span><div><b>Vê para onde vai</b><span>Orçamento, contas fixas e análises do teu mês.</span></div></li>
          <li><span class="onb__feat-ic">${iconShield}</span><div><b>Só teu</b><span>Tudo fica guardado neste iPhone. Sem registos, sem servidores.</span></div></li>
        </ul>
        <div class="onb__foot"><button type="button" class="btn btn-accent btn-block" data-go="1">Começar</button></div>
      </section>`,
    // 1 · Nome
    () => `
      <form class="onb__step" data-step-form="1">
        ${back(0)}
        <p class="onb__kicker">Passo 1 de 2</p>
        <h1 class="display onb__title">Como te chamas?</h1>
        <p class="onb__lead">Para a app te tratar pelo nome.</p>
        <div class="onb__body">
          <input class="input input--xl" type="text" name="name" placeholder="O teu nome" maxlength="30" autocomplete="given-name" enterkeyhint="next" value="${escapeHtml(data.name)}">
        </div>
        <div class="onb__foot">
          <button type="submit" class="btn btn-accent btn-block">Continuar</button>
          <button type="button" class="btn btn-ghost btn-block" data-skip-name>Agora não</button>
        </div>
      </form>`,
    // 2 · Primeira conta
    () => `
      <form class="onb__step" data-step-form="2">
        ${back(1)}
        <p class="onb__kicker">Passo 2 de 2</p>
        <h1 class="display onb__title">Onde está o teu dinheiro?</h1>
        <p class="onb__lead">Começa pela conta que usas mais. Podes juntar outras depois.</p>
        <div class="onb__body">
          <div class="onb__choices">
            ${ACCOUNT_CHOICES.map((c) => `
              <button type="button" class="onb__choice ${c.type === data.choice.type ? 'active' : ''}" data-type="${c.type}">
                <span class="cat-dot" style="${tintStyle(c.color)}">${catIconSvg(accountIconKey(c.type))}</span>
                <b>${c.label}</b><span>${c.hint}</span>
              </button>`).join('')}
          </div>
          <div class="field">
            <label>Nome da conta <span class="opt">(opcional)</span></label>
            <input class="input" type="text" name="accName" maxlength="24" placeholder="${escapeHtml(data.choice.name)}" value="${escapeHtml(data.accName)}">
          </div>
          <div class="field">
            <label>Quanto tens lá hoje?</label>
            <div class="amount-field onb__amount"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" name="opening" placeholder="0" value="${escapeHtml(data.opening)}" aria-label="Saldo atual em kwanzas"></div>
          </div>
        </div>
        <div class="onb__foot"><button type="submit" class="btn btn-accent btn-block">Concluir</button></div>
      </form>`,
    // 3 · Pronto
    () => `
      <section class="onb__step onb__step--hero">
        <div class="onb__done">${iconCheck}</div>
        <h1 class="display onb__title">Tudo pronto${data.name ? `, ${escapeHtml(data.name.split(/\s+/)[0])}` : ''}!</h1>
        <p class="onb__lead">Sempre que gastares ou receberes, toca no <b class="t-accent">+</b>. O resto, a app faz por ti.</p>
        <div class="onb__foot"><button type="button" class="btn btn-accent btn-block" data-finish>Entrar</button></div>
      </section>`
  ];

  function show(n) {
    root.innerHTML = STEPS[n]();
    root.scrollTop = 0;
    qsa('[data-go]', root).forEach((b) => b.addEventListener('click', () => show(Number(b.dataset.go))));

    const form = qs('[data-step-form]', root);
    if (n === 1) {
      const skip = () => { data.name = ''; show(2); };
      qs('[data-skip-name]', root).addEventListener('click', skip);
      form.addEventListener('submit', (e) => { e.preventDefault(); data.name = form.name.value.trim(); show(2); });
      setTimeout(() => form.name.focus(), 350);
    }
    if (n === 2) {
      fitAmountInput(form.opening);
      qsa('.onb__choice', root).forEach((b) => b.addEventListener('click', () => {
        qsa('.onb__choice', root).forEach((x) => x.classList.toggle('active', x === b));
        data.choice = ACCOUNT_CHOICES.find((c) => c.type === b.dataset.type);
        form.accName.placeholder = data.choice.name;
      }));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        data.accName = form.accName.value.trim();
        data.opening = form.opening.value;
        await finishSetup(data);
        show(3);
      });
    }
    if (n === 3) qs('[data-finish]', root).addEventListener('click', close);
  }

  function close() {
    root.classList.add('is-leaving');
    document.body.classList.remove('onb-open');
    setTimeout(() => root.remove(), 380);
  }

  show(0);
}

/** Grava o nome, transforma a conta criada por omissão na conta escolhida e marca a introdução como feita. */
async function finishSetup(data) {
  if (data.name) {
    await DB.put('settings', { ...(STATE.profile || {}), key: 'profile', name: data.name, photo: STATE.profile ? STATE.profile.photo || null : null });
  }
  const opening = parseFloat(data.opening);
  const base = STATE.accounts.length === 1 ? STATE.accounts[0] : null;
  await DB.put('accounts', {
    ...(base || {}),
    id: base ? base.id : DB.uid(),
    name: data.accName || data.choice.name,
    type: data.choice.type,
    color: data.choice.color,
    openingBalance: Number.isFinite(opening) ? opening : 0
  });
  await DB.put('settings', { key: KEY, done: true, at: Date.now() });
  await loadState();
  render();
  renderTopbar();
}
