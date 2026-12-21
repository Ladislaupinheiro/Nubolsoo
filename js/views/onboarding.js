/* =========================================================
   views/onboarding.js — Primeira utilização: o que ganhas (3 ecrãs, com o próprio app) → o teu nome e a tua cor
   → onde tens dinheiro (várias contas; os bancos pelo logótipo) → o saldo de cada uma → pronto (e o que já passou)
   → pôr no ecrã principal (só no navegador).
   Escolher um banco não liga o app ao banco: o que entra e sai regista-o a pessoa.
   No iPhone, o app do ecrã principal não vê os dados do Safari: o último passo guarda primeiro uma cópia, e as
   boas-vindas do app instalado oferecem restaurá-la.
   Mostra-se uma só vez (settings 'onboarding'); nunca aparece se já houver movimentos (ex.: cópia restaurada).
   Os exemplos dos 3 primeiros ecrãs são inventados (não há dados ainda).
   ========================================================= */

import { BANKS, bankOf } from '../core/banks.js';
import { accountIconKey, catIconSvg } from '../core/cat-icons.js';
import { tintStyle } from '../core/colors.js';
import { CATEGORY_PALETTE } from '../core/constants.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { formatKzCompact } from '../core/format.js';
import { iconAlert, iconCheck, iconChevronLeft, iconDownload, iconLock, iconRepeat, iconShield, iconUpload, iconUsers } from '../core/icons.js';
import { ACCENTS, getLook, setLook } from '../core/look.js';
import { STATE, loadState } from '../core/state.js';
import { startPastOps } from '../core/past.js';
import { exportData, importDataFromFile } from '../data-io.js';
import { render } from '../router.js';
import { trapFocus } from '../ui/a11y.js';
import { onSubmit, saving } from '../ui/form.js';
import { heroMonthHtml } from '../ui/viz.js';
import { brandMarkHtml, fitAmountInput } from '../ui/widgets.js';
import { INSTALL_STEPS, canInstall, installLater, isIOS } from './install.js';
import { renderTopbar } from './topbar.js';

const KEY = 'onboarding';

/** Onde pode estar o dinheiro (escolhe-se mais de um). Os bancos vêm de core/banks.js, com o logótipo. */
const KINDS = [
  { id: 'cash', type: 'cash', label: 'Dinheiro', name: 'Dinheiro', hint: 'Na carteira, em casa', color: 'c6' },
  ...BANKS.map((b) => ({ id: b.key, type: 'bank', bank: b.key, label: b.name, name: b.name, hint: 'Conta no banco', logo: b.logo })),
  { id: 'other', type: 'bank', label: 'Outro banco', name: 'Banco', hint: 'Outro banco', color: 'c1' },
  { id: 'wallet', type: 'wallet', label: 'Carteira digital', name: 'Carteira digital', hint: 'Multicaixa Express, outra', color: 'c4' }
];
/** O ícone de cada sítio: o logótipo do banco, ou o ícone do tipo na sua cor. */
const kindIcon = (k) => (k.logo
  ? `<span class="cat-dot cat-dot--logo"><img src="${k.logo}" alt="" width="46" height="46" decoding="async"></span>`
  : `<span class="cat-dot" style="${tintStyle(k.color)}">${catIconSvg(accountIconKey(k.type))}</span>`);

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

/* ----------------------- Os passos ----------------------- */
const SHARE = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg>';
const svg = (d) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const BAR_ICONS = [svg('<path d="m15 18-6-6 6-6"/>'), svg('<path d="m9 18 6-6-6-6"/>'), null,
  svg('<path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/>'),
  svg('<rect x="3" y="7" width="13" height="13" rx="2"/><path d="M8 4h11a2 2 0 0 1 2 2v11"/>')];
