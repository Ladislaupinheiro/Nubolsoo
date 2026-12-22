/* =========================================================
   features/analises/category.js — Uma categoria (e um produto dela): quanto gastas e em quê.
   ========================================================= */

import { categoryMonths, categorySubs, compareToNormal, firstMonth, monthEntries } from '../../core/analysis.js';
import { accountById } from '../../core/balances.js';
import { daysLeft, limitsFor, monthProgress, paceStatus, suggestedLimits, variableSpend } from '../../core/budget.js';
import { catColor } from '../../core/categories.js';
import { colorVar } from '../../core/colors.js';
import { ADJUST_CAT, SHOP_CAT, SUPPORT_CAT } from '../../core/constants.js';
import { daysBetween, daysInMonth, mon3, monthLow, monthName, monthText, todayISO } from '../../core/dates.js';
import { formatKz, formatNum, formatParts, formatPct, kzShort, shareOf } from '../../core/format.js';
import { ledger } from '../../core/ledger.js';
import { supportByPerson } from '../../core/people.js';
import { categoryProducts, itemsLabel, productStats, unnamedSpend } from '../../core/products.js';
import { STATE, UI } from '../../core/state.js';
import { el, escapeHtml, qsa } from '../../shared/dom.js';
import { icon, iconAlert, iconCalendar, iconCheck, iconChevronLeft, iconChevronRight, iconOver } from '../../shared/icons.js';
import { openSheet } from '../../shared/sheet.js';
import { compact, listText, money, more, plural } from '../../shared/text.js';
import { segmentBarHtml, wireTips } from '../../shared/viz.js';
import { catDotHtml } from '../../shared/widgets.js';
import { cardTop, iconDown, iconTarget, iconUp, LETTER, monthLabel, nearNormal, round100, WEEK } from './parts.js';

/** ‹ Dezembro · 14 movimentos › (muda o mês da página). */
function monthPick(mKey, cur, first, sub) {
  return `
    <div class="an-mpick">
      <button type="button" class="icon-btn" data-action="bi-month-prev" aria-label="Mês anterior"${!first || mKey > first ? '' : ' disabled'}>${iconChevronLeft}</button>
      <div class="an-mpick__label"><b>${monthLabel(mKey, cur)}</b><span>${sub}</span></div>
      <button type="button" class="icon-btn" data-action="bi-month-next" aria-label="Mês seguinte"${mKey < cur ? '' : ' disabled'}>${iconChevronRight}</button>
    </div>`;
}

/** Anel de percentagem (dentro do herói, a tinta escura). */
function pctRingHtml(p, label) {
  const size = 92, w = 10, r = (size - w) / 2, c = 2 * Math.PI * r;
  const shown = Math.min(100, Math.max(0, p));
  return `
    <div class="an-ring" role="img" aria-label="${label}">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="an-ring__track" stroke-width="${w}"/>
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="an-ring__fill" stroke-width="${w}" stroke-dasharray="${((c * shown) / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
      </svg>
      <b>${formatPct(p)}</b>
    </div>`;
}

/** Barras de 12 meses na cor da categoria: o mês escolhido cheio, os outros esbatidos, e a média a tracejado. */
function yearBarsHtml(hist, mKey, avg, cur) {
  const max = Math.max(1, avg, ...hist.map((h) => h.value));
  const tip = (h) => `${monthName(h.key)}${h.key === cur ? ' (até hoje)' : ''}: ${formatKz(h.value)}`;
  return `
    <div class="an-ybars" data-viz>
      <div class="an-ybars__plot" role="img" aria-label="${hist.map(tip).join('; ')}">
        ${avg ? `<div class="an-ybars__avg" style="bottom:${((avg / max) * 100).toFixed(1)}%"><span>média ${money(compact(avg))}</span></div>` : ''}
        ${hist.map((h) => `<div class="an-ybars__col${h.key === mKey ? ' is-now' : ''}" data-tip="${tip(h)}"><i style="height:${h.value ? Math.max(2, (h.value / max) * 100).toFixed(1) : 0}%"></i></div>`).join('')}
      </div>
      <div class="an-ybars__x" aria-hidden="true">${hist.map((h) => `<span${h.key === mKey ? ' class="is-now"' : ''}>${LETTER[Number(h.key.slice(5, 7)) - 1]}</span>`).join('')}</div>
    </div>`;
}

