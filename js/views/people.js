/* =========================================================
   views/people.js — Pessoas: quem te deve, a quem deves e quem apoias.
   Lista (#/pessoas): "Como está o teu dinheiro com as pessoas?" → filtro Todos/Kilapes/Apoio → pessoas
   (atrasos primeiro) → "Quanto já apoiaste?" (apoio por mês e quem mais apoiaste).
   Pessoa (#/pessoas/<id>): saldo e apoio → "Vai a tempo?" (prazos e prestações) → atalhos →
   "O que aconteceu entre vocês?" (conversa) → "Como costuma correr?" (factos do histórico).
   Folhas: Registar (Emprestei/Pedi/Apoiei), Recebi/Paguei, Perdoar, Lembrar/Extrato,
   lançamento, prazo de um empréstimo, contacto.
   Cores: lima = a teu favor; violeta (c7) = apoio; vermelho só para atrasos, sempre com ícone e palavra.
   ========================================================= */

import { SUPPORT_CAT } from '../core/constants.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { formatKz, formatKzCompact, formatKzShort, formatNum, localISO, monthShortLabel, shortDate, todayISO } from '../core/format.js';
import {
  iconAlert, iconArrowIn, iconArrowOut, iconCheck, iconChevronRight, iconDoc, iconHeart, iconMessage, iconOver, iconPhone,
  iconPlus, iconTrash
} from '../core/icons.js';
import {
  addDays, addMonths, dueText, entriesFor, loansFor, openLoans, paymentInstallmentText,
  personBalance, personDue, planSchedule
} from '../core/kilapes.js';
import {
  agoText, currentYear, dayMonth, firstRecord, initials, lastReminder, longDate, monthYear, peopleCounts,
  peopleRows, peopleSummary, personById, personColor, personStats, personSupport, personTimeline, planRhythm,
  reminderText, settledSince, shortName, statementLines, statementText, supportByMonth,
  supportTx, supportYear, termsText, topSupported, whatsappUrl, whenText
} from '../core/people.js';

