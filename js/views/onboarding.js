/* =========================================================
   views/onboarding.js — Primeira utilização: o que ganhas (3 ecrãs, com o próprio app) → o teu nome e a tua cor
   → a primeira conta e o saldo → pronto.
   Mostra-se uma só vez (settings 'onboarding'); nunca aparece se já houver movimentos (ex.: cópia restaurada).
   Os exemplos dos 3 primeiros ecrãs são inventados (não há dados ainda).
   ========================================================= */

import { accountIconKey, catIconSvg } from '../core/cat-icons.js';
import { tintStyle } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { iconAlert, iconCheck, iconChevronLeft, iconLock, iconRepeat, iconShield, iconUsers } from '../core/icons.js';
import { ACCENTS, getLook, setLook } from '../core/look.js';
import { STATE, loadState } from '../core/state.js';
import { startPastOps } from '../core/past.js';
import { render } from '../router.js';
import { trapFocus } from '../ui/a11y.js';
import { onSubmit } from '../ui/form.js';
import { heroMonthHtml } from '../ui/viz.js';
import { brandMarkHtml, fitAmountInput } from '../ui/widgets.js';
import { renderTopbar } from './topbar.js';

const KEY = 'onboarding';

const ACCOUNT_CHOICES = [
  { type: 'cash', label: 'Dinheiro', hint: 'Na carteira, em casa', name: 'Dinheiro', color: 'c6' },
  { type: 'bank', label: 'Banco', hint: 'BAI, BFA, BIC e outros', name: 'Banco', color: 'c1' },
  { type: 'wallet', label: 'Digital', hint: 'Multicaixa Express, outra', name: 'Carteira digital', color: 'c4' }
];

/** No fim: começar de hoje ou registar também o que já passou. */
const START_CHOICES = [
  { past: false, icon: 'sprout', color: 'c4', label: 'Começar a partir de hoje', hint: 'Registas o que gastas e recebes daqui para a frente.' },
  { past: true, icon: 'receipt', color: 'c2', label: 'Registar também o que já passou', hint: 'Ex.: o que gastaste desde o início do mês. O saldo que indicaste não muda.' }
];

/** Deve mostrar-se? Só numa app ainda vazia (com a conta por omissão, que as boas-vindas transformam na tua) e nunca concluída. */
export async function shouldOnboard() {
  if (STATE.transactions.length > 0 || STATE.accounts.length > 1) return false;
  const s = await DB.get('settings', KEY);
  return !(s && s.done);
}

/* ----------------------- O que ganhas: 3 ecrãs com o próprio app (exemplos inventados) ----------------------- */
const CHECK = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const TARGET = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/></svg>';

function demoMonth() {
  const real = [1950, 1950, 1925, 1905, 1868, 1690, 1676, 1668, 1640, 1622, 1612, 1610, 1602, 1600, 1720, 1716, 1712, 1706, 1700, 1698, 1772].map((x) => x * 1000);
  const fc = [[20, 1772], [22, 1758], [25, 1744], [27, 1712], [29, 1676], [31, 1650]];
  const future = [];
  for (let d = 21; d <= 31; d++) {
    const i = fc.findIndex(([day]) => day >= d);
    const [d0, v0] = fc[i - 1], [d1, v1] = fc[i];
    future.push({ day: d, value: Math.round((v0 + ((v1 - v0) * (d - d0)) / (d1 - d0)) * 1000) });
  }
  const marks = [22, 25].map((day) => future.find((f) => f.day === day));
  return heroMonthHtml(real, future, marks, { days: 31, ink: 'var(--ink)', fill: 'var(--accent-fill)', aria: 'Exemplo: o saldo do mês e a previsão até dia 31' });
}