/** "hoje", "ontem", "sáb" (esta semana) ou "12 dez". */
function agoWord(iso, today) {
  const d = daysBetween(iso, today);
  if (d === 0) return 'hoje';
  if (d === 1) return 'ontem';
  if (d > 1 && d < 7) return WEEK[new Date(`${iso}T12:00:00`).getDay()];
  return `${Number(iso.slice(8, 10))} ${mon3(iso)}`;
}

/** Uma linha de movimento (toca para abrir). */
function txRowHtml(t, cat, today) {
  const acc = accountById(t.accountId);
  const title = t.description || (t.items && t.items.length ? itemsLabel(t.items) : '') || t.sub || cat;
  const sub = [agoWord(t.date, today), t.description && t.sub ? t.sub : '', acc ? acc.name : ''].filter(Boolean).map(escapeHtml).join(' · ');
  return `
    <button type="button" class="list-item an-tx" data-action="open-tx-sheet" data-id="${t.id}">
      ${catDotHtml(cat, 'expense', '', t.sub || t.description)}
      <span class="list-item__body"><span class="list-item__title">${escapeHtml(title)}</span><span class="list-item__sub">${sub}</span></span>
      <b class="list-item__amount">${money(`−${formatNum(t.amount)}`)}</b>
    </button>`;
}

/** Um bloco do "Onde e o quê": a barra das partes e a lista. rows: [{ name, value, muted, sub, attrs }]. */
function rankHtml(rows, note) {
  const total = rows.reduce((s, r) => s + r.value, 0) || 1;
  const shown = rows.slice(0, 5);
  const tone = (i, r) => (r.muted ? 'var(--surface-3)' : `color-mix(in srgb, var(--cc) ${[100, 66, 42, 28, 18][Math.min(i, 4)]}%, var(--surface))`);
  const others = rows.length - shown.length;
  const shares = formatParts(rows.map((r) => r.value)); // as partes somam 100%
  return `
    ${segmentBarHtml(rows.map((r, i) => ({ label: escapeHtml(r.name), value: r.value, color: tone(i, r), pct: (r.value / total) * 100 })), (v) => formatKz(v))}
    <div class="an-ranks">
      ${shown.map((r, i) => `
        <${r.attrs ? `button type="button" ${r.attrs}` : 'div'} class="an-rank">
          <span class="an-rank__top"><i class="an-rank__sw" style="background:${tone(i, r)}"></i><b class="an-rank__name${r.muted ? ' is-muted' : ''}">${escapeHtml(r.name)}</b><span class="an-rank__pct">${shares[i]}</span><b class="an-rank__v">${money(kzShort(r.value))}</b></span>
          ${r.sub ? `<small class="an-rank__sub">${r.sub}</small>` : ''}
          <span class="bar an-rank__bar"><i style="--w:${((r.value / total) * 100).toFixed(1)}%;--tc:${r.muted ? 'var(--text-3)' : 'var(--cc)'}"></i></span>
        </${r.attrs ? 'button' : 'div'}>`).join('')}
    </div>
    ${others > 0 || note ? `<p class="card-note">${[others > 0 ? `E mais ${others}.` : '', note || ''].filter(Boolean).join(' ')}</p>` : ''}`;
}