import { STATE, UI, loadState } from '../core/state.js';
import { render } from '../router.js';
import { onSubmit, onTap, saving } from '../ui/form.js';
import { askConfirm, closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { divergingColumnsHtml, pctLabel, wireTips } from '../ui/viz.js';
import { emptyArtHtml, fitAmountInput } from '../ui/widgets.js';
import {
  accountChipsHtml, catOps, confirmReconciled, dateFieldHtml, moreHeadHtml, moreItemHtml, photoPickerHtml, reconciledHits, reconciledNote, singleChoice, uncheckOps, wireDate, wireMoreMenu, wirePhoto
} from './form-parts.js';
import { ask, compact, listText, more, plural } from '../ui/text.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Valor grande com o "Kz" pequeno à frente: "<cur>Kz</cur> 37 mil" (curto ou por extenso, conforme a preferência). */
const bigKz = (v) => {
  const s = formatKzShort(v);
  const m = /^([+−]?)Kz (.+)$/.exec(s);
  return m ? `<span class="pp-cur">Kz</span><span class="v">${m[1]}${m[2]}</span>` : `<span class="v">${s}</span>`;
};
const r2 = (v) => Math.round(v * 100) / 100;
const MONTHS_1 = ['j', 'f', 'm', 'a', 'm', 'j', 'j', 'a', 's', 'o', 'n', 'd'];

/** Avatar da pessoa: foto, ou iniciais na cor fixa da pessoa. */
export function personAvatarHtml(p, extraClass = '') {
  if (p.photo) return `<div class="avatar avatar--photo ${extraClass}"><img src="${p.photo}" alt=""></div>`;
  return `<div class="avatar pp-av ${extraClass}" style="--tc:var(--${personColor(p)})" aria-hidden="true">${escapeHtml(initials(p.name))}</div>`;
}

/* ======================= Navegação ======================= */

export function openPerson(id) {
  closeSheet();
  UI.tab = 'pessoas';
  UI.personId = id;
  UI.personShowAll = false;
  history.pushState(null, '', '#/pessoas/' + id);
  render();
  window.scrollTo(0, 0);
}

export function renderPeople(main) {
  if (UI.personId) {
    const p = personById(UI.personId);
    if (p) { renderPerson(main, p); return; }
    UI.personId = null;
  }
  const wrap = el('<div class="stack"></div>');
  main.appendChild(wrap);

  if (!STATE.people.length) {
    wrap.appendChild(el(`
      <div class="empty card" data-first-use>${emptyArtHtml('handshake')}
        <p class="display">Ainda ninguém</p>
        <p>Junta quem te deve, a quem deves e quem apoias.</p>
        <button type="button" class="btn btn-accent" data-action="pp-new-person">${iconPlus}Adicionar pessoa</button>
      </div>`));
    return;
  }

  // A escolha no topo filtra o ecrã todo: o resumo e a lista.
  const counts = peopleCounts();
  let filter = UI.peopleFilter || 'todos';
  if (filter !== 'todos' && !counts[filter]) filter = UI.peopleFilter = 'todos';
  if (counts.kilapes && counts.apoio) {
    const tab = (f, label) => `<button type="button" role="tab" aria-selected="${filter === f}" class="${filter === f ? 'active' : ''}" data-action="people-filter" data-f="${f}">${label}<span class="pp-count"> · ${counts[f]}</span></button>`;
    wrap.appendChild(el(`<div class="segmented" role="tablist" aria-label="Mostrar">${tab('todos', 'Todas')}${tab('kilapes', 'Kilapes')}${tab('apoio', 'Apoio')}</div>`));
  }
  wrap.appendChild(summaryCard(filter));
  sectionsFor(filter).forEach((s) => wrap.appendChild(el(sectionHtml(s))));
}

/* ----------------------- Em resumo (carrossel: um assunto por slide) ----------------------- */

/** Pessoas → barras do slide (as 3 maiores), relativas à maior. */
const barsOf = (items) => {
  const top = items.filter((x) => x.value > 0).sort((a, b) => b.value - a.value).slice(0, 3);
  const max = top.length ? top[0].value : 1;
  return top.map((x) => ({ name: x.name, value: x.value, pct: Math.max(4, (x.value / max) * 100) }));
};

/**
 * Os slides de cada filtro: só os que têm alguma coisa para dizer.
 * { tone: 'in' (a teu favor, cheio) | 'sup' (apoio, violeta) | 'plain', label, value (número ou texto), line, alert, bars, blocks }
 */
function slidesFor(filter) {
  const s = peopleSummary();
  const year = supportYear();
  const yr = currentYear();
  const lateToMe = s.late.filter((x) => x.balance > 0).length;
  const lateByMe = s.late.filter((x) => x.balance < 0).length;
  const lateWord = (n) => `${n} ${n === 1 ? 'atrasado' : 'atrasados'}`;
  const kil = peopleRows('kilapes');
  const slides = {};
  if (s.toMe > 0) {
    const one = s.nByMe === 1 ? kil.find((r) => r.balance < 0) : null;
    const also = s.byMe > 0 ? ` · e tu deves <span class="v">${compact(s.byMe)}</span>${one ? ` a ${escapeHtml(shortName(one.person.name))}` : ''}` : '';
    slides.dev = {
      tone: 'in', label: 'Devem-te', value: s.toMe, line: `${plural(s.nToMe, 'pessoa', 'pessoas')}${also}`, alert: lateToMe ? lateWord(lateToMe) : '',
      bars: barsOf(kil.filter((r) => r.balance > 0).map((r) => ({ name: shortName(r.person.name), value: r.balance })))
    };
  }
  if (s.byMe > 0) {
    const one = s.nByMe === 1 ? kil.find((r) => r.balance < 0) : null;
    const line = one ? `a ${escapeHtml(shortName(one.person.name))}${one.due && one.due.nextDate ? `, até ${dayMonth(one.due.nextDate)}` : ''}` : `a ${plural(s.nByMe, 'pessoa', 'pessoas')}`;
    slides.deves = {
      tone: 'plain', label: 'Deves', value: s.byMe, line, alert: lateByMe ? lateWord(lateByMe) : '',
      bars: s.nByMe > 1 ? barsOf(kil.filter((r) => r.balance < 0).map((r) => ({ name: shortName(r.person.name), value: -r.balance }))) : []
    };
  }
  // A próxima prestação combinada (a teu favor ou tua).
  const next = kil.filter((r) => r.due && r.due.plan && r.due.days >= 0).sort((a, b) => a.due.days - b.due.days)[0];
  if (next) {
    const mine = next.due.entry.kind === 'lend';
    const p = next.due.plan;
    slides.prox = {
      tone: 'plain', label: mine ? 'Próxima prestação a receber' : 'A tua próxima prestação', value: p.nextAmount,
      line: `${escapeHtml(shortName(next.person.name))}, ${whenText(next.due.nextDate)} · ${p.covered} de ${p.n}`,
      blocks: p.n <= 24 ? { n: p.n, covered: p.covered } : null
    };
  }
  if (year.total > 0) {
    const whom = year.people && year.unknown ? `a ${plural(year.people, 'pessoa', 'pessoas')} e a quem não conheces` : year.people ? `a ${plural(year.people, 'pessoa', 'pessoas')}` : 'a quem não conheces';
    slides.apoio = {
      tone: 'sup', label: `Apoiaste em ${yr}`, value: year.total, line: `${whom} · ${pctLabel(year.pct)} das tuas saídas`,
      bars: barsOf(topSupported(yr, 3).filter((t) => t.person).map((t) => ({ name: shortName(t.name), value: t.value })))
    };
    if (year.unknown > 0 && year.known > 0) slides.desc = { tone: 'plain', label: 'A quem não conheces', value: year.unknown, line: `${pctLabel((year.unknown / year.total) * 100)} do teu apoio · sem nome nem ficha` };
    const nowM = Number(todayISO().slice(5, 7));
    const month = supportByMonth(yr)[nowM - 1];
    if (month > 0) {
      const mKey = todayISO().slice(0, 7);
      const who = [...new Set(supportTx().filter((t) => t.date.startsWith(mKey) && !t.forgiveId && t.personId).map((t) => personById(t.personId)).filter(Boolean).map((p) => shortName(p.name)))];
      slides.mes = { tone: 'plain', label: 'Apoio este mês', value: month, line: who.length ? escapeHtml(listText(who.slice(0, 2)) + (who.length > 2 ? ' e outras' : '')) : 'a quem não conheces' };
    }
    const top = topSupported(yr, 1)[0];
    if (top && top.person) slides.mais = { tone: 'plain', label: 'Quem mais apoias', value: escapeHtml(shortName(top.name)), line: `<span class="v">${formatKz(top.value)}</span> · ${pctLabel((top.value / year.total) * 100)} do teu apoio` };
  }
  const order = filter === 'kilapes' ? ['dev', 'deves', 'prox'] : filter === 'apoio' ? ['apoio', 'mes', 'mais', 'desc'] : ['dev', 'deves', 'apoio', 'prox'];
  const list = order.map((k) => slides[k]).filter(Boolean);
  return list.length ? list : [{ tone: 'plain', label: 'Em aberto', value: 'Nada', line: 'Ninguém te deve e não deves a ninguém.' }];
}

function slideHtml(s, i, total) {
  const tone = s.tone === 'in' ? ' pp-slide--in' : s.tone === 'sup' ? ' pp-slide--sup' : ' tile--plain';
  const value = typeof s.value === 'number' ? bigKz(s.value) : s.value;
  const alert = s.alert ? `<span class="badge badge--bad">${iconOver}${s.alert}</span>` : '';
  const bars = (s.bars || []).length > 1 ? `
    <div class="pp-bars">${s.bars.map((b) => `
      <div class="pp-bars__r"><span>${escapeHtml(b.name)}</span><div class="bar"><i style="--w:${b.pct.toFixed(1)}%"></i></div><b class="v">${compact(b.value)}</b></div>`).join('')}
    </div>` : '';
  const blocks = s.blocks ? `<div class="pp-blocks pp-blocks--slide" style="grid-template-columns:repeat(${s.blocks.n},minmax(0,1fr))">${Array.from({ length: s.blocks.n }, (_, j) => `<i class="${j < s.blocks.covered ? 'on' : j === s.blocks.covered ? 'next' : ''}"></i>`).join('')}</div>` : '';
  return `
    <div class="tile pp-slide${tone}" role="group" aria-roledescription="slide" aria-label="${i + 1} de ${total}">
      <div class="pp-slide__top"><span class="pp-slide__label">${s.label}</span>${alert}</div>
      <b class="pp-slide__v">${value}</b>
      <span class="pp-slide__l">${s.line}</span>
      ${bars}${blocks}
      ${total > 1 ? `<div class="pp-dots" aria-hidden="true">${Array.from({ length: total }, (_, j) => `<span class="${j === i ? 'on' : ''}"></span>`).join('')}</div>` : ''}
    </div>`;
}

function summaryCard(filter) {
  const slides = slidesFor(filter);
  return el(`
    <section class="pp-res" aria-label="Em resumo">
      <div class="pp-car" role="region" aria-label="Em resumo${slides.length > 1 ? ': desliza para ver mais' : ''}" tabindex="0">
        ${slides.map((s, i) => slideHtml(s, i, slides.length)).join('')}
      </div>
    </section>`);
}

/* ----------------------- A lista, por grupos ----------------------- */

const isLate = (r) => r.kilape && r.due && r.due.days < 0;

/** Os grupos de cada filtro: { title, total, rows, more }. Em "Todas", cada grupo mostra até 3. */
function sectionsFor(filter) {
  const rows = peopleRows(filter);
  const sum = (xs, f) => xs.reduce((t, r) => t + f(r), 0);
  const supLink = more('Ver o apoio mês a mês', 'data-action="pp-support"');
  if (filter === 'kilapes') {
    const toMe = rows.filter((r) => r.balance > 0), byMe = rows.filter((r) => r.balance < 0);
    return [
      { title: 'Devem-te', total: `<span class="v">${compact(sum(toMe, (r) => r.balance))}</span>`, rows: toMe },
      { title: 'Deves', total: `<span class="v">${compact(sum(byMe, (r) => -r.balance))}</span>`, rows: byMe }
    ].filter((s) => s.rows.length);
  }
  if (filter === 'apoio') {
    return [{ title: `Apoio em ${currentYear()}`, total: `<span class="v">${compact(supportYear().total)}</span>`, rows, link: supLink, apoio: true }];
  }
  const late = rows.filter(isLate);
  const kil = rows.filter((r) => r.kilape && !isLate(r));
  const sup = rows.filter((r) => !r.kilape && r.apoio);
  const rest = rows.filter((r) => !r.kilape && !r.apoio);
  const cut = (xs, f, label, fallback = '') => ({ rows: xs.slice(0, 3), link: xs.length > 3 ? more(`Ver ${label} ${xs.length}`, `data-action="people-filter" data-f="${f}"`) : fallback });
  const yearSup = supportYear().total;
  return [
    { title: 'Em atraso', total: late.length > 1 ? String(late.length) : '', rows: late, inLate: true },
    { title: 'Kilapes', total: kil.length > 1 ? String(kil.length) : '', ...cut(kil, 'kilapes', 'os') },
    { title: yearSup ? `Apoio em ${currentYear()}` : 'Apoio', total: yearSup ? `<span class="v">${compact(yearSup)}</span>` : '', ...cut(sup, 'apoio', 'as', supLink) },
    { title: 'Sem nada em aberto', rows: rest }
  ].filter((s) => s.rows.length);
}

const sectionHtml = (s) => `
  <section class="pp-sec" aria-label="${s.title}">
    <div class="pp-sec__head"><h2>${s.title}</h2>${s.total ? `<span>${s.total}</span>` : ''}</div>
    <div class="list pp-list">${s.rows.map((r) => rowHtml(r, s.inLate, s.apoio)).join('')}</div>
    ${s.link || ''}
  </section>`;

/* ----------------------- Linha da pessoa ----------------------- */
function rowHtml(r, inLate = false, apoioView = false) {
  const { person: p, balance, due, support, rule } = r;
  let sub = '', value = '', small = '', cls = '', action = '';
  if (r.kilape && !apoioView) {
    const owes = balance > 0;
    // Com dívidas dos dois lados, o prazo pode ser do lado contrário ao do saldo.
    const dueToMe = due ? due.entry.kind === 'lend' : owes;
    if (isLate(r)) {
      // Em atraso: a ação está logo ali (Recebi/Paguei). Vermelho só aqui, sempre com ícone e palavra.
      const v = `<span class="v">${compact(due.plan ? due.plan.nextAmount : due.remaining)}</span>`;
      const ago = `há ${plural(-due.days, 'dia', 'dias')}`;
      sub = `<span class="pp-late">${iconOver}${dueToMe ? 'deve' : 'deves'} ${v} ${inLate ? ago : `· em atraso ${ago}`}</span>`;
      action = `<button type="button" class="btn-soft" data-action="pp-settle" data-id="${p.id}" data-kind="${due.entry.kind}">${dueToMe ? 'Recebi' : 'Paguei'}</button>`;
    } else if (due && due.plan) {
      sub = `${dueToMe ? 'prestação' : 'a tua prestação'} de <span class="v">${compact(due.plan.nextAmount)}</span> · ${whenText(due.nextDate)} · ${due.plan.covered} de ${due.plan.n}`;
    } else if (due) {
      sub = `${dueToMe === owes ? '' : `${dueToMe ? 'deve-te' : 'deves'} <span class="v">${compact(due.remaining)}</span> · `}${dueText(due.days, due.nextDate)}`;
    } else {
      sub = 'sem prazo';
    }
    value = formatNum(Math.abs(balance));
    small = owes ? 'deve-te' : 'deves';
    cls = owes ? ' t-pos' : '';
  } else if (r.apoio) {
    const last = support.last;
    sub = rule
      ? `<span class="v">${compact(rule.amount)}</span> ${rule.frequency === 'weekly' ? 'todas as semanas' : `todos os meses · dia ${Number(rule.startDate.slice(8, 10))}`}`
      : last ? `${last.description ? escapeHtml(last.description.toLowerCase()) + ' · ' : ''}${agoText(last.date)}` : 'apoio';
    value = formatNum(support.year || support.total);
    small = support.year ? plural(support.yearCount, 'vez', 'vezes') : 'ao todo';
  } else {
    const since = settledSince(p.id);
    sub = since ? `quites desde ${agoText(since).replace(/^(em|a|há) /, '')}` : 'sem movimentos';
  }
  return `
    <div class="pp-row" role="button" tabindex="0" data-action="open-person" data-id="${p.id}">
      ${personAvatarHtml(p)}
      <span class="pp-row__body"><span class="pp-row__name">${escapeHtml(p.name)}</span><span class="pp-row__sub">${sub}</span></span>
      ${action || (value ? `<span class="pp-row__v"><b class="v${cls}">${value}</b>${small ? `<small>${small}</small>` : ''}</span>` : '')}
    </div>`;
}

/* ----------------------- O apoio mês a mês (folha) ----------------------- */
export function openSupportSheet() {
  const year = currentYear();
  const sy = supportYear(year);
  const total = sy.total;
  const body = el('<div class="stack pp-apoio"></div>');
  if (!total) {
    body.appendChild(el(`<p class="card__b">Em ${year} ainda não registaste apoio. Ao todo, já deste <b class="v">${formatKz(supportTx().reduce((s, t) => s + t.amount, 0))}</b>.</p>`));
    openSheet(`Apoio em ${year}`, body);
    return;
  }
  const nowM = Number(todayISO().slice(5, 7));
  const byMonth = supportByMonth(year).slice(0, nowM);
  const peak = byMonth.reduce((b, v, i) => (v > byMonth[b] ? i : b), 0);
  const peakTxt = byMonth.filter((v) => v > 0).length > 1
    ? `${cap(monthYear(`${year}-${String(peak + 1).padStart(2, '0')}-01`).split(' de ')[0])} foi o mês com mais apoio.`
    : '';
  body.appendChild(el(`<div>${ask('Quanto apoias por mês?', `Em média <span class="v">${formatKz(Math.round(total / nowM))}</span>.`, peakTxt)}</div>`));
  const rows = byMonth.map((v, i) => ({
    label: MONTHS_1[i], value: v, current: i === nowM - 1,
    tip: `${monthShortLabel(`${year}-${String(i + 1).padStart(2, '0')}`)}: ${formatKz(v)}`
  }));
  body.appendChild(el(`<div class="pp-viz">${divergingColumnsHtml(rows, (v) => formatKzCompact(v).replace('Kz ', ''))}</div>`));
  const top = topSupported(year);
  if (top.length) {
    const max = Math.max(...top.map((t) => t.value)) || 1;
    body.appendChild(el(`
      <div class="pp-top">
        <p class="card__q">Quem mais apoiaste</p>
        ${sy.unknown > 0 && sy.known > 0 ? `<p class="card__b"><span class="v">${formatKz(sy.known)}</span> a pessoas que conheces e <span class="v">${formatKz(sy.unknown)}</span> a quem não conheces.</p>` : ''}
        ${top.map((t) => `
          <div class="pp-top__r">
            <div class="pp-top__h"><span>${escapeHtml(t.name)}</span><b><span class="v">${formatKz(t.value)}</span> <small>${pctLabel((t.value / total) * 100)}</small></b></div>
            <div class="bar"><i style="--w:${Math.max(1.5, (t.value / max) * 100).toFixed(1)}%;--tc:${t.other ? 'var(--text-3)' : 'var(--sup)'}"></i></div>
          </div>`).join('')}
      </div>`));
  }
  openSheet(`Apoio em ${year}`, body);
  wireTips(qs('[data-viz]', body));
}

/* ======================= Página da pessoa ======================= */

function renderPerson(main, p) {
  const bal = personBalance(p.id);
  const owes = bal > 0;
  const sup = personSupport(p.id);
  const since = firstRecord(p.id);
  const loans = openLoans(p.id);
  const wrap = el('<div class="stack"></div>');
  main.appendChild(wrap);

  // Quem é: a foto (ou as iniciais na cor da pessoa), a relação e desde quando.
  const sinceTxt = since ? `contas juntas desde ${monthYear(since).replace(` de ${currentYear()}`, '')}` : 'ainda sem movimentos';
  wrap.appendChild(el(`
    <section class="pp-hero">
      ${personAvatarHtml(p, 'avatar--md')}
      <div class="pp-hero__txt">
        <b>${p.relation ? escapeHtml(cap(p.relation)) : cap(sinceTxt)}</b>
        ${p.relation ? `<span>${sinceTxt}</span>` : ''}
      </div>
    </section>`));

  // Os dois números: o kilape (cheio quando é a teu favor) e o apoio (violeta quando há).
  const lentOpen = loans.reduce((s, l) => s + l.amount, 0);
  const settled = settledSince(p.id);
  const hasKilapes = entriesFor(p.id).length > 0;
  const tile = (cls, style, label, value, sub, muted = false) => `
    <div class="tile ${cls}"${style ? ` style="${style}"` : ''}>
      <span class="tile__label">${label}</span>
      <b class="tile__value${muted ? ' pp-muted' : ''}">${value}</b>
      <span class="tile__sub">${sub}</span>
    </div>`;
  const left = bal !== 0
    ? tile(owes ? 'tile--in' : 'tile--plain', '', owes ? 'Deve-te' : 'Deves-lhe', `<span class="v">${formatKzShort(Math.abs(bal)).replace('Kz ', '')}</span>`,
      lentOpen > Math.abs(bal) ? `de <span class="v">${compact(lentOpen)}</span> ${owes ? 'emprestados' : 'que pediste'}` : owes ? 'emprestados' : 'que pediste')
    : hasKilapes
      ? tile('tile--plain', '', 'Kilapes', 'Quites', settled ? `desde ${shortDate(settled)}` : 'nada em aberto')
      : tile('tile--plain', '', 'Kilapes', 'Nenhum', 'nada emprestado', true);
  const heart = `<span class="pp-heart">${iconHeart}</span>`;
  const right = sup.total
    ? tile('pp-tile--sup', '--tc:var(--sup)', `${heart}Apoiaste`, `<span class="v">${formatKzShort(sup.year || sup.total).replace('Kz ', '')}</span>`,
      sup.year ? `em ${currentYear()} · ${plural(sup.yearCount, 'vez', 'vezes')}` : 'ao todo')
    : tile('tile--plain', '', `${heart}Apoiaste`, 'Nada', `em ${currentYear()}`, true);
  wrap.appendChild(el(`<div class="tiles pp-tiles">${left}${right}</div>`));

  if (loans.length) wrap.appendChild(el(onTimeHtml(loans)));

  // Tudo o que se faz com a pessoa começa aqui: acertar (se há saldo), registar (o resto escolhe-se na folha:
  // Emprestei / Pedi / Apoiei), apoiar e uma conforme o momento. No máximo quatro.
  const reg = (kind) => `data-action="pp-register" data-kind="${kind}" data-person-id="${p.id}"`;
  const phone = (p.phone || '').replace(/[^\d+]/g, '');
  const btn = (a, ic, l, c = '') => `<button type="button" class="pp-act" ${a}><span class="pp-act__ic${c}">${ic}</span>${l}</button>`;
  const fourth = owes ? btn(`data-action="pp-remind" data-id="${p.id}"`, iconMessage, 'Lembrar')
    : hasKilapes ? btn(`data-action="pp-statement" data-id="${p.id}"`, iconDoc, 'Extrato')
      : phone ? `<a class="pp-act" href="tel:${phone}"><span class="pp-act__ic">${iconPhone}</span>Ligar</a>` : '';
  const settle = bal !== 0 ? btn(`data-action="pp-settle" data-id="${p.id}"`, owes ? iconArrowIn : iconArrowOut, owes ? 'Recebi' : 'Paguei', owes ? ' pp-act__ic--in' : ' pp-act__ic--main') : '';
  const loanBtns = bal > 0 ? btn(reg('lend'), iconArrowOut, 'Emprestar')
    : bal < 0 ? btn(reg('borrow'), iconArrowIn, 'Pedir')
      : btn(reg('lend'), iconArrowOut, 'Emprestar') + btn(reg('borrow'), iconArrowIn, 'Pedir');
  wrap.appendChild(el(`<div class="pp-acts">${settle}${loanBtns}${btn(reg('support'), iconHeart, 'Apoiar', ' pp-act__ic--sup')}${fourth}</div>`));

  wrap.appendChild(timelineCard(p, bal));

  const stats = statsHtml(p, sup);
  if (stats) wrap.appendChild(el(stats));

  if (p.note) wrap.appendChild(el(`<section class="card pp-note-card" aria-label="Nota"><p class="card__q">Nota</p><p class="pp-note-card__t">${escapeHtml(p.note)}</p></section>`));
}

/** O menu dos 3 pontos no topo da página da pessoa: editar o contacto, enviar o extrato e apagar. */
export function openPersonMenu(personId) {
  const p = personById(personId);
  if (!p) return;
  const hasEntries = entriesFor(p.id).length > 0;
  const body = el(`
    <div class="menu-list">
      <button type="button" class="menu-row" data-action="edit-person" data-id="${p.id}" data-close-sheet>
        <span class="menu-row__label">Editar contacto<span>${p.phone ? escapeHtml(p.phone) : 'Nome, relação, telefone e foto'}</span></span>${iconChevronRight}
      </button>
      ${hasEntries ? `<button type="button" class="menu-row" data-action="pp-statement" data-id="${p.id}" data-close-sheet>
        <span class="menu-row__label">Enviar extrato<span>Tudo o que houve entre vocês, para partilhar</span></span>${iconChevronRight}
      </button>` : ''}
      <button type="button" class="menu-row danger" data-action="delete-person" data-id="${p.id}" data-close-sheet>
        <span class="menu-row__icon" aria-hidden="true">${iconTrash}</span>
        <span class="menu-row__label">Apagar ${escapeHtml(shortName(p.name))}<span>Pede confirmação</span></span>
      </button>
    </div>`);
  openSheet(escapeHtml(p.name), body);
}

/* ----------------------- Vai a tempo? ----------------------- */
const BADGE = {
  ok: ['badge', iconCheck], warn: ['badge badge--warn', iconAlert],
  bad: ['badge badge--bad', iconOver], none: ['badge', '']
};
function badgeHtml(kind, text) {
  const [cls, ic] = BADGE[kind];
  return `<span class="${cls}">${ic}${text}</span>`;
}

function loanStatus(l) {
  if (l.plan) {
    const p = l.plan;
    if (l.status === 'late') return badgeHtml('bad', 'atrasada');
    if (p.covered > p.dueCount) return badgeHtml('ok', 'sim, até adiantada');
    return badgeHtml('ok', 'sim, a tempo');
  }
  if (l.status === 'late') return badgeHtml('bad', 'atrasado');
  if (l.status === 'soon') return badgeHtml('warn', l.days === 0 ? 'vence hoje' : 'perto do prazo');
  if (l.status === 'ok') return badgeHtml('ok', 'sim, até agora');
  return badgeHtml('none', 'sem prazo');
}

function loanBodyHtml(l) {
  const mine = l.entry.kind === 'lend';
  const late = l.status === 'late' ? ` ${mine ? 'Devia ter pago' : 'Devias ter pago'} há ${plural(-l.days, 'dia', 'dias')}.` : '';
  const kz = (v) => `<b class="v">${formatKz(v)}</b>`;
  if (l.plan) {
    const p = l.plan;
    const blocks = p.n <= 24
      ? `<div class="pp-blocks" role="img" aria-label="${p.n} prestações: ${p.covered} pagas" style="grid-template-columns:repeat(${p.n},minmax(0,1fr))">${Array.from({ length: p.n }, (_, i) => `<i class="${i < p.covered ? 'on' : i === p.covered ? (l.status === 'late' ? 'next late' : 'next') : ''}"></i>`).join('')}</div>`
      : `<div class="bar"><i style="--w:${((p.covered / p.n) * 100).toFixed(1)}%;--tc:var(--pos)"></i></div>`;
    return `${blocks}
      <p class="pp-sum__txt"><b>${p.covered} de ${p.n} prestações</b> de ${kz(p.amount)}, ${planRhythm(l.entry.plan)}. ${l.nextDate ? `A próxima é <b>${longDate(l.nextDate)}</b>; a última, ${shortDate(p.last)}.` : ''}${late}</p>`;
  }
  // A barra: o que já foi pago; num atraso sem nada pago, o prazo que já passou (vermelho, com a palavra no selo).
  const bar = l.paid > 0
    ? `<div class="bar"><i style="--w:${((l.paid / l.amount) * 100).toFixed(1)}%;--tc:var(--pos)"></i></div>`
    : l.status === 'late' ? '<div class="bar"><i style="--w:100%;--tc:var(--neg)"></i></div>' : '';
  const paid = l.paid > 0 ? ` Já ${mine ? 'pagou' : 'pagaste'} ${kz(l.paid)} de ${kz(l.amount)}.` : '';
  if (!l.entry.due) return `<p class="pp-sum__txt">${kz(l.remaining)} sem prazo combinado.${paid}</p>${bar}`;
  return `<p class="pp-sum__txt">${kz(l.remaining)} para devolver até <b>${longDate(l.entry.due)}</b>.${paid}${late}</p>${bar}`;
}

function onTimeHtml(loans) {
  const mine = loans.some((l) => l.entry.kind === 'lend');
  const multi = loans.length > 1;
  return `
    <section class="card pp-ontime" aria-label="Prazos">
      <div class="card-head pp-head"><h2>${mine ? 'Vai a tempo?' : 'Vais a tempo?'}</h2>${multi ? '' : loanStatus(loans[0])}</div>
      ${loans.map((l) => `
        <div class="pp-loan">
          ${multi ? `<div class="pp-loan__head"><span>${l.entry.kind === 'lend' ? 'Emprestaste' : 'Pediste'} <span class="v">${formatKz(l.amount)}</span> · ${shortDate(l.entry.date)}${l.entry.note ? ` · ${escapeHtml(l.entry.note)}` : ''}</span>${loanStatus(l)}</div>` : ''}
          ${loanBodyHtml(l)}
          <button type="button" class="link-more pp-terms" data-action="loan-terms" data-id="${l.id}">${l.entry.due || l.entry.plan ? 'Mudar o prazo' : 'Combinar prazo'}${iconChevronRight}</button>
        </div>`).join('')}
    </section>`;
}

/* ----------------------- O que aconteceu entre vocês? ----------------------- */
const VISIBLE = 6;
function timelineCard(p, bal) {
  const items = personTimeline(p.id);
  const card = el(`<section class="card pp-chat-card" aria-label="Histórico"><div class="card-head pp-head"><h2>O que aconteceu entre vocês?</h2></div><div class="pp-chat"></div></section>`);
  const list = qs('.pp-chat', card);
  if (!items.length) {
    list.appendChild(el(`<p class="t-foot">Ainda nada com ${escapeHtml(shortName(p.name))}.</p>`));
    return card;
  }
  const shown = UI.personShowAll || items.length <= VISIBLE ? items : items.slice(-VISIBLE);
  if (shown.length < items.length) {
    list.appendChild(el(`<button type="button" class="pp-link pp-chat__all" data-action="person-show-all">Ver tudo desde ${items[0].date.slice(0, 4)} · ${items.length}</button>`));
  }
  shown.forEach((it, i) => {
    if (it.type === 'reminder') {
      list.appendChild(el(`<p class="pp-chat__mid">${iconMessage}Lembraste no WhatsApp · ${shortDate(it.date)}</p>`));
      return;
    }
    // Cor com sentido: o que emprestaste (a teu favor) na cor das entradas, o apoio em violeta; o resto neutro.
    const sup = it.type === 'support' || it.kind === 'forgive';
    const cls = sup ? 'pp-b--sup' : it.side === 'me' && it.kind === 'lend' ? 'pp-b--mine' : '';
    const action = it.type === 'support' ? `data-action="open-tx-sheet" data-id="${it.id}"` : `data-action="edit-kilape-entry" data-id="${it.id}"`;
    list.appendChild(el(`
      <button type="button" class="pp-b ${it.side === 'me' ? 'pp-b--me' : 'pp-b--them'} ${cls}" ${action}>
        <small class="pp-b__t">${sup ? iconHeart : ''}${escapeHtml(it.title)}</small>
        <b class="v">${formatKz(it.amount)}</b>
        <small>${it.text ? `${escapeHtml(it.text)} · ` : ''}${shortDate(it.date)}</small>
      </button>`));
    if (it.settledAfter && i < shown.length - 1) list.appendChild(el(`<div class="kp-mark">${iconCheck}Ficaram quites · ${shortDate(it.date)}</div>`));
  });
  // O ponto de situação só faz sentido quando há kilapes (o apoio não se devolve).
  if (items.some((it) => it.type === 'entry')) {
    const now = bal > 0 ? `<span class="t-pos">falta <span class="v">${compact(bal)}</span></span>` : bal < 0 ? `deves <span class="v">${compact(-bal)}</span>` : 'quites';
    list.appendChild(el(`<div class="pp-chat__now">Agora · ${now}</div>`));
  }
  return card;
}

/* ----------------------- Como costuma correr? ----------------------- */
function statsHtml(p, sup) {
  const s = personStats(p.id);
  if (!s) return '';
  const row = (l, v, sub) => `<div class="pp-kv"><span>${l}${sub ? `<small>${sub}</small>` : ''}</span><b>${v}</b></div>`;
  const kz = (v) => `<span class="v">${formatNum(v)}</span>`;
  const rows = [
    row('Emprestaste ao todo', kz(s.lent), `${plural(s.count, 'vez', 'vezes')} desde ${s.since}`),
    row('Já devolveu', kz(s.back), s.late ? `${plural(s.late, 'kilape atrasado', 'kilapes atrasados')}` : s.open > 0 ? `falta <span class="v">${formatKz(s.open)}</span>` : 'tudo'),
    s.avgDays !== null ? row('Costuma acertar em', plural(s.avgDays, 'dia', 'dias'), s.avgAgreed !== null ? `combinaram ${s.avgAgreed}` : '') : '',
    s.due ? row('Prazos cumpridos', `${s.onTime} de ${s.due}`, s.due - s.onTime ? `${s.due - s.onTime} com atraso` : 'todos a tempo') : '',
    sup.total ? row(`<span class="pp-heart">${iconHeart}</span>Apoiaste ao todo`, kz(sup.total), '') : ''
  ].filter(Boolean);
  return `
    <section class="card pp-stats-card" aria-label="Como costuma correr">
      <div class="card-head pp-head"><h2>Como costuma correr?</h2></div>
      <div class="pp-kvs">${rows.join('')}</div>
      <p class="t-foot">São só factos do vosso histórico, para te ajudar a decidir. Ninguém recebe nota.</p>
    </section>`;
}

/* ======================= Peças das folhas ======================= */


const newPersonRecord = (name) => ({ id: DB.uid(), name, phone: '', note: '', photo: null, relation: '', reminders: [], createdAt: todayISO() });

/** Pessoas pela atividade mais recente (kilapes ou apoio). */
export function peopleByRecent() {
  const last = new Map();
  STATE.kilapes.forEach((k) => { if ((last.get(k.personId) || '') < k.date) last.set(k.personId, k.date); });
  supportTx().forEach((t) => { if (t.personId && (last.get(t.personId) || '') < t.date) last.set(t.personId, t.date); });
  return [...STATE.people].sort((a, b) => (last.get(b.id) || '').localeCompare(last.get(a.id) || '') || a.name.localeCompare(b.name, 'pt'));
}

/** Conta do último registo com a pessoa (o acerto costuma passar pela mesma), senão a primeira. */
function lastAccountFor(personId) {
  const ks = entriesFor(personId).filter((k) => k.accountId).map((k) => [k.date, k.accountId]);
  const ts = supportTx(personId).filter((t) => t.accountId).map((t) => [t.date, t.accountId]);
  const last = [...ks, ...ts].sort((a, b) => a[0].localeCompare(b[0])).pop();
  return last && STATE.accounts.some((a) => a.id === last[1]) ? last[1] : (STATE.accounts[0] ? STATE.accounts[0].id : '');
}

const accName = (id) => { const a = STATE.accounts.find((x) => x.id === id); return a ? a.name : ''; };
const dateWord = (iso) => (iso === todayISO() ? 'hoje' : iso === addDays(todayISO(), -1) ? 'ontem' : shortDate(iso));

export const supportCatOps = () => catOps(SUPPORT_CAT, 'expense', { color: 'c7', icon: 'care' });

/* ----------------------- Prazo de um empréstimo ----------------------- */
const DUE_QUICK = [['7d', '1 semana'], ['eom', 'Fim do mês'], ['pick', 'Escolher…']];
function endOfMonth() {
  const now = new Date();
  const end = localISO(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  return end === todayISO() ? localISO(new Date(now.getFullYear(), now.getMonth() + 2, 0)) : end;
}

/** Bloco "Como vai devolver?": de uma vez (data) · em prestações · sem prazo. */
function termsHtml(entry, label) {
  const mode = entry && entry.plan ? 'plan' : entry && entry.due ? 'once' : 'none';
  const first = entry && entry.plan ? entry.plan.first : addDays(todayISO(), 7);
  const every = entry && entry.plan ? entry.plan.every : 'week';
  return `
    <div class="field">
      <label class="pp-terms-label">${label}</label>
      <div class="chip-group" id="ppTerms">
        <button type="button" class="chip${mode === 'once' ? ' active' : ''}" data-terms="once">De uma vez</button>
        <button type="button" class="chip${mode === 'plan' ? ' active' : ''}" data-terms="plan">Em prestações</button>
        <button type="button" class="chip${mode === 'none' ? ' active' : ''}" data-terms="none">Sem prazo</button>
      </div>
    </div>
    <div class="pp-box${mode === 'once' ? '' : ' hidden'}" id="ppOnce">
      <div class="chip-group" id="ppDue">
        ${entry && entry.due ? `<button type="button" class="chip active" data-due="keep">${shortDate(entry.due)}</button>` : ''}
        ${DUE_QUICK.map(([v, l], i) => `<button type="button" class="chip${!(entry && entry.due) && i === 0 ? ' active' : ''}" data-due="${v}">${l}</button>`).join('')}
      </div>
      <input class="input hidden" type="date" name="due" min="${todayISO()}" aria-label="Data do prazo">
      <p class="pp-box__txt" id="ppOnceTxt"></p>
    </div>
    <div class="pp-box${mode === 'plan' ? '' : ' hidden'}" id="ppPlan">
      <div class="grid-2">
        <div class="field"><label>Cada prestação</label><input class="input" type="number" inputmode="decimal" min="0" name="inst" value="${entry && entry.plan ? entry.plan.amount : ''}" placeholder="Kz"></div>
        <div class="field"><label>A primeira</label><input class="input" type="date" name="first" value="${first}"></div>
      </div>
      <div class="chip-group" id="ppEvery">
        <button type="button" class="chip${every === 'week' ? ' active' : ''}" data-every="week">Todas as semanas</button>
        <button type="button" class="chip${every === 'month' ? ' active' : ''}" data-every="month">Todos os meses</button>
      </div>
      <div class="pp-blocks pp-blocks--sm" id="ppBlocks"></div>
      <p class="pp-box__txt" id="ppPlanTxt"></p>
    </div>`;
}

/** Liga o bloco de prazo; devolve () => { due, plan } ou { error }. */
function wireTerms(form, getAmount, entry, onChange = () => {}) {
  const getMode = singleChoice(form, '#ppTerms .chip', 'terms', (v) => {
    qs('#ppOnce', form).classList.toggle('hidden', v !== 'once');
    qs('#ppPlan', form).classList.toggle('hidden', v !== 'plan');
    update();
  });
  const getDue = singleChoice(form, '#ppDue .chip', 'due', (v) => {
    form.due.classList.toggle('hidden', v !== 'pick');
    if (v === 'pick') form.due.focus();
    update();
  });
  const getEvery = singleChoice(form, '#ppEvery .chip', 'every', (v) => {
    if (!form.first.dataset.touched) form.first.value = v === 'month' ? addMonths(todayISO(), 1) : addDays(todayISO(), 7);
    update();
  });
  const dueDate = () => {
    const c = getDue();
    if (c === 'keep') return entry.due;
    if (c === '7d') return addDays(todayISO(), 7);
    if (c === 'eom') return endOfMonth();
    return form.due.value || null;
  };
  const plan = () => ({ amount: parseFloat(form.inst.value) || 0, every: getEvery() || 'week', first: form.first.value });
  function update() {
    const amount = getAmount();
    const mode = getMode();
    if (mode === 'once') {
      const d = dueDate();
      qs('#ppOnceTxt', form).innerHTML = d ? `Até <b>${longDate(d)}</b>. Aparece no Início quando estiver perto.` : '';
    }
    if (mode === 'plan') {
      const p = plan();
      const sched = amount > 0 && p.amount > 0 && p.first ? planSchedule(amount, p) : [];
      const n = sched.length;
      qs('#ppBlocks', form).innerHTML = n && n <= 24 ? Array.from({ length: n }, () => '<i></i>').join('') : '';
      qs('#ppBlocks', form).style.gridTemplateColumns = `repeat(${Math.max(1, Math.min(n, 24))},minmax(0,1fr))`;
      qs('#ppPlanTxt', form).innerHTML = n
        ? `<b>${plural(n, 'prestação', 'prestações')}</b>, ${planRhythm(p)}. A última é a <b>${dayMonth(sched[n - 1])}</b>.${amount % p.amount > 0.005 && n > 1 ? ` A última é de ${formatKz(r2(amount - p.amount * (n - 1)))}.` : ''} Aparece no Início quando estiver perto.`
        : 'Indica o valor e o valor de cada prestação.';
    }
    onChange();
  }
  form.inst.addEventListener('input', update);
  form.first.addEventListener('input', () => { form.first.dataset.touched = '1'; update(); });
  form.due.addEventListener('input', update);
  update();
  return {
    update,
    read() {
      const mode = getMode();
      if (mode === 'once') {
        const d = dueDate();
        return d ? { due: d, plan: null } : { error: 'Escolhe a data do prazo' };
      }
      if (mode === 'plan') {
        const p = plan();
        if (!(p.amount > 0)) return { error: 'Indica o valor de cada prestação' };
        if (p.amount > getAmount()) return { error: 'A prestação é maior do que o valor' };
        if (!p.first) return { error: 'Escolhe a data da primeira prestação' };
        return { due: null, plan: p };
      }
      return { due: null, plan: null };
    },
    summary() {
      const mode = getMode();
      if (mode === 'once') { const d = dueDate(); return d ? `até ${shortDate(d)}` : ''; }
      if (mode === 'plan') { const p = plan(); return p.amount > 0 ? `prestações de ${formatKz(p.amount)}` : ''; }
      return 'sem prazo';
    }
  };
}

/* ======================= Registar ======================= */


const KIND_COPY = {
  lend: { hint: 'vai voltar para ti', acc: 'Saiu de', terms: 'Como vai devolver?', submit: 'Registar kilape' },
  borrow: { hint: 'vais devolver', acc: 'Entrou em', terms: 'Como vais devolver?', submit: 'Registar kilape' },
  support: { hint: 'não é para devolver', acc: 'Saiu de', terms: '', submit: 'Registar apoio' }
};

/** Registar com uma pessoa que já existe (a pessoa cria-se antes, em "Nova pessoa"). */
export function openRegisterSheet(opts = {}) {
  let kind = opts.kind || 'lend';
  const person = opts.personId ? personById(opts.personId) : null;
  if (!person) return;
  const name = shortName(person.name);

  const body = el(`
    <form class="stack" id="ppReg">
      <div class="segmented pp-kind" id="ppKind">
        <button type="button" data-kind="lend">Emprestei</button>
        <button type="button" data-kind="borrow">Pedi</button>
        <button type="button" data-kind="support">Apoiei</button>
      </div>
      <div>
        <div class="amount-field"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" name="amount" placeholder="0" required aria-label="Valor em kwanzas"></div>
        <p class="t-foot center" id="ppHint"></p>
      </div>
      <div id="ppLoan" class="stack">${termsHtml(null, '')}</div>
      <div id="ppSup" class="stack">
        <p class="pp-note pp-note--sup">${iconHeart}<span id="ppSupNote"></span></p>
      </div>
      <details class="kp-more">
        <summary>Mais detalhes<span class="rec-sum" id="ppSum"></span></summary>
        <div class="stack">
          <div class="field" id="ppAccField">
            <label id="ppAccLabel"></label>
            <div class="hscroll" id="ppAcc">${accountChipsHtml(lastAccountFor(person.id), 'Nenhuma')}</div>
          </div>
          ${dateFieldHtml(todayISO())}
          <div class="field" id="ppNoteField"><label>Nota <span class="opt">(opcional)</span></label><input class="input" type="text" name="note" maxlength="60" placeholder="Ex: para a renda"></div>
          <div id="ppSupOpts">
            <label class="pp-switch"><span><b>Todos os meses</b><small>Para uma ajuda fixa, como a da mãe</small></span><input type="checkbox" name="monthly" role="switch"></label>
            <label class="pp-switch"><span><b>Foi antes de usar o app</b><small>Fica no histórico e nos totais, mas não mexe no saldo de hoje.</small></span><input type="checkbox" name="offBook" role="switch"></label>
          </div>
        </div>
      </details>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block" id="ppSubmit"></button></div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);


  const getAcc = STATE.accounts.length ? singleChoice(form, '#ppAcc .chip', 'acc', () => updateSum()) : () => '';
  const amount = () => parseFloat(form.amount.value) || 0;
  const terms = wireTerms(form, amount, null, () => updateSum());
  qs('.pp-terms-label', form).id = 'ppTermsLabel';

  function updateSum() {
    const off = kind === 'support' && form.offBook.checked;
    const acc = getAcc();
    const where = off ? 'Antes do app' : acc ? `${KIND_COPY[kind].acc} ${accName(acc)}` : 'Fora das contas';
    const parts = [where, dateWord(form.date.value || todayISO())];
    if (kind === 'support' && form.monthly.checked && !off) parts.push('todos os meses');
    parts.push(form.note.value.trim() ? 'com nota' : 'sem nota');
    qs('#ppSum', form).textContent = parts.join(' · ');
  }
  function updateCopy() {
    qs('#ppSupNote', form).innerHTML = `Fica como saída em <b>${SUPPORT_CAT}</b>. Conta no orçamento, nas análises e no que já deste a ${escapeHtml(name)}.`;
  }
  const setKind = (k) => {
    kind = k;
    const sup = k === 'support';
    qsa('#ppKind button', form).forEach((b) => { b.className = b.dataset.kind === k ? `active${k === 'support' ? ' sup' : ''}` : ''; });
    qs('.amount-field', form).classList.remove('income'); // emprestar não é uma entrada: o valor fica neutro
    qs('.amount-field', form).classList.toggle('sup', sup);
    qs('#ppHint', form).textContent = KIND_COPY[k].hint;
    qs('#ppAccLabel', form).textContent = KIND_COPY[k].acc;
    qs('#ppTermsLabel', form).textContent = KIND_COPY[k].terms;
    qs('#ppLoan', form).classList.toggle('hidden', sup);
    qs('#ppSup', form).classList.toggle('hidden', !sup);
    qs('#ppSupOpts', form).classList.toggle('hidden', !sup);

    // O apoio sai sempre de uma conta (ou é de antes da app): sem "Nenhuma".
    const none = qs('#ppAcc [data-acc=""]', form);
    if (none) {
      none.classList.toggle('hidden', sup);
      if (sup && none.classList.contains('active')) { const f = qs('#ppAcc [data-acc]:not([data-acc=""])', form); if (f) f.click(); }
    }
    qs('#ppSubmit', form).textContent = KIND_COPY[k].submit;
    updateCopy();
    updateSum();
  };
  qsa('#ppKind button', form).forEach((b) => b.addEventListener('click', () => setKind(b.dataset.kind)));
  form.amount.addEventListener('input', () => terms.update());
  form.note.addEventListener('input', updateSum);
  form.date.addEventListener('input', updateSum);
  qsa('[data-quickdate]', form).forEach((c) => c.addEventListener('click', updateSum));
  form.offBook.addEventListener('change', () => {
    qs('#ppAccField', form).classList.toggle('hidden', form.offBook.checked);
    form.monthly.disabled = form.offBook.checked;
    if (form.offBook.checked) form.monthly.checked = false;
    updateSum();
  });
  form.monthly.addEventListener('change', updateSum);
  setKind(kind);

  onSubmit(form, async () => {
    const value = amount();
    if (value <= 0) { showToast('Indica o valor', 'warn'); form.amount.focus(); return; }
    let t = null;
    if (kind !== 'support') { t = terms.read(); if (t.error) { showToast(t.error, 'warn'); return; } }
    const date = form.date.value || todayISO();

    if (kind === 'support') {
      // Não se pergunta para quê: o apoio é teu, o uso é de quem o recebe. A nota fica, se quiseres.
      const description = '';
      const note = form.note.value.trim();
      const offBook = form.offBook.checked;
      const accountId = offBook ? null : getAcc() || (STATE.accounts[0] && STATE.accounts[0].id);
      const ops = await confirmReconciled([{ accountId, date, fresh: true }]);
      if (!ops) return;
      ops.push(...supportCatOps());
      const tx = { id: DB.uid(), type: 'expense', category: SUPPORT_CAT, amount: value, description, date, accountId, personId: person.id, ...(note ? { note } : {}) };
      if (form.monthly.checked && !offBook) {
        const rule = {
          id: DB.uid(), type: 'expense', category: SUPPORT_CAT, amount: value, description: description || `Apoio a ${shortName(person.name)}`,
          frequency: 'monthly', accountId, startDate: date, endDate: null, active: true, autoPost: false, variable: false, nextIndex: 0,
          personId: person.id, createdAt: todayISO()
        };
        // Este apoio já é a primeira vez da recorrente.
        ops.push(['put', 'recurring', rule], ['put', 'transactions', { ...tx, description: rule.description, recurringId: rule.id, recurringDate: date }]);
      } else ops.push(['put', 'transactions', offBook ? { ...tx, offBook: true } : tx]);
      await DB.batch(ops);
    } else {
      const accountId = getAcc() || null;
      const ops = await confirmReconciled([{ accountId, date, fresh: true }]);
      if (!ops) return;
      await DB.batch([...ops, ['put', 'kilapes', {
        id: DB.uid(), personId: person.id, kind, amount: value, date, accountId,
        note: form.note.value.trim(), createdAt: new Date().toISOString(),
        ...(t.due ? { due: t.due } : {}), ...(t.plan ? { plan: t.plan } : {})
      }]]);
    }
    await loadState();
    openPerson(person.id);
    showToast(kind === 'support' ? 'Apoio registado' : 'Kilape registado');
  });

  openSheet(`<span class="pp-sheet-title">${personAvatarHtml(person, 'avatar--sm')}<span>Com ${escapeHtml(name)}</span></span>`, body);
  setTimeout(() => form.amount.focus(), 320);
}

/* ======================= Recebi / Paguei ======================= */

/** `side`: 'lend' ou 'borrow' quando se vem de um prazo (o que vence é desse lado, mesmo que o saldo seja do outro). */
export function openSettleSheet(personId, side = '') {
  const p = personById(personId);
  if (!p) return;
  const bal = personBalance(p.id);
  if (bal === 0) return;
  const owes = side ? side === 'lend' : bal > 0;
  const mine = openLoans(p.id).filter((l) => l.entry.kind === (owes ? 'lend' : 'borrow'));
  const total = owes === bal > 0 ? Math.abs(bal) : r2(mine.reduce((s, l) => s + l.remaining, 0));
  const first = escapeHtml(shortName(p.name));
  const kind = owes ? 'receive' : 'pay';
  const planLoan = mine.find((l) => l.plan);
  const inst = planLoan ? Math.min(planLoan.plan.nextAmount, total) : 0;
  // Vindo de um prazo: começa no que vence, se for só uma parte do que há para acertar.
  const due = side && !inst ? personDue(p.id, side) : null;
  const now = due && due.remaining < total ? due.remaining : 0;
  const start = inst || now || total;

  const body = el(`
    <form class="stack" id="ppSettle">
      <div class="pp-owe">${personAvatarHtml(p, 'avatar--sm')}<span>${owes ? 'Deve-te' : 'Deves'}</span><b class="v">${formatNum(total)}</b></div>
      <div class="amount-field${owes ? ' income' : ''}"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" name="amount" value="${start}" required aria-label="Valor em kwanzas"></div>
      <div class="chip-group" id="ppQuick">
        ${inst ? `<button type="button" class="chip" data-v="${inst}">Prestação <small class="v">${formatKz(inst).replace('Kz ', '')}</small></button>` : ''}
        ${now ? `<button type="button" class="chip" data-v="${now}">O que vence <small class="v">${formatNum(now)}</small></button>` : ''}
        <button type="button" class="chip" data-v="${total}">Tudo <small class="v">${formatKz(total).replace('Kz ', '')}</small></button>
        <button type="button" class="chip" data-v="">Outro</button>
      </div>
      ${STATE.accounts.length ? `
      <div class="field">
        <label>${owes ? 'Recebido em' : 'Pago de'}</label>
        <div class="hscroll" id="ppAcc">${accountChipsHtml(lastAccountFor(p.id), 'Nenhuma')}</div>
      </div>` : ''}
      ${dateFieldHtml(todayISO())}
      <p class="pp-note pp-note--pos" id="ppResult"></p>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">${owes ? 'Registar recebimento' : 'Registar pagamento'}</button>
      ${owes ? `<p class="pp-forgive">Não vai conseguir pagar o resto? <button type="button" class="pp-forgive__btn" data-action="pp-forgive" data-id="${p.id}">Perdoar</button></p>` : ''}</div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const getAcc = STATE.accounts.length ? singleChoice(form, '#ppAcc .chip', 'acc') : () => '';
  const quick = qsa('#ppQuick .chip', form);
  const syncQuick = () => {
    const v = Number(form.amount.value);
    let hit = false;
    quick.forEach((c) => { const on = !hit && c.dataset.v !== '' && Number(c.dataset.v) === v; if (on) hit = true; c.classList.toggle('active', on); });
    if (!hit) quick[quick.length - 1].classList.add('active');
  };
  quick.forEach((c) => c.addEventListener('click', () => {
    if (c.dataset.v === '') { form.amount.value = ''; form.amount.focus(); } else form.amount.value = c.dataset.v;
    form.amount.dispatchEvent(new Event('input'));
  }));

  const result = () => {
    const a = Math.min(parseFloat(form.amount.value) || 0, total);
    const out = qs('#ppResult', form);
    if (a <= 0) { out.innerHTML = ''; out.classList.add('hidden'); return; }
    out.classList.remove('hidden');
    const preview = { id: '__preview', personId: p.id, kind, amount: a, date: form.date.value || todayISO(), createdAt: '~' };
    const loans = loansFor(p.id, todayISO(), [preview]);
    let inst = '';
    loans.forEach((l) => l.payments.forEach((pay) => {
      if (inst || pay.entry.id !== '__preview' || !l.plan) return;
      const txt = paymentInstallmentText(l, pay);
      const [which, when] = txt.split(' · ');
      inst = which.startsWith('Parte') ? `Paga ${which.charAt(0).toLowerCase() + which.slice(1)}.`
        : which.startsWith('Prestações') ? `Ficam pagas as <b>${which.toLowerCase()}</b>${when ? `, ${when}` : ''}.`
          : `Fica paga a <b>${which.toLowerCase()}</b>${when ? `, ${when}` : ''}.`;
    }));
    const rest = r2(total - a);
    const after = r2(bal + (owes ? -a : a));
    const end = rest > 0 ? `Depois disto, ${owes ? 'falta' : 'ainda deves'} <b>${formatKz(rest)}</b>.`
      : after === 0 ? 'Ficam quites.' : `Depois disto, ${after > 0 ? `${first} deve-te` : `deves a ${first}`} <b>${formatKz(Math.abs(after))}</b>.`;
    out.innerHTML = `${iconCheck}<span>${inst ? inst + ' ' : ''}${end}</span>`;
  };
  form.amount.addEventListener('input', () => { syncQuick(); result(); });
  form.date.addEventListener('input', result);
  qsa('[data-quickdate]', form).forEach((c) => c.addEventListener('click', result));
  syncQuick();
  result();

  onSubmit(form, async () => {
    let a = parseFloat(form.amount.value) || 0;
    if (a <= 0) { showToast('Indica o valor', 'warn'); return; }
    a = Math.min(a, total);
    const date = form.date.value || todayISO(), accountId = getAcc() || null;
    const ops = await confirmReconciled([{ accountId, date, fresh: true }]);
    if (!ops) return;
    await DB.batch([...ops, ['put', 'kilapes', { id: DB.uid(), personId: p.id, kind, amount: a, date, accountId, note: '', createdAt: new Date().toISOString() }]]);
    await loadState();
    closeSheet();
    render();
    showToast(personBalance(p.id) === 0 ? `Quites com ${shortName(p.name)}!` : owes ? 'Recebimento registado' : 'Pagamento registado');
  });
  openSheet(owes ? `Recebi de ${first}` : `Paguei a ${first}`, body);
}

/* ======================= Perdoar ======================= */

export function openForgiveSheet(personId) {
  const p = personById(personId);
  if (!p) return;
  const bal = personBalance(p.id);
  if (bal <= 0) return;
  const lend = openLoans(p.id).filter((l) => l.entry.kind === 'lend');
  const since = lend.length ? lend[0].entry.date : null;
  const first = escapeHtml(shortName(p.name));
  const body = el(`
    <form class="stack" id="ppForgive">
      <div class="pp-forgive__who">${personAvatarHtml(p, 'avatar--md')}<p>${first} deve-te <b>${formatKz(bal)}</b>${since ? ` desde ${dayMonth(since)}` : ''}.</p></div>
      <div class="chip-group center-row" id="ppPart">
        <button type="button" class="chip active" data-part="all">Tudo · ${formatKz(bal).replace('Kz ', '')}</button>
        <button type="button" class="chip" data-part="some">Só uma parte</button>
      </div>
      <div class="amount-field hidden" id="ppPartField"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" name="amount" value="${bal}" aria-label="Valor a perdoar"></div>
      <section class="pp-steps" aria-label="O que acontece">
        <div class="pp-step"><span class="pp-step__ic">${iconCheck}</span><span>${first} <b>deixa de te dever</b><span id="ppStepAll"> e o prazo acaba</span>.</span></div>
        <div class="pp-step"><span class="pp-step__ic pp-step__ic--sup">${iconHeart}</span><span>Os <b id="ppStepV">${formatKz(bal)}</b> passam a <b>apoio</b>: saída de hoje em ${SUPPORT_CAT}, no orçamento e nas análises.</span></div>
        <div class="pp-step"><span class="pp-step__ic">${iconDoc}</span><span><b>O histórico fica</b>${since ? `: emprestaste a ${shortDate(since)} e perdoaste a ${shortDate(todayISO())}` : ''}.</span></div>
      </section>
      <p class="t-foot">O saldo das tuas contas não muda: o dinheiro já tinha saído quando emprestaste.</p>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-sup btn-block" id="ppForgiveBtn">Perdoar ${formatKz(bal)}</button>
        <button type="button" class="btn btn-block" data-action="pp-settle" data-id="${p.id}">Agora não</button>
      </div>
    </form>`);
  const form = body;
  const value = () => Math.min(bal, parseFloat(form.amount.value) || 0);
  const sync = () => {
    const v = value();
    qs('#ppForgiveBtn', form).textContent = `Perdoar ${formatKz(v)}`;
    qs('#ppStepV', form).textContent = formatKz(v);
    qs('#ppStepAll', form).classList.toggle('hidden', v < bal);
  };
  singleChoice(form, '#ppPart .chip', 'part', (v) => {
    qs('#ppPartField', form).classList.toggle('hidden', v !== 'some');
    form.amount.value = v === 'some' ? '' : bal;
    if (v === 'some') form.amount.focus();
    sync();
  });
  form.amount.addEventListener('input', sync);
  onSubmit(form, async () => {
    const v = value();
    if (v <= 0) { showToast('Indica quanto perdoas', 'warn'); return; }
    // O perdão e a despesa de apoio passam pela mesma conta: o saldo fica igual. Gravam-se juntos: um nunca existe sem o outro.
    const accountId = (lend[0] && lend[0].entry.accountId) || (STATE.accounts[0] && STATE.accounts[0].id) || null;
    const entryId = DB.uid(), txId = DB.uid(), date = todayISO();
    await DB.batch([
      ...supportCatOps(),
      ['put', 'kilapes', { id: entryId, personId: p.id, kind: 'forgive', amount: v, date, accountId, note: '', txId, createdAt: new Date().toISOString() }],
      ['put', 'transactions', { id: txId, type: 'expense', category: SUPPORT_CAT, amount: v, description: 'Kilape perdoado', date, accountId, personId: p.id, forgiveId: entryId }]
    ]);
    await loadState();
    closeSheet();
    render();
    showToast(`Perdoaste ${formatKz(v)} a ${shortName(p.name)}`);
  });
  openSheet('Perdoar o kilape?', body);
}

/* ======================= Lembrar / Extrato ======================= */

export function openRemindSheet(personId, mode = 'remind') {
  const p = personById(personId);
  if (!p) return;
  const first = escapeHtml(shortName(p.name));
  const remind = mode === 'remind';
  const last = remind ? lastReminder(p) : null;
  const { lines, balance } = statementLines(p.id);
  const ago = last ? (last.days === 0 ? 'hoje' : last.days === 1 ? 'ontem' : `há ${last.days} dias`) : '';
  const body = el(`
    <div class="stack" id="ppRemind">
      ${last ? `<p class="pp-note">${iconMessage}<span>Já lembraste <b>${ago}</b>, a ${shortDate(last.date)}. ${last.paidSince ? 'Depois disso houve pagamento.' : 'Desde então não houve pagamento.'}</span></p>` : ''}
      ${remind ? `
      <div class="field"><label>Tom</label>
        <div class="segmented" id="ppTone"><button type="button" class="active" data-tone="gentle">Gentil</button><button type="button" data-tone="direct">Direto</button></div>
      </div>
      <label class="pp-switch"><span><b>Juntar o extrato</b><small>O que aconteceu e quanto falta, para não haver dúvidas</small></span><input type="checkbox" name="withStatement" role="switch" checked></label>` : ''}
      <div class="field"><label>Vai assim</label>
        <div class="pp-msg">
          ${remind ? '<p class="pp-msg__txt" id="ppMsg"></p>' : ''}
          <div class="pp-stmt" id="ppStmt">
            <p class="pp-stmt__h">Extrato</p>
            ${lines.map((l) => `<p class="pp-stmt__l"><span>${shortDate(l.date)} · ${escapeHtml(l.label)}</span><span>${formatKz(l.amount)}</span></p>`).join('')}
            <p class="pp-stmt__l pp-stmt__end"><b>${balance > 0 ? 'Falta' : balance < 0 ? 'Devo-te' : 'Quites'}</b><b>${balance ? formatKz(Math.abs(balance)) : ''}</b></p>
          </div>
        </div>
      </div>
      <div class="sheet-actions">
        <a class="btn btn-accent btn-block" id="ppWa" target="_blank" rel="noopener">${iconMessage}Enviar no WhatsApp</a>
        <button type="button" class="btn btn-block" id="ppCopy">Copiar texto</button>
      </div>
      ${remind ? '<p class="t-foot center">O app regista que lembraste hoje.</p>' : ''}
    </div>`);
  let tone = 'gentle';
  const text = () => {
    if (!remind) return statementText(p);
    const withSt = qs('[name="withStatement"]', body).checked;
    return reminderText(p, tone) + (withSt ? '\n\n' + statementText(p) : '');
  };
  const sync = () => {
    if (remind) {
      qs('#ppMsg', body).textContent = reminderText(p, tone);
      qs('#ppStmt', body).classList.toggle('hidden', !qs('[name="withStatement"]', body).checked);
    }
    qs('#ppWa', body).href = whatsappUrl(p, text());
  };
  if (remind) {
    qsa('#ppTone button', body).forEach((b) => b.addEventListener('click', () => {
      tone = b.dataset.tone;
      qsa('#ppTone button', body).forEach((x) => x.classList.toggle('active', x === b));
      sync();
    }));
    qs('[name="withStatement"]', body).addEventListener('change', sync);
  }
  const record = () => saving(async () => {
    if (!remind) return;
    const today = todayISO();
    const now = personById(p.id) || p;
    await DB.put('people', { ...now, reminders: [...(now.reminders || []).filter((d) => d !== today), today] });
    await loadState();
    closeSheet();
    render();
  });
  qs('#ppWa', body).addEventListener('click', () => { setTimeout(record, 300); });
  onTap(qs('#ppCopy', body), async () => {
    try { await navigator.clipboard.writeText(text()); showToast('Texto copiado'); } catch (err) { showToast('Não foi possível copiar', 'warn'); return; }
    await record();
  });
  sync();
  openSheet(remind ? `Lembrar ${first}` : `Extrato com ${first}`, body);
}

/* ======================= Lançamento ======================= */

const ENTRY_LABEL = { lend: 'Emprestaste', borrow: 'Pediste emprestado', receive: 'Recebeste', pay: 'Pagaste', forgive: 'Perdoaste' };

export function openEntrySheet(entryId) {
  const k = STATE.kilapes.find((x) => x.id === entryId);
  if (!k) return;
  const p = personById(k.personId);
  const loan = k.kind === 'lend' || k.kind === 'borrow';
  const terms = loan ? termsText(k) : '';
  const body = el(`
    <form class="stack" id="ppEntry">
      <p class="t-sub center">${ENTRY_LABEL[k.kind]}${p ? ` · ${escapeHtml(p.name)}` : ''}</p>
      <div class="amount-field"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" name="amount" value="${k.amount}" required aria-label="Valor em kwanzas"></div>
      ${k.kind === 'forgive' ? `<p class="pp-note pp-note--sup">${iconHeart}<span>Está também em Movimentos, como saída em ${SUPPORT_CAT}. Mudar ou apagar aqui muda os dois.</span></p>` : ''}
      ${loan ? `<button type="button" class="menu-row pp-terms-row" data-action="loan-terms" data-id="${k.id}"><span class="menu-row__label">Prazo<span>${terms || 'Sem prazo combinado'}</span></span>${iconChevronRight}</button>` : ''}
      ${STATE.accounts.length && k.kind !== 'forgive' ? `<div class="field"><label>Conta</label><div class="hscroll" id="ppAcc">${accountChipsHtml(k.accountId || '', 'Nenhuma')}</div></div>` : ''}
      ${dateFieldHtml(k.date)}
      <div class="field"><label>Nota <span class="opt">(opcional)</span></label><input class="input" type="text" name="note" maxlength="60" value="${escapeHtml(k.note || '')}"></div>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">Guardar</button>
      </div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const getAcc = qs('#ppAcc', form) ? singleChoice(form, '#ppAcc .chip', 'acc') : () => k.accountId || '';
  const linkedTx = k.txId ? STATE.transactions.find((t) => t.id === k.txId) : null;
  const done = async (msg) => { await loadState(); closeSheet(); render(); showToast(msg); };
  onSubmit(form, async () => {
    const amount = parseFloat(form.amount.value) || 0;
    if (amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    const date = form.date.value || k.date, accountId = getAcc() || null;
    // Um perdão não mexe no saldo: o que "volta" sai logo como apoio.
    const moved = !linkedTx && (amount !== k.amount || date !== k.date || accountId !== (k.accountId || null));
    const ops = moved ? await confirmReconciled([{ accountId: k.accountId, date: k.date }, { accountId, date }]) : [];
    if (!ops) return;
    ops.push(['put', 'kilapes', { ...k, amount, date, accountId, note: form.note.value.trim() }]);
    if (linkedTx) ops.push(['put', 'transactions', { ...linkedTx, amount, date }]);
    await DB.batch(ops);
    await done('Movimento atualizado');
  });
  // Apagar fica escondido no ⋮ (e ainda pede para manter o dedo no botão).
  openSheet('Um movimento', body, { head: moreHeadHtml() });
  wireMoreMenu(moreItemHtml(iconTrash, 'Apagar este movimento', `data-action="delete-kilape-entry" data-id="${k.id}"`));
}

/** Apagar um lançamento de kilape (vem do ⋮ da folha "Um movimento"): pede confirmação a manter premido. */
export async function deleteKilapeEntry(entryId) {
  const k = STATE.kilapes.find((x) => x.id === entryId);
  if (!k) return;
  const linkedTx = k.txId ? STATE.transactions.find((t) => t.id === k.txId) : null;
  const hit = linkedTx ? [] : reconciledHits([{ accountId: k.accountId, date: k.date }]);
  const detail = (k.kind === 'forgive' ? 'O apoio ligado também sai, e a pessoa volta a dever este valor.' : 'Não dá para desfazer.') + reconciledNote(hit);
  if (!(await askConfirm(`Apagar “${ENTRY_LABEL[k.kind]} ${formatKz(k.amount)}”?`, 'Apagar', true, detail))) return;
  await DB.batch([...uncheckOps(hit), ['delete', 'kilapes', k.id], ...(linkedTx ? [['delete', 'transactions', linkedTx.id]] : [])]);
  await loadState();
  closeSheet();
  render();
  showToast('Movimento apagado');
}

/** Prazo de um empréstimo (de uma vez, em prestações ou sem prazo). */
export function openLoanTermsSheet(entryId) {
  const k = STATE.kilapes.find((x) => x.id === entryId);
  if (!k) return;
  const body = el(`
    <form class="stack" id="ppTermsForm">
      <p class="t-sub">${k.kind === 'lend' ? 'Emprestaste' : 'Pediste'} <b>${formatKz(k.amount)}</b> a ${shortDate(k.date)}${k.note ? ` · ${escapeHtml(k.note)}` : ''}.</p>
      ${termsHtml(k, k.kind === 'lend' ? 'Como vai devolver?' : 'Como vais devolver?')}
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Guardar prazo</button></div>
    </form>`);
  const form = body;
  const terms = wireTerms(form, () => k.amount, k);
  onSubmit(form, async () => {
    const t = terms.read();
    if (t.error) { showToast(t.error, 'warn'); return; }
    const rec = { ...k };
    delete rec.due; delete rec.plan;
    if (t.due) rec.due = t.due;
    if (t.plan) rec.plan = t.plan;
    await DB.put('kilapes', rec);
    await loadState();
    closeSheet();
    render();
    showToast(t.due ? `Prazo: ${shortDate(t.due)}` : t.plan ? 'Prestações combinadas' : 'Sem prazo');
  });
  openSheet('Prazo', body);
}

/* ======================= Contacto ======================= */

const RELATIONS = ['Família', 'Amizade', 'Trabalho', 'Vizinhança', 'Cliente'];

/** Folha da pessoa: sem `personId` cria uma nova (e abre a página dela); com `personId` edita. */
export function openPersonEditSheet(personId) {
  const creating = !personId;
  const p = creating ? newPersonRecord('') : personById(personId);
  if (!p) return;
  const body = el(`
    <form class="stack" id="ppPerson">
      ${photoPickerHtml(p.photo, p.name)}
      <div class="field"><label>Nome</label><input class="input" type="text" name="name" value="${escapeHtml(p.name)}" maxlength="30" placeholder="Ex: Ana Kiala" autocomplete="off" required></div>
      <details class="kp-more"${creating ? '' : ' open'}><summary>Mais detalhes<span class="rec-sum">relação · telefone · nota</span></summary><div class="stack">
      <div class="field"><label>Relação</label>
        <div class="chip-group" id="ppRel">${RELATIONS.map((r) => `<button type="button" class="chip${(p.relation || '') === r ? ' active' : ''}" data-rel="${r}">${r}</button>`).join('')}</div>
        <input class="input" type="text" name="relation" value="${escapeHtml(p.relation || '')}" maxlength="30" placeholder="Ex: prima, padrinho, vizinha do 3.º">
      </div>
      <div class="field"><label>Telefone <span class="opt">· para lembrar no WhatsApp</span></label><input class="input" type="tel" name="phone" value="${escapeHtml(p.phone || '')}" placeholder="Ex: 923 456 789"></div>
      <div class="field"><label>Nota</label><input class="input" type="text" name="note" value="${escapeHtml(p.note || '')}" maxlength="80"></div>
      </div></details>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">${creating ? 'Adicionar' : 'Guardar'}</button></div>
    </form>`);
  const form = body;
  const photoCtl = wirePhoto(form, p.photo, () => form.name.value);
  form.name.addEventListener('input', () => { if (!photoCtl.get()) photoCtl.refresh(); });
  qsa('#ppRel .chip', form).forEach((c) => c.addEventListener('click', () => {
    const on = !c.classList.contains('active');
    qsa('#ppRel .chip', form).forEach((x) => x.classList.toggle('active', on && x === c));
    form.relation.value = on ? c.dataset.rel : '';
  }));
  form.relation.addEventListener('input', () => qsa('#ppRel .chip', form).forEach((x) => x.classList.toggle('active', x.dataset.rel === form.relation.value.trim())));
  onSubmit(form, async () => {
    const name = form.name.value.trim();
    if (!name) { showToast('Indica o nome', 'warn'); return; }
    if (STATE.people.some((x) => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) { showToast('Já existe alguém com este nome', 'warn'); return; }
    await DB.put('people', { ...p, name, relation: form.relation.value.trim(), phone: form.phone.value.trim(), note: form.note.value.trim(), photo: photoCtl.get() });
    await loadState();
    if (creating) {
      openPerson(p.id);
      showToast(`${shortName(name)} já está nas tuas pessoas`);
      return;
    }
    closeSheet();
    render();
    showToast('Contacto atualizado');
  });
  openSheet(creating ? 'Nova pessoa' : 'Editar contacto', body);
  if (creating) setTimeout(() => form.name.focus(), 320);
}

export async function deletePerson(personId) {
  const p = personById(personId);
  if (!p) return;
  const entries = STATE.kilapes.filter((k) => k.personId === p.id);
  const support = supportTx(p.id).filter((t) => !t.forgiveId);
  const parts = [
    entries.length ? `Os ${plural(entries.length, 'movimento', 'movimentos')} de kilapes saem, e os saldos das contas voltam ao que eram.` : '',
    support.length ? `O apoio (${formatKz(support.reduce((s, t) => s + t.amount, 0))}) fica nos movimentos, sem o nome.` : ''
  ].filter(Boolean).join(' ');
  const hit = reconciledHits(entries.filter((k) => !k.txId).map((k) => ({ accountId: k.accountId, date: k.date })));
  if (!(await askConfirm(`Apagar ${escapeHtml(p.name)}?`, 'Apagar', true, parts + reconciledNote(hit)))) return;
  const nameless = (store, list) => list.map((x) => { const rest = { ...x }; delete rest.personId; return ['put', store, rest]; });
  const linkedIds = new Set(entries.filter((k) => k.txId).map((k) => k.txId));
  await DB.batch([
    ...uncheckOps(hit),
    ...entries.map((k) => ['delete', 'kilapes', k.id]),
    ...[...linkedIds].map((id) => ['delete', 'transactions', id]),
    ...nameless('transactions', STATE.transactions.filter((t) => t.personId === p.id && !linkedIds.has(t.id))),
    ...nameless('recurring', STATE.recurring.filter((r) => r.personId === p.id)),
    ['delete', 'people', p.id]
  ]);
  await loadState();
  UI.personId = null;
  history.replaceState(null, '', '#/pessoas');
  render();
  showToast(`Pessoa apagada: ${shortName(p.name)}`);
}

