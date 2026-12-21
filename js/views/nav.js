/* =========================================================
   views/nav.js — Navegação: a barra inferior pelos pilares (Início, Movimentos, Futuro, Pessoas)
   e os Ajustes (pelo avatar do Início): o perfil, o cartão "Personalizar" (Aparência e O teu Início),
   o teu dinheiro e a segurança e os dados. Aparência, O teu Início e Os teus dados são páginas
   (#/ajustes/<página>, UI.setPage) com ‹ voltar aos Ajustes. Apagar tudo fica escondido em
   Os teus dados › Mais opções, e pede uma cópia primeiro, a palavra escrita e o dedo no botão.
   ========================================================= */

import { NAV_ITEMS, SET_PAGES, THEME_LABELS } from '../core/constants.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import {
  icon, iconAlert, iconCalendar, iconCheck, iconChevronRight, iconDownload, iconHome, iconLock, iconPlus, iconRepeat,
  iconSwap, iconTag, iconTrash, iconUpload, iconUsers, iconWallet
} from '../core/icons.js';
import { catIconSvg } from '../core/cat-icons.js';
import { STATE, UI, closeDetails } from '../core/state.js';
import { totalBalanceOn } from '../core/analysis.js';
import { formatKzShort } from '../core/format.js';
import { ACCENTS, CUSTOM, HOME_BLOCKS, accentFill, customTones, getLook, setLook } from '../core/look.js';
import { getStoredThemePref } from '../core/theme.js';
import { render } from '../router.js';
import { announce } from '../ui/a11y.js';
import { listText, plural } from '../ui/text.js';
import { showToast } from '../ui/toast.js';
import { avatarHtml } from '../ui/widgets.js';
import { BACKUP_EVERY, backupAgeDays, backupLabel } from '../data-io.js';
import { themeSegHtml } from './theme-sheet.js';
import { canInstall, isIOS } from './install.js';

/* O último nível visto em cada separador (ex.: Plano → Recorrentes): voltar lá é voltar onde estavas. */
const lastSub = {};

export function renderBottomNav() {
  const nav = qs('#bottomnav');
  nav.innerHTML = NAV_ITEMS.map((item) => {
    const active = item.tabs.includes(UI.tab);
    if (active) lastSub[item.id] = UI.tab;
    // Tocar no separador onde já estás leva ao primeiro nível; noutro, volta ao último que viste.
    const tab = active ? item.tabs[0] : lastSub[item.id] || item.tabs[0];
    return `
    <button class="bottomnav__item ${active ? 'active' : ''}" data-action="nav" data-tab="${tab}" ${active ? 'aria-current="page"' : ''}>
      ${item.icon}
      <span>${item.label}</span>
    </button>`;
  }).join('');
}

/** Muda de ecrã, no primeiro nível. `view`: o que já deve vir aberto lá (ex.: { budgetCat: 'Saúde' }). */
export function setTab(tab, view = {}) {
  closeDetails();
  Object.assign(UI, view, { tab });
  location.hash = '#/' + tab;
  render();
  window.scrollTo(0, 0);
}

/* ======================= Ajustes (avatar do Início) ======================= */