export function renderCategory(main) {
  const cat = UI.biCat;
  const today = todayISO();
  const cur = today.slice(0, 7);
  const mKey = UI.biMonth > cur ? cur : UI.biMonth;
  const partial = mKey === cur;
  const all = ledger();
  const first = firstMonth(all);
  const wrap = el('<div class="stack an an-catpage"></div>');
  wrap.style.setProperty('--cc', colorVar(catColor(cat, 'expense')));
  main.appendChild(wrap);
  if (UI.biProduct) { renderProduct(wrap, cat, mKey, today, first); qsa('[data-viz]', wrap).forEach(wireTips); return; }

  const entries = monthEntries(mKey, today, all).filter((e) => e.spend && e.rec.category === cat);
  const now = entries.reduce((s, e) => s + e.spend, 0);
  wrap.appendChild(el(monthPick(mKey, cur, first, entries.length ? plural(entries.length, 'movimento', 'movimentos') : 'sem movimentos')));

  // O herói: quanto gastaste, face ao limite (o anel) e ao normal.
  const cmp = compareToNormal(mKey, today, all);
  const r = cmp && cmp.rows.find((x) => x.cat === cat);
  const limit = cat === ADJUST_CAT ? 0 : limitsFor(mKey)[cat] || 0;
  const planned = variableSpend(mKey)[cat] || 0;
  const left = limit - planned;
  const status = paceStatus(planned, limit, monthProgress(mKey));
  const dl = daysLeft(mKey);
  const fixed = Math.round(now - planned);
  const chips = [];
  if (r && r.normal && cat !== ADJUST_CAT) {
    const n = money(kzShort(round100(r.normal)));
    chips.push(nearNormal(r) ? `${iconCheck}como é normal (${n})`
      : `${r.diff > 0 ? iconUp : iconDown}${r.diff > 0 ? 'acima' : 'abaixo'} ${partial ? `do normal até hoje, ${n}` : `da média de ${n}`}`);
  } else if (r && !r.normal && cat !== ADJUST_CAT) chips.push('não costumas gastar aqui');
  if (status === 'over') chips.push(`${iconOver}além do limite`);
  else if (status === 'ahead') chips.push(`${iconAlert}acima do ritmo`);
  if (partial) chips.push(`${iconCalendar}${dl > 1 ? `faltam ${dl} dias` : 'último dia'}${limit && left > 0 ? ` · até ${money(kzShort(Math.floor(left / Math.max(1, dl) / 100) * 100))} por dia` : ''}`);
  if (limit && fixed >= 1) chips.push(`${money(kzShort(fixed))} em contas fixas, fora do limite`);
  wrap.appendChild(el(`
    <section class="an-hero" aria-label="${escapeHtml(cat)} em ${monthLow(mKey)}">
      <div class="an-hero__main">
        <div class="an-hero__text">
          <span class="an-hero__k">Gastaste</span>
          <b class="an-hero__v">${money(kzShort(now))}</b>
          ${limit ? `<span class="an-hero__sub">de ${money(kzShort(limit))} · ${left >= 0 ? `${partial ? 'restam' : 'sobraram'} ${money(kzShort(left))}` : `passou ${money(kzShort(-left))}`}</span>` : ''}
        </div>
        ${limit ? pctRingHtml((planned / limit) * 100, `${formatPct((planned / limit) * 100)} do limite`) : `<span class="an-hero__ico" aria-hidden="true">${catDotHtml(cat, 'expense')}</span>`}
      </div>
      ${chips.length ? `<div class="an-hero__chips">${chips.map((c) => `<span class="an-hero__chip">${c.replace(/^(<svg[\s\S]*?<\/svg>)?([\s\S]*)$/, (m, i = '', t) => `${i}<span>${t}</span>`)}</span>`).join('')}</div>` : ''}
    </section>`));

  // Ao longo do ano: 12 meses, com a média dos meses anteriores (com gasto).
  const hist = categoryMonths(cat, mKey, 12, today, all);
  const before = hist.slice(0, -1).filter((h) => h.value > 0);
  if (before.length) {
    const avg = before.reduce((s, h) => s + h.value, 0) / before.length;
    const hi = hist.reduce((m, h) => (h.value > m.value ? h : m), hist[0]);
    const yearTotal = hist.filter((h) => h.key.slice(0, 4) === mKey.slice(0, 4)).reduce((s, h) => s + h.value, 0);
    const days = partial ? Number(today.slice(8, 10)) : daysInMonth(mKey);
    const sameYear = hist[0].key.slice(0, 4) === mKey.slice(0, 4);
    wrap.appendChild(el(`
      <section class="card an-year" aria-label="Ao longo do ano">
        ${cardTop('Ao longo do ano', sameYear ? mKey.slice(0, 4) : '12 meses')}
        ${yearBarsHtml(hist, mKey, avg, cur)}
        <div class="an-stats">
          <div><span>Por dia</span><b>${money(kzShort(now / days))}</b></div>
          <div><span>Em ${mKey.slice(0, 4)}</span><b>${money(kzShort(yearTotal))}</b></div>
          <div><span>Mais alto · ${mon3(hi.key)}</span><b>${money(compact(hi.value))}</b></div>
        </div>
      </section>`));
  }

  // Onde e o quê: os sítios (subcategorias), os produtos e, no apoio, as pessoas.
  const shop = cat === SHOP_CAT;
  const parts = categorySubs(cat, mKey, today, all);
  const tabs = [];
  if (parts.some((p) => p.sub)) {
    const loose = parts.find((p) => !p.sub);
    const loosePct = loose ? shareOf(loose.value, parts.reduce((s, p) => s + p.value, 0)) : 0;
    tabs.push({
      name: shop ? 'Lojas' : 'Partes', title: shop ? 'Onde compras' : `Em que parte`,
      html: rankHtml(parts.map((p) => ({ name: p.sub || 'Sem subcategoria', value: p.value, muted: !p.sub, attrs: `data-action="bi-cat-tx" data-cat="${escapeHtml(cat)}" data-month="${mKey}" data-sub="${escapeHtml(p.sub)}"` })),
        loosePct >= 30 ? `${formatPct(loosePct)} ainda não diz ${shop ? 'onde foi' : 'a subcategoria'}: escolhe-a ao registar.` : '')
    });
  }
  const whom = cat === SUPPORT_CAT ? supportByPerson(mKey, today) : [];
  if (whom.length) {
    tabs.push({
      name: 'Pessoas', title: 'A quem',
      html: rankHtml(whom.map((w) => ({ name: w.name, value: w.value, muted: !!w.unknown, sub: plural(w.count, 'vez', 'vezes'), attrs: w.unknown ? '' : `data-action="open-person" data-id="${w.id}"` })))
    });
  }
  const prods = cat === SUPPORT_CAT ? [] : categoryProducts(cat, mKey, today);
  if (prods.length) {
    const blank = unnamedSpend(cat, mKey, today);
    tabs.push({
      name: 'Produtos', title: shop ? 'O que compras' : 'Em quê',
      html: rankHtml(prods.map((w) => ({ name: w.name, value: w.value, sub: `${plural(w.count, 'vez', 'vezes')}${w.channel ? ` · ${escapeHtml(w.channel)}` : ''}`, attrs: `data-action="bi-product" data-key="${escapeHtml(w.key)}"` })),
        blank > 0 ? `${money(formatKz(blank))} sem nome.` : '')
    });
  }
  if (tabs.length) {
    const card = el(`
      <section class="card an-what" aria-label="${tabs.length > 1 ? 'Onde e o quê' : tabs[0].title}">
        ${cardTop(tabs.length > 1 ? 'Onde e o quê' : tabs[0].title)}
        ${tabs.length > 1 ? `<div class="segmented" role="tablist" aria-label="Ver">${tabs.map((t, i) => `<button type="button" role="tab" class="${i ? '' : 'active'}" aria-selected="${!i}" data-panel="${i}">${t.name}</button>`).join('')}</div>` : ''}
        ${tabs.map((t, i) => `<div class="an-what__panel" data-panel-body="${i}" role="${tabs.length > 1 ? 'tabpanel' : 'group'}"${i ? ' hidden' : ''}>${t.html}</div>`).join('')}
      </section>`);
    qsa('[data-panel]', card).forEach((b) => b.addEventListener('click', () => {
      qsa('[data-panel]', card).forEach((x) => { const on = x === b; x.classList.toggle('active', on); x.setAttribute('aria-selected', String(on)); });
      qsa('[data-panel-body]', card).forEach((p) => { p.hidden = p.dataset.panelBody !== b.dataset.panel; });
      qsa('[data-viz]', card).forEach((v) => { if (!v.dataset.wired) { v.dataset.wired = '1'; wireTips(v); } });
    }));
    wrap.appendChild(card);
  }

  // O limite (o que era o Orçamento): uma linha; "Mudar" abre a folha do limite.
  if (cat !== ADJUST_CAT) {
    const avg = suggestedLimits(cur)[cat] || 0;
    wrap.appendChild(el(`
      <section class="an-limit" aria-label="Limite de ${escapeHtml(cat)}">
        <span class="an-limit__ico" aria-hidden="true">${iconTarget}</span>
        <span class="an-limit__body">
          <b>${limit ? `Limite: ${money(kzShort(limit))}` : 'Sem limite'}</b>
          <small>${limit ? 'por mês' : 'só o dia a dia conta'}${avg ? ` · a tua média é ${money(kzShort(avg))}` : ''}</small>
        </span>
        <button type="button" class="btn-soft an-limit__btn" data-action="bi-cat-plan" data-cat="${escapeHtml(cat)}">${limit ? 'Mudar' : 'Pôr limite'}</button>
      </section>`));
  }

  // Últimos movimentos.
  const txs = entries.filter((e) => e.src === 'tx').map((e) => e.rec).sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
  wrap.appendChild(el(`
    <section class="card an-txs" aria-label="Últimos movimentos">
      ${cardTop('Últimos movimentos')}
      ${txs.length ? `<div class="an-txs__list">${txs.slice(0, 3).map((t) => txRowHtml(t, cat, today)).join('')}</div>` : `<p class="card-note">Nenhum gasto em ${monthText(mKey)}.</p>`}
      ${more(entries.length > 1 ? `Ver os ${entries.length} movimentos` : 'Ver em Movimentos', `data-action="bi-cat-tx" data-cat="${escapeHtml(cat)}" data-month="${mKey}"`)}
    </section>`));
  qsa('[data-viz]', wrap).forEach((v) => { if (!v.closest('[hidden]')) { v.dataset.wired = '1'; wireTips(v); } });
}

