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
import { trapFocus } from '../ui/a11y.js';
import { onSubmit } from '../ui/form.js';
import { brandMarkHtml, fitAmountInput } from '../ui/widgets.js';
import { renderTopbar } from './topbar.js';

const KEY = 'onboarding';

const ACCOUNT_CHOICES = [
  { type: 'cash', label: 'Dinheiro', hint: 'Na carteira', name: 'Dinheiro', color: 'c6' },
  { type: 'bank', label: 'Banco', hint: 'Conta bancária', name: 'Banco', color: 'c1' },
  { type: 'wallet', label: 'Digital', hint: 'Multicaixa Express…', name: 'Carteira digital', color: 'c4' }
];

/** Deve mostrar-se? Só numa app ainda vazia (com a conta por omissão, que as boas-vindas transformam na tua) e nunca concluída. */
export async function shouldOnboard() {
  if (STATE.transactions.length > 0 || STATE.accounts.length > 1) return false;
  const s = await DB.get('settings', KEY);
  return !(s && s.done);
}

export function startOnboarding() {
  if (qs('#onboarding')) return;
  const firstAcc = STATE.accounts[0];
  const data = {
    name: STATE.profile.name || '',
    choice: ACCOUNT_CHOICES[0],
    opening: firstAcc && firstAcc.openingBalance ? String(firstAcc.openingBalance) : ''
  };
  const root = el(`<div class="onb" id="onboarding" role="dialog" aria-modal="true" aria-label="Boas-vindas" tabindex="-1"></div>`);
  document.body.appendChild(root);
  document.body.classList.add('onb-open');
  const release = trapFocus(root);

  const back = (n) => `<button type="button" class="onb__back" data-go="${n}" aria-label="Voltar">${iconChevronLeft}</button>`;
  // Passo n de 2: o texto e duas barras (a lima marca onde estás).
  const progress = (n) => `<div class="onb__progress" aria-hidden="true"><i class="on"></i><i class="${n >= 2 ? 'on' : ''}"></i></div><p class="onb__kicker">Passo ${n} de 2</p>`;

  const STEPS = [
    // 0 · Boas-vindas
    () => `
      <section class="onb__step onb__step--hero">
        <div class="onb__art">${brandMarkHtml()}</div>
        <h1 class="display onb__title">Nubolso</h1>
        <p class="onb__lead">O teu dinheiro, claro e tranquilo.</p>
        <ul class="onb__feats">
          <li><span class="onb__feat-ic">${iconPlus}</span><div><b>Regista em segundos</b><span>Um toque no + e está feito.</span></div></li>
          <li><span class="onb__feat-ic">${iconTrend}</span><div><b>Vê para onde vai</b><span>Respostas simples: sobra dinheiro? Chega até ao fim do mês?</span></div></li>
          <li><span class="onb__feat-ic">${iconShield}</span><div><b>Só teu</b><span>Fica tudo neste telemóvel. Mais ninguém vê.</span></div></li>
        </ul>
        <div class="onb__foot"><button type="button" class="btn btn-accent btn-block" data-go="1">Começar</button></div>
      </section>`,
    // 1 · Nome
    () => `
      <form class="onb__step" data-step-form="1">
        ${back(0)}
        ${progress(1)}
        <h1 class="display onb__title">Como te chamas?</h1>
        <p class="onb__lead">Para o app te tratar pelo nome.</p>
        <div class="onb__body">
          <input class="input input--xl" type="text" name="name" placeholder="O teu nome" maxlength="30" autocomplete="given-name" enterkeyhint="next" aria-label="O teu nome" value="${escapeHtml(data.name)}">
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
        ${progress(2)}
        <h1 class="display onb__title">Onde está o teu dinheiro?</h1>
        <p class="onb__lead">Começa pela que usas mais. As outras juntas depois, em Ajustes.</p>
        <div class="onb__body">
          <div class="onb__choices" role="group" aria-label="Onde está o teu dinheiro?">
            ${ACCOUNT_CHOICES.map((c) => `
              <button type="button" class="onb__choice ${c.type === data.choice.type ? 'active' : ''}" data-type="${c.type}">
                <span class="cat-dot" style="${tintStyle(c.color)}">${catIconSvg(accountIconKey(c.type))}</span>
                <b>${c.label}</b><span>${c.hint}</span>
              </button>`).join('')}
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
        <p class="onb__lead">Sempre que gastares ou receberes, toca no <b>+</b>. O resto, o app faz por ti.</p>
        <div class="onb__foot"><button type="button" class="btn btn-accent btn-block" data-finish>Entrar</button></div>
      </section>`
  ];

  function show(n) {
    root.innerHTML = STEPS[n]();
    root.scrollTop = 0;
    const title = qs('h1', root);
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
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
      }));
      onSubmit(form, async () => {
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
    release();
    setTimeout(() => root.remove(), 320);
  }

  show(0);
}

/** Grava o nome, transforma a conta criada por omissão na conta escolhida e marca a introdução como feita. */
async function finishSetup(data) {
  const opening = parseFloat(data.opening);
  await DB.batch([
    ...(data.name ? [['put', 'settings', { ...(STATE.profile || {}), key: 'profile', name: data.name, photo: STATE.profile ? STATE.profile.photo || null : null }]] : []),
    ['put', 'accounts', {
      ...STATE.accounts[0],
      name: data.choice.name,
      type: data.choice.type,
      color: data.choice.color,
      openingBalance: Number.isFinite(opening) ? opening : 0
    }],
    ['put', 'settings', { key: KEY, done: true, at: Date.now() }]
  ]);
  await loadState();
  render();
  renderTopbar();
}
