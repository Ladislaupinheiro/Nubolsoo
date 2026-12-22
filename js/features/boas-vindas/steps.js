/* =========================================================
   features/boas-vindas/steps.js — O que cada passo das boas-vindas mostra. `data`: o que já respondeste.
   ========================================================= */

import { BANKS } from '../../core/banks.js';
import { accountIconKey } from '../../core/cat-rules.js';
import { tintStyle } from '../../core/colors.js';
import { formatKzCompact } from '../../core/format.js';
import { catIconSvg } from '../../shared/cat-icons.js';
import { escapeHtml } from '../../shared/dom.js';
import { iconCheck, iconChevronLeft, iconDownload, iconUpload } from '../../shared/icons.js';
import { ACCENTS, getLook } from '../../shared/look.js';
import { brandMarkHtml } from '../../shared/widgets.js';
import { BENEFITS, CHECK } from './benefits.js';
import { canInstall, INSTALL_STEPS, isIOS } from './install.js';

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

const SHARE = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg>';
export const svg = (d) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const BAR_ICONS = [svg('<path d="m15 18-6-6 6-6"/>'), svg('<path d="m9 18 6-6-6-6"/>'), null,
  svg('<path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/>'),
  svg('<rect x="3" y="7" width="13" height="13" rx="2"/><path d="M8 4h11a2 2 0 0 1 2 2v11"/>')];

const GAINS = [
  ['c1', svg('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'), 'Abre num toque, sem procurar no navegador'],
  ['c3', svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'), 'Ecrã inteiro, sem barras do navegador'],
  ['c7', svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'), 'Os teus dados vêm contigo, tal como estão']
];

/** Os nomes das contas, sem repetir ("Banco", "Banco 2"): no resumo e ao gravar. */
export function uniqueNames(raws) {
  const used = new Set();
  return raws.map((raw) => {
    let name = raw;
    for (let j = 2; used.has(name.toLowerCase()); j += 1) name = `${raw} ${j}`;
    used.add(name.toLowerCase());
    return name;
  });
}

export const amount = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const stepHtml = (n, t, s, cls = '') => `
  <li class="${cls}"><span class="onb-steps__n"><span>${n}</span>${CHECK}</span>
    <span class="onb-steps__body"><span class="onb-steps__t">${t}</span>${s ? `<span class="onb-steps__s">${s}</span>` : ''}</span></li>`;

/** O topo de um passo: voltar, em que passo vais e a barra. */
const top = (n) => `
  <div class="onb__top">
    <button type="button" class="onb__back" data-go="${n - 1}" aria-label="Voltar">${iconChevronLeft}</button>
    <span class="onb__kicker">Passo ${n} de 3</span>
    <span class="onb__prog" aria-hidden="true">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>
  </div>`;
export const firstName = (data) => escapeHtml((data.name || '').trim().split(/\s+/)[0]);
export const chosen = (data) => KINDS.filter((k) => data.sel.includes(k.id));
export const accName = (data, k) => (k.id === 'other' ? data.otherName.trim() || k.name : k.name);
export const nextLabel = (n) => (n ? `Continuar (${n})` : 'Escolhe pelo menos uma');
const sayList = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}` : xs[0] || '');

/** O HTML de cada passo, por ordem. */
export const STEPS = [
  // 0 · O que ganhas (3 ecrãs). No app já instalado: restaurar a cópia feita no navegador.
  (data) => {
    const b = BENEFITS[data.page];
    const last = data.page === BENEFITS.length - 1;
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
        <div class="onb__dots" role="img" aria-label="Ecrã ${data.page + 1} de ${BENEFITS.length}">${BENEFITS.map((_, i) => `<i class="${i === data.page ? 'on' : ''}"></i>`).join('')}</div>
        ${last ? '<button type="button" class="btn btn-accent" data-go="1">Começar</button>'
          : '<button type="button" class="btn btn-accent" data-page-next>Continuar</button>'}
      </div>
      ${canInstall() ? '' : `
      <button type="button" class="onb__restore" data-restore>${iconUpload}Já começaste no navegador? Restaura a cópia</button>
      <input type="file" id="onbImport" accept="application/json" class="hidden" aria-hidden="true" tabindex="-1">`}
    </section>`;
  },
  // 1 · O teu nome e a tua cor
  (data) => {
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
          <b data-preview-name>${firstName(data) ? `Olá, ${firstName(data)}` : 'Olá!'}</b>
          <span>Assim fica o teu Início. Podes mudar a cor quando quiseres, nos Ajustes.</span>
        </div>
      </div>
      <div class="onb__foot"><button type="submit" class="btn btn-accent btn-block">Continuar</button></div>
    </form>`;
  },
  // 2 · Onde tens dinheiro: escolhe-se mais de um, os bancos pelo logótipo. Escolher não liga ao banco.
  (data) => `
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
  (data) => {
    const list = chosen(data);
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
  (data) => {
    const list = chosen(data);
    const total = list.reduce((s, k) => s + amount(data.vals[k.id]), 0);
    const more = canInstall();
    return `
    <section class="onb__step">
      <div class="onb__done onb__done--sm">${iconCheck}</div>
      <h1 class="display onb__title">Tudo pronto${firstName(data) ? `, ${firstName(data)}` : ''}!</h1>
      <div class="onb__sum">
        <span class="onb__sum-icons">${list.slice(0, 4).map(kindIcon).join('')}${list.length > 4 ? `<span class="onb__sum-more">+${list.length - 4}</span>` : ''}</span>
        <span class="onb__sum-body"><b>${formatKzCompact(total)}</b><span>${escapeHtml(sayList(uniqueNames(list.map((k) => accName(data, k)))))}</span></span>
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
  (data) => {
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