/** O ⋮ da página da categoria: editar a categoria, mudar o limite, ver os movimentos. */
export function openCatMenu(cat) {
  const rec = STATE.categories.find((c) => c.type === 'expense' && c.name === cat);
  const mKey = UI.biMonth;
  const body = el(`
    <div class="more-menu" role="menu">
      ${rec ? `<button type="button" role="menuitem" class="more-menu__item" data-action="open-category-sheet" data-id="${rec.id}" data-from="page">${iconPencil}Editar categoria</button>` : ''}
      ${cat !== ADJUST_CAT ? `<button type="button" role="menuitem" class="more-menu__item" data-action="bi-cat-plan" data-cat="${escapeHtml(cat)}">${iconTarget}Mudar o limite</button>` : ''}
      <button type="button" role="menuitem" class="more-menu__item" data-action="bi-cat-tx" data-cat="${escapeHtml(cat)}" data-month="${mKey}" data-close-sheet>${iconList}Ver os movimentos</button>
    </div>`);
  openSheet(escapeHtml(cat), body);
}

const iconPencil = icon('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>');
const iconList = icon('<path d="M8 6h12M8 12h12M8 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>');
/* "Quanto gastei em pão?": o mês, quantas vezes e unidades, o preço de uma unidade, onde o compras (e quanto lá
   custa) e os 12 meses. As compras abrem em Movimentos (pesquisa pelo nome). */