const GAINS = [
  ['c1', svg('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'), 'Abre num toque, sem procurar no navegador'],
  ['c3', svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'), 'Ecrã inteiro, sem barras do navegador'],
  ['c7', svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'), 'Os teus dados vêm contigo, tal como estão']
];
/** Os nomes das contas, sem repetir ("Banco", "Banco 2"): no resumo e ao gravar. */
function uniqueNames(raws) {
  const used = new Set();
  return raws.map((raw) => {
    let name = raw;
    for (let j = 2; used.has(name.toLowerCase()); j += 1) name = `${raw} ${j}`;
    used.add(name.toLowerCase());
    return name;
  });
}
const amount = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const stepHtml = (n, t, s, cls = '') => `
  <li class="${cls}"><span class="onb-steps__n"><span>${n}</span>${CHECK}</span>
    <span class="onb-steps__body"><span class="onb-steps__t">${t}</span>${s ? `<span class="onb-steps__s">${s}</span>` : ''}</span></li>`;

export function startOnboarding() {
  if (qs('#onboarding')) return;
  const firstAcc = STATE.accounts[0];
  const data = {
    name: STATE.profile.name || '',
    sel: ['cash'], // onde tens dinheiro (ids de KINDS)
    vals: { cash: firstAcc && firstAcc.openingBalance ? String(firstAcc.openingBalance) : '' },
    otherName: '',
    past: false,
    saved: false // a cópia para levar para o app do ecrã principal (iPhone)
  };
  let page = 0; // qual dos 3 ecrãs do passo 0
  const root = el(`<div class="onb" id="onboarding" role="dialog" aria-modal="true" aria-label="Boas-vindas" tabindex="-1"></div>`);
  document.body.appendChild(root);
  document.body.classList.add('onb-open');
  const release = trapFocus(root);

  const top = (n) => `
    <div class="onb__top">
      <button type="button" class="onb__back" data-go="${n - 1}" aria-label="Voltar">${iconChevronLeft}</button>
      <span class="onb__kicker">Passo ${n} de 3</span>
      <span class="onb__prog" aria-hidden="true">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>
    </div>`;
  const firstName = () => escapeHtml((data.name || '').trim().split(/\s+/)[0]);
  const chosen = () => KINDS.filter((k) => data.sel.includes(k.id));
  const accName = (k) => (k.id === 'other' ? data.otherName.trim() || k.name : k.name);
  const nextLabel = (n) => (n ? `Continuar (${n})` : 'Escolhe pelo menos uma');
  const sayList = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}` : xs[0] || '');

  const STEPS = [
    // 0 · O que ganhas (3 ecrãs). No app já instalado: restaurar a cópia feita no navegador.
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
        ${canInstall() ? '' : `
        <button type="button" class="onb__restore" data-restore>${iconUpload}Já começaste no navegador? Restaura a cópia</button>
        <input type="file" id="onbImport" accept="application/json" class="hidden" aria-hidden="true" tabindex="-1">`}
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
    // 2 · Onde tens dinheiro: escolhe-se mais de um, os bancos pelo logótipo. Escolher não liga ao banco.
    () => `
      <form class="onb__step" data-step-form="2">
        ${top(2)}
        <h1 class="display onb__title">Onde tens dinheiro?</h1>
        <p class="onb__lead">Escolhe todas as que tens. Não ligamos ao teu banco: tu é que registas o que entra e sai.</p>
        <div class="onb__body">
          <div class="onb__kinds" role="group" aria-label="Onde tens dinheiro">
            ${KINDS.map((k) => `
              <button type="button" class="onb__kind" data-kind="${k.id}" aria-pressed="${data.sel.includes(k.id)}">
                ${kindIcon(k)}<span class="onb__kind-name">${k.label}</span><span class="onb__kind-check">${CHECK}</span>
              </button>`).join('')}
          </div>
          <p class="onb__note">Podes juntar ou tirar contas depois, nos Ajustes.</p>
        </div>
        <div class="onb__foot"><button type="submit" class="btn btn-accent btn-block" data-next${data.sel.length ? '' : ' disabled'}>${nextLabel(data.sel.length)}</button></div>
      </form>`,
    // 3 · O saldo de hoje em cada uma, com o total
    () => {
      const list = chosen();
      return `
      <form class="onb__step" data-step-form="3">
        ${top(3)}
        <h1 class="display onb__title">${list.length > 1 ? 'Quanto tens em cada uma hoje?' : 'Quanto tens lá hoje?'}</h1>
        <p class="onb__lead">Um valor aproximado chega. Acertas depois, quando quiseres.</p>
        <div class="onb__body">
          <div class="onb__bals">
            ${list.map((k) => `
              <div class="onb__bal">
                ${kindIcon(k)}
                <span class="onb__bal-body">
                  ${k.id === 'other'
    ? `<input class="onb__bal-name" type="text" name="otherName" value="${escapeHtml(data.otherName)}" placeholder="Nome do banco" maxlength="30" autocomplete="off" aria-label="Nome do banco">`
    : `<b>${k.label}</b>`}
                  <span>${k.hint}</span>
                </span>
                <label class="onb__bal-amt"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" name="v-${k.id}" placeholder="0" value="${escapeHtml(data.vals[k.id] || '')}" aria-label="Saldo de hoje em ${escapeHtml(k.label)}, em kwanzas"></label>
              </div>`).join('')}
          </div>
          ${list.length > 1 ? '<div class="onb__total" aria-live="polite"><span>Tens no total</span><b data-total></b><span data-count></span></div>' : ''}
        </div>
        <div class="onb__foot"><button type="submit" class="btn btn-accent btn-block">Concluir</button></div>
      </form>`;
    },
    // 4 · Pronto: o resumo e o que já passou (a escolha é explícita: registar o passado ou começar de hoje)
    () => {
      const list = chosen();
      const total = list.reduce((s, k) => s + amount(data.vals[k.id]), 0);
      const more = canInstall();
      return `
      <section class="onb__step">
        <div class="onb__done onb__done--sm">${iconCheck}</div>
        <h1 class="display onb__title">Tudo pronto${firstName() ? `, ${firstName()}` : ''}!</h1>
        <div class="onb__sum">
          <span class="onb__sum-icons">${list.slice(0, 4).map(kindIcon).join('')}${list.length > 4 ? `<span class="onb__sum-more">+${list.length - 4}</span>` : ''}</span>
          <span class="onb__sum-body"><b>${formatKzCompact(total)}</b><span>${escapeHtml(sayList(uniqueNames(list.map(accName))))}</span></span>
        </div>
        <p class="onb__ask">Já tinhas movimentos antes de hoje que queiras registar?</p>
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
        <div class="onb__foot">
          <button type="button" class="btn btn-accent btn-block" data-finish>${more ? 'Continuar' : 'Entrar'}</button>
          ${more ? '<p class="onb__note">Falta um passo: pôr o app no ecrã principal.</p>' : ''}
        </div>
      </section>`;
    },
    // 5 · Pôr no ecrã principal (só no navegador). No iPhone, o app instalado começa vazio: primeiro a cópia.
    () => {
      const ios = isIOS();
      const ask = !ios && !!window.deferredInstallPrompt;
      const head = `
        <div class="onb__top"><span class="onb__kicker">Último passo</span></div>
        <h1 class="display onb__title">Põe o Nubolso no ecrã principal</h1>
        <p class="onb__lead">Abre num toque, em ecrã inteiro, como os outros apps.</p>`;
      const later = (main) => `<button type="button" class="btn ${main ? 'btn-accent' : 'btn-ghost'} btn-block" data-later>Continuar no navegador</button>`;
      if (ios) {
        return `
      <section class="onb__step">
        ${head}
        <div class="onb-ig" aria-hidden="true">
          <div class="onb-ig__url"><img src="icons/apple-touch-icon.png" alt="" width="22" height="22">nubolso</div>
          <div class="onb-ig__bar">${BAR_ICONS.map((x) => (x ? `<i>${x}</i>` : `<b>${SHARE}</b>`)).join('')}</div>
        </div>
        <ol class="onb-steps">
          ${data.saved ? stepHtml(1, '<b>Cópia guardada</b>', 'Agora segue os passos 2 a 4.', 'is-done')
    : stepHtml(1, '<b>Guarda uma cópia</b>', 'No iPhone, o app do ecrã principal começa vazio. A cópia leva tudo para lá.', 'is-on')}
          ${stepHtml(2, `Toca em <b>Partilhar</b> ${SHARE} no Safari`)}
          ${stepHtml(3, 'Escolhe <b>Adicionar ao ecrã principal</b>')}
          ${stepHtml(4, 'Abre o Nubolso e toca em <b>Restaura a cópia</b>')}
        </ol>
        <div class="onb__foot">
          ${data.saved ? `<p class="onb__saved" role="status">${CHECK}Cópia guardada</p>` : `<button type="button" class="btn btn-accent btn-block" data-save>${iconDownload}Guardar a cópia</button>`}
          ${later(false)}
        </div>
      </section>`;
      }
      return `
      <section class="onb__step">
        ${head}
        <div class="onb-app" aria-hidden="true">
          <img src="icons/apple-touch-icon.png" alt="" width="64" height="64">
          <span class="onb-app__name"><b>Nubolso</b><small>nubolso</small></span>
          <span class="onb-app__acts"><i>Cancelar</i><b>Instalar</b></span>
        </div>
        ${ask ? `<ul class="onb-gains">${GAINS.map(([c, ic, t]) => `<li><span class="cat-dot" style="${tintStyle(c)}">${ic}</span>${t}</li>`).join('')}</ul>`
    : `<ol class="onb-steps">${INSTALL_STEPS.android.map((s, i) => stepHtml(i + 1, s.t, s.s)).join('')}</ol>`}
        <div class="onb__foot">
          ${ask ? '<button type="button" class="btn btn-accent btn-block" data-install>Instalar</button>' : ''}
          ${later(!ask)}
        </div>
      </section>`;
    }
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
      // O app do ecrã principal (iPhone) não vê os dados do navegador: traz-se a cópia feita lá.
      const restore = qs('[data-restore]', root);
      if (restore) {
        const input = qs('#onbImport', root);
        restore.addEventListener('click', () => input.click());
        input.addEventListener('change', () => {
          const file = input.files[0];
          input.value = '';
          if (file) saving(async () => { if (await importDataFromFile(file)) close(); });
        });
      }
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
      const next = qs('[data-next]', root);
      qsa('.onb__kind', root).forEach((b) => b.addEventListener('click', () => {
        const id = b.dataset.kind;
        const on = !data.sel.includes(id);
        data.sel = on ? [...data.sel, id] : data.sel.filter((x) => x !== id);
        b.setAttribute('aria-pressed', String(on));
        next.disabled = !data.sel.length;
        next.textContent = nextLabel(data.sel.length);
      }));
      form.addEventListener('submit', (e) => { e.preventDefault(); if (data.sel.length) show(3); });
    }
    if (n === 3) {
      const inputs = qsa('input[name^="v-"]', root);
      inputs.forEach(fitAmountInput);
      const total = qs('[data-total]', root);
      const sync = () => {
        inputs.forEach((i) => { data.vals[i.name.slice(2)] = i.value; });
        if (total) {
          total.textContent = formatKzCompact(inputs.reduce((s, i) => s + amount(i.value), 0));
          qs('[data-count]', root).textContent = `em ${inputs.length} contas`;
        }
      };
      inputs.forEach((i) => i.addEventListener('input', sync));
      sync();
      const other = form.otherName;
      if (other) other.addEventListener('input', () => { data.otherName = other.value; });
      onSubmit(form, async () => {
        sync();
        await finishSetup(data, chosen(), accName);
        show(4);
      });
    }
    if (n === 4) {
      qsa('.onb__choice', root).forEach((b) => b.addEventListener('click', () => {
        qsa('.onb__choice', root).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        data.past = b.dataset.past === '1';
      }));
      qs('[data-finish]', root).addEventListener('click', async () => {
        // Registar o que já passou: os saldos que indicaste ficam fixos no fim de ontem (core/past.js).
        if (data.past) { await DB.batch(startPastOps()); await loadState(); render(); }
        if (canInstall()) show(5); else close();
      });
    }
    if (n === 5) {
      qs('[data-later]', root).addEventListener('click', () => { installLater(); close(); });
      const save = qs('[data-save]', root);
      if (save) save.addEventListener('click', () => saving(async () => { if (await exportData()) { data.saved = true; show(5); } }));
      const install = qs('[data-install]', root);
      if (install) {
        install.addEventListener('click', async () => {
          const ask = window.deferredInstallPrompt;
          window.deferredInstallPrompt = null;
          try { if (ask) { await ask.prompt(); if (ask.userChoice) await ask.userChoice; } } catch (e) { /* o sistema recusou: o convite fica no Início */ }
          close();
        });
      }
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

/**
 * Grava o nome, as contas escolhidas (a primeira é a conta criada por omissão, com o mesmo id; as outras são novas)
 * e marca a introdução como feita. Cada conta fica com uma cor sua.
 */
async function finishSetup(data, list, accName) {
  const base = STATE.accounts[0];
  const usedColors = new Set();
  const names = uniqueNames(list.map(accName));
  const accounts = list.map((k, i) => {
    const color = k.color && !usedColors.has(k.color) ? k.color : CATEGORY_PALETTE.find((c) => !usedColors.has(c)) || 'c1';
    usedColors.add(color);
    const name = names[i];
    const reuse = i === 0 && base;
    const rec = { ...(reuse ? base : {}), id: reuse ? base.id : DB.uid(), name, type: k.type, color, openingBalance: amount(data.vals[k.id]) };
    // O banco escolhido dá o logótipo; "Outro banco" com nome de banco conhecido guarda-se como "nenhum" (como nos Ajustes).
    if (k.bank) rec.bank = k.bank;
    else if (k.type === 'bank' && bankOf({ name })) rec.bank = '';
    else delete rec.bank;
    return ['put', 'accounts', rec];
  });
  await DB.batch([
    ...(data.name ? [['put', 'settings', { ...(STATE.profile || {}), key: 'profile', name: data.name, photo: STATE.profile ? STATE.profile.photo || null : null }]] : []),
    ...accounts,
    ['put', 'settings', { key: KEY, done: true, at: Date.now() }]
  ]);
  await loadState();
  render();
  renderTopbar();
}