/* Ícones só daqui (decorativos). */
const ic = (p) => icon(p).replace('<svg ', '<svg aria-hidden="true" ');
const IC = {
  palette: ic('<circle cx="13.5" cy="6.5" r="1.2"/><circle cx="17.5" cy="10.5" r="1.2"/><circle cx="8.5" cy="7.5" r="1.2"/><circle cx="6.5" cy="12.5" r="1.2"/><path d="M12 2a10 10 0 0 0 0 20c.9 0 1.6-.7 1.6-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.8-1.7 1.7-1.7h2c3.1 0 5.5-2.5 5.5-5.5C22 6 17.5 2 12 2z"/>'),
  layout: ic('<rect x="3" y="3" width="7.5" height="7.5" rx="1.8"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.8"/><rect x="3" y="13.5" width="18" height="7.5" rx="1.8"/>'),
  grip: ic('<circle cx="9" cy="6" r="1.3" fill="currentColor"/><circle cx="15" cy="6" r="1.3" fill="currentColor"/><circle cx="9" cy="12" r="1.3" fill="currentColor"/><circle cx="15" cy="12" r="1.3" fill="currentColor"/><circle cx="9" cy="18" r="1.3" fill="currentColor"/><circle cx="15" cy="18" r="1.3" fill="currentColor"/>'),
  text: ic('<path d="M5 7V5h14v2"/><path d="M12 5v14"/><path d="M9 19h6"/>'),
  eye: ic('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  up: ic('<path d="M6 15l6-6 6 6"/>'),
  down: ic('<path d="M6 9l6 6 6-6"/>')
};

/** A cor do azulejo de cada opção: cheia, com a tinta escura por cima (como os pilares). */
const tile = (color) => ` style="--tile:${color};--tile-ink:var(--ink)"`;

function menuRow(iconSvg, label, attrs, meta = '', color = '') {
  return `
    <button type="button" class="menu-row" ${attrs}>
      <span class="menu-row__icon"${color ? tile(color) : ''}>${iconSvg}</span>
      <span class="menu-row__label">${label}</span>
      ${meta}
      ${iconChevronRight}
    </button>`;
}
const metaHtml = (txt) => `<span class="menu-row__meta">${txt}</span>`;

const group = (title, rows) => `
  <section class="menu-group">
    ${title ? `<h2 class="menu-group__title">${title}</h2>` : ''}
    <div class="menu-list">${rows}</div>
  </section>`;

/** A pílula do estado da cópia: âmbar quando falta ou é antiga (ícone e palavra), neutra-verde quando está em dia. */
function backupBadge() {
  const age = backupAgeDays();
  if (age === null) return `<span class="badge badge--warn">${iconAlert}nunca feita</span>`;
  if (age >= BACKUP_EVERY) return `<span class="badge badge--warn">${iconAlert}${backupLabel()}</span>`;
  return `<span class="badge badge--good">${iconCheck}${backupLabel()}</span>`;
}

const importInput = '<input type="file" id="importInput" accept="application/json" class="hidden" aria-hidden="true" tabindex="-1">';

/** Abre uma página dentro dos Ajustes (Aparência, O teu Início, Os teus dados): ‹ volta aos Ajustes. */
export function openSettingsPage(page) {
  if (!SET_PAGES[page]) return;
  closeDetails();
  UI.tab = 'ajustes';
  UI.setPage = page;
  history.pushState(null, '', '#/ajustes/' + page);
  render();
  window.scrollTo(0, 0);
}

export function renderSettings(main) {
  const page = SET_PAGES[UI.setPage] ? UI.setPage : null;
  const view = page === 'aparencia' ? appearancePage() : page === 'inicio' ? homePage() : page === 'dados' ? dataPage() : settingsRoot();
  main.appendChild(view);
}

function settingsRoot() {
  const profile = STATE.profile || {};
  const look = getLook();
  const accent = look.accent === CUSTOM ? { id: CUSTOM, name: 'A tua cor', fill: accentFill(look) } : ACCENTS.find((a) => a.id === look.accent) || ACCENTS[0];
  const theme = (THEME_LABELS[getStoredThemePref()] || 'Automático').toLowerCase();
  const shown = look.home.filter((b) => b.on).length;
  const custom = look.home.map((b) => b.id).join() !== HOME_BLOCKS.map((b) => b.id).join();
  // A cor escolhida primeiro, com aro; três das outras por trás.
  const dots = [accent, ...ACCENTS.filter((a) => a.id !== accent.id)].slice(0, 4).map((a, i) => `<i style="--sw:${a.fill}"${i ? '' : ' class="is-on"'}></i>`).join('');
  const age = backupAgeDays();
  const copyLate = age === null || age >= BACKUP_EVERY;
  const copyMeta = copyLate
    ? `<span class="menu-row__meta menu-row__meta--warn">${iconAlert}${age === null ? 'sem cópia' : `cópia ${backupLabel()}`}</span>`
    : metaHtml(`cópia ${backupLabel()}`);
  const locked = !!(STATE.security && STATE.security.pinHash);

  const wrap = el(`
    <div class="stack aj">
      <button type="button" class="profile-card aj-profile" data-action="open-profile-sheet">
        ${avatarHtml(profile.photo, profile.name, 'avatar--md')}
        <span class="profile-card__body">
          <strong>${profile.name ? escapeHtml(profile.name) : 'Como te chamas?'}</strong>
          <span>O teu nome e a foto</span>
        </span>
        ${iconChevronRight}
      </button>

      <section class="aj-custom" aria-labelledby="ajCustomT">
        <h2 class="aj-custom__title" id="ajCustomT">${IC.palette}Personalizar</h2>
        <button type="button" class="aj-custom__row" data-action="set-page" data-page="aparencia">
          <span class="aj-custom__txt"><b>Aparência</b><span>${accent.name} · tema ${theme}</span></span>
          <span class="aj-dots" aria-hidden="true">${dots}</span>
          ${iconChevronRight}
        </button>
        <button type="button" class="aj-custom__row" data-action="set-page" data-page="inicio">
          <span class="aj-custom__txt"><b>O teu Início</b><span>${plural(shown, 'bloco', 'blocos')}${custom ? ', pela tua ordem' : ''}</span></span>
          ${IC.layout}
          ${iconChevronRight}
        </button>
      </section>

      ${group('O teu dinheiro', `
        ${menuRow(iconWallet, 'Contas e carteiras', 'data-action="open-accounts-sheet"', metaHtml(STATE.accounts.length), 'var(--p-in)')}
        ${menuRow(iconRepeat, 'Recorrentes', 'data-action="nav" data-tab="recorrentes"', metaHtml(STATE.recurring.length), 'var(--p-out)')}
        ${menuRow(iconTag, 'Categorias', 'data-action="open-categories-sheet"', metaHtml(STATE.categories.length), 'var(--c4)')}`)}

      ${group('Segurança e dados', `
        ${menuRow(iconLock, 'Código e bloqueio', 'data-action="open-security-sheet"', metaHtml(locked ? 'Ligado' : 'Desligado'), 'var(--p-inv)')}
        ${menuRow(iconDownload, 'Os teus dados', 'data-action="set-page" data-page="dados"', copyMeta, 'var(--p-res)')}
        ${canInstall() ? menuRow(catIconSvg('phone'), 'Pôr no ecrã principal', 'data-action="install-app"', metaHtml(isIOS() ? 'iPhone' : 'Android'), 'var(--c0)') : ''}`)}

      <p class="settings__note aj-note">Os teus dados ficam só neste telemóvel. Uma cópia de segurança guarda-os num ficheiro.</p>
      ${importInput}
    </div>
  `);
  return wrap;
}

/* ----------------------------- Aparência ----------------------------- */

/** Um botão de uma escolha curta (Valores, Letra): o escolhido fica realçado e com aria-pressed. */
const pick = (attr, value, label, on) => `<button type="button" class="${on ? 'active' : ''}" data-${attr}="${value}" aria-pressed="${on}">${label}</button>`;

/** A barra da intensidade: do tom quase cinzento ao mais vivo, na luz que o app escolheu. */
const satTrack = (c) => `background:linear-gradient(90deg, ${customTones(c.h, 0).fill}, ${customTones(c.h, 100).fill})`;

function appearancePage() {
  const look = getLook();
  const mine = look.accent === CUSTOM;
  const total = totalBalanceOn();
  const wrap = el(`
    <div class="stack aj">
      <section class="card aj-preview" aria-labelledby="ajPrevT">
        <h2 class="card__q" id="ajPrevT">Assim fica</h2>
        <div class="aj-preview__hero">
          <span>Tens agora</span>
          <b class="v">${formatKzShort(total).replace(/^(−?)Kz /, '<small>$1Kz</small> ')}</b>
        </div>
        <div class="aj-preview__bar" aria-hidden="true">
          <span class="aj-preview__nav"><i class="is-on">${iconHome}</i><i>${iconSwap}</i><i>${catIconSvg('sprout')}</i><i>${iconUsers}</i></span>
          <span class="aj-preview__fab">${iconPlus}</span>
        </div>
      </section>

      <section class="menu-group">
        <h2 class="menu-group__title" id="ajThemeT">Tema</h2>
        ${themeSegHtml('ajThemeT')}
      </section>

      <section class="card aj-color" aria-labelledby="ajColorT">
        <h2 class="card__q" id="ajColorT">A tua cor</h2>
        <div class="accent-pick" role="group" aria-labelledby="ajColorT">
          ${ACCENTS.map((a) => `
          <button type="button" class="accent-swatch" data-accent="${a.id}" aria-pressed="${look.accent === a.id}" style="--sw:${a.fill}">
            <span class="accent-swatch__dot">${iconCheck}</span>${a.name}
          </button>`).join('')}
          <button type="button" class="accent-swatch accent-swatch--mine" data-accent="${CUSTOM}" aria-pressed="${mine}"${mine ? ` style="--sw:${look.custom.fill}"` : ''}>
            <span class="accent-swatch__dot">${iconCheck}</span>A tua
          </button>
        </div>
        ${mine ? `
        <div class="aj-mine">
          <label class="aj-mine__f"><span>Tom</span>
            <input type="range" class="aj-range aj-range--hue" min="0" max="359" step="1" value="${look.custom.h}" data-mine="h" aria-label="Tom da cor"></label>
          <label class="aj-mine__f"><span>Intensidade</span>
            <input type="range" class="aj-range" min="0" max="100" step="1" value="${look.custom.t}" data-mine="t" aria-label="Intensidade da cor" style="${satTrack(look.custom)}"></label>
        </div>` : ''}
        <p class="card-note">${mine ? 'Escolhe o tom e a intensidade. O app acerta a luz para o texto se ler bem, no escuro e no claro.' : 'Muda o Início, os botões e a barra. As cores dos pilares ficam sempre iguais, para leres tudo do mesmo modo.'}</p>
      </section>

      <section class="list aj-opts">
        <div class="aj-opt">
          ${catIconSvg('signal').replace('<svg ', '<svg aria-hidden="true" ')}
          <span class="aj-opt__label" id="ajNumT">Valores</span>
          <div class="segmented aj-mini" role="group" aria-labelledby="ajNumT">
            ${pick('numbers', 'curto', '1,77 M', look.numbers !== 'extenso')}${pick('numbers', 'extenso', '1.772.300', look.numbers === 'extenso')}
          </div>
        </div>
        <div class="aj-opt">
          ${IC.text}
          <span class="aj-opt__label" id="ajTextT">Letra</span>
          <div class="segmented aj-mini" role="group" aria-labelledby="ajTextT">
            ${pick('text', 'normal', 'Normal', look.text !== 'grande')}${pick('text', 'grande', 'Grande', look.text === 'grande')}
          </div>
        </div>
        <div class="aj-opt">
          ${IC.eye}
          <span class="aj-opt__label" id="ajHideT">Esconder valores ao abrir</span>
          <button type="button" class="switch" role="switch" aria-checked="${!!look.hide}" aria-labelledby="ajHideT" data-hide></button>
        </div>
      </section>
    </div>
  `);
  // Cada escolha grava logo e desenha tudo outra vez: a cor, a letra e os valores mudam já, aqui e no resto do app.
  wrap.addEventListener('click', (e) => {
    const b = e.target.closest('[data-accent], [data-numbers], [data-text], [data-hide]');
    if (!b || !wrap.contains(b)) return; // o <html> também tem data-accent/data-text: só contam os botões da página
    if (b.dataset.accent === CUSTOM) setLook({ accent: CUSTOM, custom: look.custom || customTones(212, 72) });
    else if (b.dataset.accent) setLook({ accent: b.dataset.accent });
    else if (b.dataset.numbers) setLook({ numbers: b.dataset.numbers });
    else if (b.dataset.text) setLook({ text: b.dataset.text });
    else {
      const on = b.getAttribute('aria-checked') !== 'true';
      setLook({ hide: on });
      showToast(on ? 'Da próxima vez que abrires, os valores vêm escondidos' : 'Os valores vêm à vista ao abrir');
    }
    render();
  });
  // A tua cor muda enquanto arrastas (sem redesenhar a página: o dedo não perde a barra).
  wrap.addEventListener('input', (e) => {
    const r = e.target.closest('[data-mine]');
    if (!r) return;
    const cur = getLook().custom || customTones(212, 72);
    const next = customTones(r.dataset.mine === 'h' ? r.value : cur.h, r.dataset.mine === 't' ? r.value : cur.t);
    setLook({ accent: CUSTOM, custom: next });
    const sw = qs('.accent-swatch--mine', wrap);
    if (sw) sw.style.setProperty('--sw', next.fill);
    const t = qs('[data-mine="t"]', wrap);
    if (t) t.setAttribute('style', satTrack(next));
  });
  return wrap;
}

/* ---------------------------- O teu Início ---------------------------- */

/* O ícone e a cor de cada bloco, para o reconhecer na lista sem ler. */
const BLOCK_LOOK = {
  saldo: [iconWallet, 'var(--p-in)'],
  tratar: [iconAlert, 'var(--c8)'],
  mes: [iconSwap, 'var(--p-out)'],
  onde: [catIconSvg('signal'), 'var(--c1)'],
  futuro: [catIconSvg('sprout'), 'var(--p-res)'],
  pessoas: [iconUsers, 'var(--p-pou)'],
  breve: [iconCalendar, 'var(--c6)']
};

const defaultHome = () => HOME_BLOCKS.map((b) => ({ id: b.id, on: !b.off }));

function homePage() {
  const look = getLook();
  const byId = Object.fromEntries(HOME_BLOCKS.map((b) => [b.id, b]));
  const rows = look.home.filter((h) => byId[h.id]).map((h) => {
    const b = byId[h.id];
    const [svg, color] = BLOCK_LOOK[b.id] || [iconHome, 'var(--c0)'];
    const name = escapeHtml(b.name);
    return `
      <li class="aj-block${h.on ? '' : ' is-off'}" data-id="${b.id}" data-on="${h.on ? 1 : 0}"${b.locked ? ' data-locked="1"' : ''}>
        ${b.locked
    ? `<span class="aj-grip is-fixed" aria-hidden="true">${IC.grip}</span>`
    : `<button type="button" class="aj-grip" aria-label="Mudar a ordem de ${name} (setas para cima e para baixo)">${IC.grip}</button>`}
        <span class="menu-row__icon"${tile(color)}>${svg}</span>
        <span class="aj-block__txt"><b id="ajB-${b.id}">${name}</b><span>${escapeHtml(b.sub)}</span></span>
        ${b.locked
    ? '<span class="aj-block__always">sempre</span>'
    : `<span class="aj-move">
          <button type="button" data-move="-1" aria-label="Subir ${name}">${IC.up}</button>
          <button type="button" data-move="1" aria-label="Descer ${name}">${IC.down}</button>
        </span>
        <button type="button" class="switch" role="switch" aria-checked="${h.on}" aria-labelledby="ajB-${b.id}" data-toggle></button>`}
      </li>`;
  }).join('');
  const wrap = el(`
    <div class="stack aj">
      <p class="aj-lead">Escolhe o que vês no Início e arrasta para mudar a ordem.</p>
      <ol class="list aj-blocks" aria-label="Blocos do Início, pela ordem">${rows}</ol>
      <button type="button" class="btn btn-ghost btn-block" data-reset>Repor como estava</button>
    </div>
  `);
  const list = qs('.aj-blocks', wrap);
  const save = () => setLook({ home: qsa('.aj-block', list).map((li) => ({ id: li.dataset.id, on: li.dataset.on === '1' })) });
  const nameOf = (li) => qs('.aj-block__txt b', li).textContent;
  const say = (li) => {
    const all = qsa('.aj-block', list);
    announce(`${nameOf(li)}: ${all.indexOf(li) + 1}.º de ${all.length}`);
  };
  /* Mover sem tirar o foco: quem muda de sítio é o vizinho (o bloco do saldo fica sempre em 1.º). */
  const move = (li, dir) => {
    const other = dir < 0 ? li.previousElementSibling : li.nextElementSibling;
    if (!other || other.dataset.locked) return false;
    if (dir < 0) list.insertBefore(other, li.nextElementSibling); else list.insertBefore(other, li);
    return true;
  };

  wrap.addEventListener('click', (e) => {
    if (e.target.closest('[data-reset]')) {
      setLook({ home: defaultHome() });
      render();
      showToast('O Início voltou a ser como era');
      return;
    }
    const sw = e.target.closest('[data-toggle]');
    if (sw) {
      const li = sw.closest('.aj-block');
      const on = li.dataset.on !== '1';
      li.dataset.on = on ? '1' : '0';
      li.classList.toggle('is-off', !on);
      sw.setAttribute('aria-checked', on);
      save();
      return;
    }
    const mv = e.target.closest('[data-move]');
    if (mv) {
      const li = mv.closest('.aj-block');
      const d = Number(mv.dataset.move);
      if (move(li, d)) { save(); say(li); } else announce(`${nameOf(li)} já está ${d < 0 ? 'logo a seguir ao saldo' : 'no fim'}`);
    }
  });
  // No teclado, a pega muda a ordem com as setas.
  wrap.addEventListener('keydown', (e) => {
    const grip = e.target.closest('.aj-grip');
    if (!grip || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const li = grip.closest('.aj-block');
    if (move(li, e.key === 'ArrowUp' ? -1 : 1)) { save(); say(li); }
  });
  // Arrastar pela pega (toque ou rato): o bloco segue o dedo e troca de lugar quando passa metade do vizinho.
  list.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('button.aj-grip');
    if (!grip || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    const li = grip.closest('.aj-block');
    let startY = e.clientY;
    grip.setPointerCapture(e.pointerId);
    li.classList.add('is-drag');
    const onMove = (ev) => {
      let dy = ev.clientY - startY;
      const prev = li.previousElementSibling, next = li.nextElementSibling;
      if (dy < 0 && prev && !prev.dataset.locked && -dy > prev.offsetHeight / 2) {
        list.insertBefore(li, prev); startY -= prev.offsetHeight;
      } else if (dy > 0 && next && dy > next.offsetHeight / 2) {
        list.insertBefore(next, li); startY += next.offsetHeight;
      }
      dy = ev.clientY - startY;
      li.style.transform = `translateY(${dy}px)`;
    };
    const end = () => {
      grip.removeEventListener('pointermove', onMove);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      li.style.transform = '';
      li.classList.remove('is-drag');
      save();
    };
    grip.addEventListener('pointermove', onMove);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  });
  return wrap;
}

/* ---------------------------- Os teus dados ---------------------------- */

function dataPage() {
  const kept = [
    [STATE.transactions.length, 'movimento', 'movimentos'], [STATE.people.length, 'pessoa', 'pessoas'],
    [STATE.accounts.length, 'conta', 'contas'], [STATE.goals.length, 'meta', 'metas']
  ];
  const wrap = el(`
    <div class="stack aj aj-data">
      <section class="card aj-backup" aria-labelledby="ajCopyT">
        <div class="aj-backup__head">
          <span class="menu-row__icon"${tile('var(--p-res)')}>${iconDownload}</span>
          <h2 id="ajCopyT">Cópia de segurança</h2>
          ${backupBadge()}
        </div>
        <p class="card__b">Guarda o ficheiro fora do telemóvel, no Drive ou no e-mail. Assim nada se perde se mudares de telemóvel.</p>
        <button type="button" class="btn btn-accent btn-block" data-action="export-data">${iconDownload}Fazer cópia agora</button>
      </section>

      <div class="menu-list">
        <button type="button" class="menu-row" data-action="trigger-import">
          <span class="menu-row__icon"${tile('var(--p-res)')}>${iconUpload}</span>
          <span class="menu-row__label">Restaurar uma cópia<span>Volta a pôr os dados de um ficheiro</span></span>
          ${iconChevronRight}
        </button>
      </div>

      <section class="card aj-kept" aria-labelledby="ajKeptT">
        <h2 class="card__q" id="ajKeptT">O que está guardado</h2>
        <div class="aj-kept__grid">
          ${kept.map(([n, one, many]) => `<p><b>${n.toLocaleString('pt-PT')}</b><span>${n === 1 ? one : many}</span></p>`).join('')}
        </div>
      </section>

      <details class="aj-more">
        <summary>Mais opções${IC.down}</summary>
        <button type="button" class="aj-wipe" data-action="wipe-data">${iconTrash}<span>Apagar todos os dados</span>${iconChevronRight}</button>
      </details>
      ${importInput}
    </div>
  `);
  return wrap;
}

/**
 * O texto de "Apagar todos os dados?" (data-io.js › wipeAllData): o que sai deste telemóvel e, como 1.º passo,
 * a cópia, com há quanto tempo foi a última.
 */
export function wipeAsk() {
  const what = [
    [STATE.transactions.length, 'movimento', 'movimentos'], [STATE.people.length, 'pessoa', 'pessoas'],
    [STATE.accounts.length, 'conta', 'contas'], [STATE.goals.length, 'meta', 'metas']
  ].filter(([n]) => n > 0).map(([n, one, many]) => plural(n, one, many));
  return {
    detail: what.length
      ? `Isto tira deste telemóvel <b>${listText(what)}</b>. Não dá para desfazer.`
      : 'Isto tira tudo deste telemóvel. Não dá para desfazer.',
    extra: {
      title: 'Faz uma cópia primeiro',
      badge: backupBadge(),
      label: `${iconDownload}Fazer cópia agora`,
      done: `<span class="badge badge--good">${iconCheck}feita agora</span>`
    }
  };
}