function renderProduct(wrap, cat, mKey, today, first) {
  const cur = today.slice(0, 7);
  const p = productStats(UI.biProduct, mKey, today);
  const name = escapeHtml(p.name);
  const lowName = escapeHtml(p.name.toLowerCase());
  wrap.appendChild(el(monthPick(mKey, cur, first, p.count ? plural(p.count, 'compra', 'compras') : 'sem compras')));
  const chips = [
    p.qty ? plural(p.qty, 'unidade', 'unidades') : '',
    p.unit ? `${money(kzShort(Math.round(p.unit)))} cada` : '',
    `em ${mKey.slice(0, 4)}: ${money(kzShort(p.year))}`
  ].filter(Boolean);
  wrap.appendChild(el(`
    <section class="an-hero" aria-label="Quanto gastei em ${name}">
      <div class="an-hero__main">
        <div class="an-hero__text">
          <span class="an-hero__k">Gastaste em ${lowName}</span>
          <b class="an-hero__v">${money(kzShort(p.month))}</b>
        </div>
        <span class="an-hero__ico" aria-hidden="true">${catDotHtml(cat, 'expense', '', p.name)}</span>
      </div>
      <div class="an-hero__chips">${chips.map((c) => `<span class="an-hero__chip">${c.replace(/^(<svg[\s\S]*?<\/svg>)?([\s\S]*)$/, (m, i = '', t) => `${i}<span>${t}</span>`)}</span>`).join('')}</div>
    </section>`));
  if (p.channels.some((c) => c.sub)) {
    const named = p.channels.filter((c) => c.sub);
    const cheap = named.length > 1 ? [...named].sort((a, b) => a.unit - b.unit)[0] : null;
    wrap.appendChild(el(`
      <section class="card an-what" aria-label="Onde compras ${name}">
        ${cardTop(`Onde compras ${lowName}`, `em ${mKey.slice(0, 4)}`)}
        ${rankHtml(p.channels.map((c) => ({ name: c.sub || 'Sem sítio', value: c.value, muted: !c.sub, sub: `${money(formatNum(Math.round(c.unit)))} cada` })),
          cheap ? `Sai mais barato em ${escapeHtml(cheap.sub)}: ${money(formatKz(Math.round(cheap.unit)))} por unidade.` : '')}
      </section>`));
  }
  const hist = p.months;
  if (hist.some((h) => h.value > 0)) {
    wrap.appendChild(el(`
      <section class="card an-year" aria-label="Mês a mês">
        ${cardTop('Mês a mês', `ao todo ${money(kzShort(p.total))}`)}
        ${yearBarsHtml(hist, mKey, 0, cur)}
      </section>`));
  }
  const buys = p.buys.slice(0, 5);
  if (buys.length) {
    wrap.appendChild(el(`
      <section class="card an-txs" aria-label="As últimas compras">
        ${cardTop('As últimas compras', plural(p.buys.length, 'compra', 'compras'))}
        <div class="an-txs__list">
          ${buys.map((b) => `
            <button type="button" class="list-item an-tx" data-action="open-tx-sheet" data-id="${escapeHtml(b.id)}">
              ${catDotHtml(cat, 'expense', '', b.sub || p.name)}
              <span class="list-item__body"><span class="list-item__title">${b.qty ? `${formatNum(b.qty)} × ${money(formatNum(Math.round(b.amount / b.qty)))}` : name}</span><span class="list-item__sub">${agoWord(b.date, today)}${b.sub ? ` · ${escapeHtml(b.sub)}` : ''}${b.with.length ? ` · com ${escapeHtml(listText(b.with.slice(0, 2)))}` : ''}</span></span>
              <b class="list-item__amount">${money(formatNum(b.amount))}</b>
            </button>`).join('')}
        </div>
        ${more(`Ver todas as compras de ${lowName}`, `data-action="tx-find" data-q="${escapeHtml(p.name)}"`)}
      </section>`));
  }
}