const BENEFITS = [
  {
    title: 'Sabes hoje se o dinheiro chega ao fim do mês.',
    text: 'Juntas o que entra, o que sai e o que se repete. O app faz as contas e mostra-te o dia 31 antes de lá chegares.',
    visual: () => `
      <div class="hero hero--accent onb-demo" aria-hidden="true">
        <div class="hero__top"><span>Tens agora</span></div>
        <div class="hero__value"><span class="cur">Kz</span>1.772.300</div>
        <div class="in-chart">${demoMonth()}</div>
        <div class="in-axis"><span>1 dez</span><span class="in-axis__today" style="left:64.5%">hoje</span><span>31 dez</span></div>
        <p class="in-hero__answer">${CHECK}<span>Chega ao dia 31 com <b>~1,65 M</b></span></p>
        <div class="onb-demo__chips">${['Salário dia 25', 'Renda dia 5', 'Internet dia 12'].map((s) => `<span>${iconRepeat}${s}</span>`).join('')}</div>
      </div>`
  },
  {
    title: 'Vês para onde vai cada kwanza.',
    text: 'Cada gasto ganha cor e categoria. Num olhar percebes o que pesa e o que mudou face ao normal.',
    visual: () => `
      <div class="card onb-demo" aria-hidden="true">
        <div class="in-head"><p class="in-head__q">Para onde foi em dezembro</p><b>481 mil</b></div>
        <div class="segbar onb-demo__bar">${[[215, 'c1'], [65, 'c7'], [52, 'c4'], [36, 'c8'], [113, 'c0']].map(([x, c]) => `<span style="flex:${x} 1 0;background:var(--${c})"></span>`).join('')}</div>
        <div class="in-rows">
          ${[['home', 'c1', 'Moradia', 'como sempre', '215 mil'], ['heart', 'c7', 'Apoio a pessoas', `<span class="in-todo__when--warn">${iconAlert}o dobro do normal</span>`, '65 mil'], ['cart', 'c4', 'Alimentação', 'um pouco menos', '52 mil']]
            .map(([ic, c, n, s, x]) => `<div class="list-item"><span class="cat-dot" style="${tintStyle(c)}">${catIconSvg(ic)}</span><span class="list-item__body"><b class="list-item__title">${n}</b><span class="list-item__sub">${s}</span></span><b class="list-item__amount">${x}</b></div>`).join('')}
        </div>
      </div>`
  },
  {
    title: 'Guardas para o que importa e nada fica esquecido.',
    text: 'Reserva, metas e investimentos num só sítio. Kilapes e apoio com datas e lembretes.',
    visual: () => `
      <div class="onb-demo onb-demo--grid" aria-hidden="true">
        <div class="tile tile--res onb-demo__res">${iconShield}
          <svg class="in-ring" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="none" stroke="var(--ink)" stroke-opacity=".2" stroke-width="8"/><circle cx="32" cy="32" r="28" fill="none" stroke="var(--ink)" stroke-width="8" stroke-linecap="round" stroke-dasharray="123 176" transform="rotate(-90 32 32)"/></svg>
          <b class="tile__value">2,8 meses</b><span class="tile__sub">de reserva para imprevistos</span></div>
        <div class="onb-demo__col">
          <div class="tile tile--pou">${TARGET}<b>Viagem</b><span class="bar"><i style="--w:34%"></i></span><span class="tile__sub">304 de 900 mil</span></div>
          <div class="tile tile--out">${iconUsers}<b>Sr. Kiala deve-te 12 mil</b><span class="tile__sub">lembrar no dia 13</span></div>
        </div>
      </div>
      <p class="onb-demo__lock">${iconLock}<span>Sem conta nem internet. Os dados ficam só neste telemóvel.</span></p>`
  }
];

export function startOnboarding() {
  if (qs('#onboarding')) return;
  const firstAcc = STATE.accounts[0];
  const data = {
    name: STATE.profile.name || '',
    choice: ACCOUNT_CHOICES[0],
    opening: firstAcc && firstAcc.openingBalance ? String(firstAcc.openingBalance) : '',
    past: false
  };
  let page = 0; // qual dos 3 ecrãs do passo 0
  const root = el(`<div class="onb" id="onboarding" role="dialog" aria-modal="true" aria-label="Boas-vindas" tabindex="-1"></div>`);
  document.body.appendChild(root);
  document.body.classList.add('onb-open');
  const release = trapFocus(root);

  const top = (n) => `
    <div class="onb__top">
      <button type="button" class="onb__back" data-go="${n - 1}" aria-label="Voltar">${iconChevronLeft}</button>
      <span class="onb__kicker">Passo ${n} de 2</span>
    </div>`;
  const firstName = () => escapeHtml((data.name || '').trim().split(/\s+/)[0]);

  const STEPS = [
    // 0 · O que ganhas (3 ecrãs)
    () => {
      const b = BENEFITS[page];
      const last = page === BENEFITS.length - 1;
      return `
      <section class="onb__step onb__step--benefit">
        <div class="onb__top">
          <span class="onb__brand">${brandMarkHtml()}<b>nubolso</b></span>
          ${last ? '' : '<button type="button" class="onb__skip" data-go="1">Saltar</button>'}
        </div>
        <div class="onb__visual">${b.visual()}</div>
        <h1 class="display onb__title">${b.title}</h1>
        <p class="onb__lead">${b.text}</p>
        <div class="onb__foot onb__foot--row">
          <div class="onb__dots" role="img" aria-label="Ecrã ${page + 1} de ${BENEFITS.length}">${BENEFITS.map((_, i) => `<i class="${i === page ? 'on' : ''}"></i>`).join('')}</div>
          ${last ? '<button type="button" class="btn btn-accent" data-go="1">Começar</button>'
            : '<button type="button" class="btn btn-accent" data-page-next>Continuar</button>'}
        </div>
      </section>`;
    },
    // 1 · O teu nome e a tua cor
    () => {
      const accent = getLook().accent;
      return `
      <form class="onb__step" data-step-form="1">
        ${top(1)}
        <h1 class="display onb__title">Vamos fazer o app à tua medida.</h1>
        <div class="onb__body">
          <div class="field">
            <label for="onbName">Como te chamamos?</label>
            <input class="input" id="onbName" type="text" name="name" placeholder="O teu nome" maxlength="30" autocomplete="given-name" enterkeyhint="next" value="${escapeHtml(data.name)}">
          </div>
          <div class="field">
            <label id="onbAccent">Escolhe a tua cor</label>
            <div class="accent-pick" role="group" aria-labelledby="onbAccent">
              ${ACCENTS.map((a) => `
                <button type="button" class="accent-swatch" data-accent="${a.id}" aria-pressed="${a.id === accent}" aria-label="Cor ${a.name}">
                  <span class="accent-swatch__dot" style="--sw:${a.fill}">${CHECK}</span>${a.name}
                </button>`).join('')}
            </div>
          </div>
          <div class="onb__preview" aria-live="polite">
            <b data-preview-name>${firstName() ? `Olá, ${firstName()}` : 'Olá!'}</b>
            <span>Assim fica o teu Início. Podes mudar a cor quando quiseres, nos Ajustes.</span>
          </div>
        </div>
        <div class="onb__foot"><button type="submit" class="btn btn-accent btn-block">Continuar</button></div>
      </form>`;
    },
    // 2 · Primeira conta
    () => `
      <form class="onb__step" data-step-form="2">
        ${top(2)}
        <h1 class="display onb__title">Onde está o teu dinheiro?</h1>
        <div class="onb__body">
          <div class="onb__choices" role="group" aria-label="Onde está o teu dinheiro?">
            ${ACCOUNT_CHOICES.map((c) => `
              <button type="button" class="onb__choice" data-type="${c.type}" aria-pressed="${c.type === data.choice.type}">
                <span class="cat-dot" style="${tintStyle(c.color)}">${catIconSvg(accountIconKey(c.type))}</span>
                <span class="onb__choice-body"><b>${c.label}</b><span>${c.hint}</span></span>
                <span class="onb__choice-check">${CHECK}</span>
              </button>`).join('')}
          </div>
          <div class="field">
            <label for="onbOpening">Quanto tens lá hoje?</label>
            <div class="onb__amount"><span class="cur">Kz</span><input id="onbOpening" type="number" inputmode="decimal" step="0.01" min="0" name="opening" placeholder="0" value="${escapeHtml(data.opening)}" aria-label="Saldo atual em kwanzas"></div>
          </div>
        </div>
        <div class="onb__foot"><button type="submit" class="btn btn-accent btn-block">Concluir</button></div>
      </form>`,
    // 3 · Pronto: e o que já passou? A escolha é explícita (registar o passado ou começar de hoje).
    () => `
      <section class="onb__step">
        <div class="onb__done onb__done--sm">${iconCheck}</div>
        <h1 class="display onb__title">Tudo pronto${firstName() ? `, ${firstName()}` : ''}!</h1>
        <p class="onb__lead">Já tinhas movimentos antes de hoje que queiras registar?</p>
        <div class="onb__body">
          <div class="onb__choices" role="group" aria-label="Por onde começas">
            ${START_CHOICES.map((c) => `
              <button type="button" class="onb__choice" data-past="${c.past ? 1 : 0}" aria-pressed="${c.past === data.past}">
                <span class="cat-dot" style="${tintStyle(c.color)}">${catIconSvg(c.icon)}</span>
                <span class="onb__choice-body"><b>${c.label}</b><span>${c.hint}</span></span>
                <span class="onb__choice-check">${CHECK}</span>
              </button>`).join('')}
          </div>
        </div>
        <div class="onb__foot"><button type="button" class="btn btn-accent btn-block" data-finish>Entrar</button></div>
      </section>`
  ];

  function show(n) {
    root.innerHTML = STEPS[n]();
    root.scrollTop = 0;
    const title = qs('h1', root);
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
    qsa('[data-go]', root).forEach((b) => b.addEventListener('click', () => {
      const to = Number(b.dataset.go);
      if (to === 0) page = BENEFITS.length - 1; // voltar das perguntas leva ao último ecrã
      show(to);
    }));

    const form = qs('[data-step-form]', root);
    if (n === 0) {
      const next = qs('[data-page-next]', root);
      if (next) next.addEventListener('click', () => { page += 1; show(0); });
    }
    if (n === 1) {
      const preview = qs('[data-preview-name]', root);
      form.name.addEventListener('input', () => {
        data.name = form.name.value;
        preview.textContent = firstName() ? `Olá, ${(data.name || '').trim().split(/\s+/)[0]}` : 'Olá!';
      });
      // A cor muda já, no app inteiro: vês como fica antes de continuar.
      qsa('.accent-swatch', root).forEach((b) => b.addEventListener('click', () => {
        setLook({ accent: b.dataset.accent });
        qsa('.accent-swatch', root).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      }));
      form.addEventListener('submit', (e) => { e.preventDefault(); data.name = form.name.value.trim(); show(2); });
      setTimeout(() => form.name.focus({ preventScroll: true }), 350);
    }
    if (n === 2) {
      fitAmountInput(form.opening);
      qsa('.onb__choice', root).forEach((b) => b.addEventListener('click', () => {
        qsa('.onb__choice', root).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        data.choice = ACCOUNT_CHOICES.find((c) => c.type === b.dataset.type);
      }));
      onSubmit(form, async () => {
        data.opening = form.opening.value;
        await finishSetup(data);
        show(3);
      });
    }
    if (n === 3) {
      qsa('.onb__choice', root).forEach((b) => b.addEventListener('click', () => {
        qsa('.onb__choice', root).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        data.past = b.dataset.past === '1';
      }));
      qs('[data-finish]', root).addEventListener('click', async () => {
        // Registar o que já passou: o saldo que indicaste fica fixo no fim de ontem (core/past.js).
        if (data.past) { await DB.batch(startPastOps()); await loadState(); render(); }
        close();
      });
    }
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
