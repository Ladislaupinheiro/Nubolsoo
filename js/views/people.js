/* =========================================================
   views/people.js — Pessoas: quem te deve, a quem deves e quem apoias.
   Lista (#/pessoas): "Como está o teu dinheiro com as pessoas?" → filtro Todos/Kilapes/Apoio → pessoas
   (atrasos primeiro) → "Quanto já apoiaste?" (apoio por mês e quem mais apoiaste).
   Pessoa (#/pessoas/<id>): saldo e apoio → "Vai a tempo?" (prazos e prestações) → atalhos →
   "O que aconteceu entre vocês?" (conversa) → "Como costuma correr?" (factos do histórico).
   Folhas: Registar (Emprestei/Pedi/Apoiei), Recebi/Paguei, Perdoar, Dividir uma conta, Lembrar/Extrato,
   lançamento, prazo de um empréstimo, contacto.
   Cores: lima = a teu favor; violeta (c7) = apoio; vermelho só para atrasos, sempre com ícone e palavra.
   ========================================================= */

import { SUPPORT_CAT } from '../core/constants.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { suggestCategory, catList } from '../core/finance-selectors.js';
import { netWorthToday } from '../core/analysis.js';
import { formatKz, formatKzCompact, localISO, monthShortLabel, shortDate, todayISO } from '../core/format.js';
import {
  iconAlert, iconArrowOut, iconCheck, iconChevronRight, iconDoc, iconHeart, iconMessage, iconOver, iconPhone, iconPlus
} from '../core/icons.js';
import {
  addDays, addMonths, dueText, entriesFor, loansFor, openLoans, paymentInstallmentText,
  personBalance, planSchedule
} from '../core/kilapes.js';
import {
  agoText, currentYear, dayMonth, firstRecord, initials, lastReminder, longDate, monthYear, peopleCounts,
  peopleRows, peopleSummary, personById, personColor, personStats, personSupport, personTimeline, planRhythm,
  reminderText, settledSince, shortName, statementLines, statementText, supportByMonth, supportPurposes,
  supportTx, supportYear, termsText, topSupported, whatsappUrl, whenText
} from '../core/people.js';
import { settleOccurrence } from '../core/recurring.js';
import { STATE, UI, loadState } from '../core/state.js';
import { render } from '../router.js';
import { askConfirm, closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { divergingColumnsHtml, pctLabel, wireTips } from '../ui/viz.js';
import { catDotHtml, emptyArtHtml, fitAmountInput } from '../ui/widgets.js';
import { accountChipsHtml, dateFieldHtml, photoPickerHtml, singleChoice, wireDate, wirePhoto } from './form-parts.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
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
      <div class="empty card">${emptyArtHtml('handshake')}
        <p class="display">Ainda ninguém</p>
        <p>Regista o que emprestas, o que pedes e quem ajudas. Sabes sempre quem te deve e quanto já deste.</p>
      </div>`));
    return;
  }

  wrap.appendChild(el(summaryHtml()));

  const counts = peopleCounts();
  let filter = UI.peopleFilter || 'todos';
  if (filter !== 'todos' && !counts[filter]) filter = UI.peopleFilter = 'todos';
  if (counts.kilapes && counts.apoio) {
    const tab = (f, label) => `<button type="button" role="tab" aria-selected="${filter === f}" class="${filter === f ? 'active' : ''}" data-action="people-filter" data-f="${f}">${label} <span class="pp-count">${counts[f]}</span></button>`;
    wrap.appendChild(el(`<div class="segmented pp-filter" role="tablist">${tab('todos', 'Todos')}${tab('kilapes', 'Kilapes')}${tab('apoio', 'Apoio')}</div>`));
  }
  const list = el('<section class="card pp-list" aria-label="Pessoas"></section>');
  peopleRows(filter).forEach((r) => list.appendChild(el(rowHtml(r))));
  wrap.appendChild(list);

  const sup = supportCard();
  if (sup) wrap.appendChild(sup);
}

/* ----------------------- Resumo ----------------------- */
function summaryHtml() {
  const s = peopleSummary();
  const year = supportYear();
  const any = s.toMe || s.byMe;
  const max = Math.max(s.toMe, s.byMe) || 1;
  const row = (label, n, v, mine) => `
    <div class="flow__row">
      <div class="flow__top"><span>${label}${n ? ` <small>· ${plural(n, 'pessoa', 'pessoas')}</small>` : ''}</span><b class="${mine && v ? 'pos' : ''}">${formatKz(v)}</b></div>
      <div class="flow__bar"><i class="flow__fill ${mine ? 'flow__fill--in' : 'flow__fill--out'}" style="width:${v ? Math.max(1.5, (v / max) * 100) : 0}%"></i></div>
    </div>`;
  const have = netWorthToday() + s.toMe;
  const share = s.toMe > 0 && have > 0 ? (s.toMe / have) * 100 : 0;
  const shareTxt = share < 1 ? 'menos de 1%' : `${Math.round(share)}%`;
  const answer = s.toMe > 0
    ? `<b>${formatKz(s.toMe)}</b> do teu dinheiro ${s.nToMe === 1 && s.toMe ? 'está' : 'estão'} com outras pessoas, ${shareTxt} do que tens.`
    : s.byMe > 0 ? `Deves <b>${formatKz(s.byMe)}</b> e ninguém te deve.` : '';
  const late = s.late;
  const lateTxt = !late.length ? '' : late.length === 1
    ? (late[0].balance > 0
      ? `${escapeHtml(shortName(late[0].person.name))} devia ter pago há ${plural(-late[0].due.days, 'dia', 'dias')}.`
      : `Devias ter pago a ${escapeHtml(shortName(late[0].person.name))} há ${plural(-late[0].due.days, 'dia', 'dias')}.`)
    : `${late.slice(0, 2).map((x) => escapeHtml(shortName(x.person.name))).join(' e ')}${late.length > 2 ? ' e outros' : ''} já passaram do prazo.`;
  const supportRow = year.total > 0 ? `
      <div class="pp-divider"></div>
      <button type="button" class="pp-sup" data-action="pp-scroll-support">
        <span class="pp-sup__ic">${iconHeart}</span>
        <span class="pp-sup__body"><span class="pp-sup__l">Apoiaste em ${currentYear()}</span><span class="pp-sup__v">${formatKz(year.total)}</span></span>
        <span class="pp-sup__meta">${plural(year.people, 'pessoa', 'pessoas')}<br>${pctLabel(year.pct)} dos gastos</span>
      </button>` : '';
  return `
    <section class="card pp-sum" aria-label="Resumo">
      <div class="card-head"><h2>Como está o teu dinheiro com as pessoas?</h2></div>
      ${any ? `<div class="flow">${row('Devem-te', s.nToMe, s.toMe, true)}${row('Deves', s.nByMe, s.byMe, false)}</div>
      ${answer ? `<p class="pp-sum__txt">${answer}</p>` : ''}
      ${lateTxt ? `<p class="pp-sum__late">${iconOver}<span><b>${plural(late.length, 'atrasado', 'atrasados')}.</b> ${lateTxt}</span></p>` : ''}`
        : `<p class="pp-sum__txt"><span class="pp-ok">${iconCheck}</span>Ninguém te deve e não deves a ninguém.</p>`}
      ${supportRow}
    </section>`;
}

/* ----------------------- Linha da pessoa ----------------------- */
function rowHtml(r) {
  const { person: p, balance, due, support, rule } = r;
  let sub = '', value = '', small = '', cls = '';
  if (r.kilape) {
    const owes = balance > 0;
    const who = owes ? 'deve-te' : 'deves-lhe';
    if (due && due.status === 'late') {
      sub = `<span class="pp-late">${iconOver}atrasado ${plural(-due.days, 'dia', 'dias')}</span> · ${who}`;
    } else if (due && due.plan) {
      sub = `${owes ? 'Prestação' : 'A tua prestação'} ${whenText(due.nextDate)} · ${due.plan.covered} de ${due.plan.n} pagas`;
    } else if (due) {
      sub = `${cap(who)} · ${dueText(due.days, due.nextDate)}`;
    } else {
      sub = `${cap(who)} · sem prazo`;
    }
    value = formatKz(Math.abs(balance));
    cls = owes ? ' t-pos' : '';
  } else if (r.apoio) {
    sub = rule
      ? `Apoio ${rule.frequency === 'weekly' ? 'todas as semanas' : `todos os meses · dia ${Number(rule.startDate.slice(8, 10))}`}`
      : support.last ? `${escapeHtml(support.last.description || 'Apoio')} · ${agoText(support.last.date)}` : 'Apoio';
    value = formatKz(support.year || support.total);
    small = support.year ? `apoiaste em ${currentYear()}` : 'apoiaste ao todo';
  } else {
    const since = settledSince(p.id);
    sub = since ? `Quites desde ${agoText(since).replace(/^(em|a|há) /, '')}` : 'Sem registos';
    if (since) { value = 'Quites'; cls = ' pp-row__v--muted'; }
  }
  return `
    <button type="button" class="pp-row" data-action="open-person" data-id="${p.id}">
      ${personAvatarHtml(p)}
      <span class="pp-row__body"><span class="pp-row__name">${escapeHtml(p.name)}</span><span class="pp-row__sub">${sub}</span></span>
      ${value ? `<span class="pp-row__v${cls}">${value}${small ? `<small>${small}</small>` : ''}</span>` : ''}
    </button>`;
}

/* ----------------------- Quanto já apoiaste? ----------------------- */
function supportCard() {
  if (!supportTx().length) return null;
  const year = currentYear();
  const total = supportYear(year).total;
  const card = el(`<section class="card pp-apoio" id="ppApoio" aria-label="Apoio"><div class="card-head"><h2>Quanto já apoiaste?</h2><span class="t-foot">${year}</span></div></section>`);
  if (!total) {
    card.appendChild(el(`<p class="pp-sum__txt">Em ${year} ainda não registaste apoio. Ao todo, já deste <b>${formatKz(supportTx().reduce((s, t) => s + t.amount, 0))}</b>.</p>`));
    return card;
  }
  const nowM = Number(todayISO().slice(5, 7));
  const byMonth = supportByMonth(year).slice(0, nowM);
  const rows = byMonth.map((v, i) => ({
    label: MONTHS_1[i], value: v, current: i === nowM - 1,
    tip: `${monthShortLabel(`${year}-${String(i + 1).padStart(2, '0')}`)}: ${formatKz(v)}`
  }));
  card.appendChild(el(`<div class="pp-viz">${divergingColumnsHtml(rows, (v) => formatKzCompact(v).replace('Kz ', ''))}</div>`));
  const peak = byMonth.reduce((b, v, i) => (v > byMonth[b] ? i : b), 0);
  const purposes = supportPurposes(`${year}-${String(peak + 1).padStart(2, '0')}`);
  const peakTxt = byMonth.filter((v) => v > 0).length > 1
    ? ` ${cap(monthYear(`${year}-${String(peak + 1).padStart(2, '0')}-01`).split(' de ')[0])} foi o mês com mais apoio${purposes.length ? `: ${escapeHtml(purposes.join(' e '))}` : ''}.`
    : '';
  card.appendChild(el(`<p class="pp-sum__txt">Em média <b>${formatKz(Math.round(total / nowM))} por mês</b>.${peakTxt}</p>`));
  const top = topSupported(year);
  if (top.length) {
    const max = Math.max(...top.map((t) => t.value)) || 1;
    card.appendChild(el(`
      <div class="pp-top">
        <div class="pp-divider"></div>
        <h3>Quem mais apoiaste</h3>
        ${top.map((t) => `
          <div class="flow__row">
            <div class="flow__top"><span>${escapeHtml(t.name)}</span><b>${formatKz(t.value)} <small>${pctLabel((t.value / total) * 100)}</small></b></div>
            <div class="flow__bar"><i class="flow__fill ${t.other ? 'flow__fill--out' : 'pp-fill--sup'}" style="width:${Math.max(1.5, (t.value / max) * 100)}%"></i></div>
          </div>`).join('')}
      </div>`));
  }
  wireTips(qs('[data-viz]', card));
  return card;
}

/* ======================= Página da pessoa ======================= */

function renderPerson(main, p) {
  const bal = personBalance(p.id);
  const owes = bal > 0;
  const first = escapeHtml(shortName(p.name));
  const sup = personSupport(p.id);
  const since = firstRecord(p.id);
  const loans = openLoans(p.id);
  const wrap = el('<div class="stack"></div>');
  main.appendChild(wrap);

  const relation = [p.relation ? escapeHtml(cap(p.relation)) : '', since ? `contas juntas desde ${monthYear(since)}` : ''].filter(Boolean).join(' · ');
  wrap.appendChild(el(`
    <section class="pp-hero">
      ${personAvatarHtml(p, 'avatar--lg')}
      ${relation ? `<p class="pp-hero__rel">${cap(relation)}</p>` : ''}
    </section>`));

  // Os dois números: o kilape e o apoio.
  const lentOpen = loans.reduce((s, l) => s + l.amount, 0);
  const settled = settledSince(p.id);
  const hasKilapes = entriesFor(p.id).length > 0;
  const left = bal !== 0
    ? `<span class="pp-tile__l">${owes ? 'Deve-te' : 'Deves-lhe'}</span><b class="pp-tile__v${owes ? ' t-pos' : ''}">${formatKz(Math.abs(bal))}</b>
       <span class="pp-tile__s">${lentOpen > Math.abs(bal) ? `de ${formatKz(lentOpen)} ${owes ? 'emprestados' : 'que pediste'}` : owes ? 'emprestados' : 'que pediste'}</span>`
    : hasKilapes
      ? `<span class="pp-tile__l">Kilapes</span><b class="pp-tile__v">Quites</b><span class="pp-tile__s">${settled ? `desde ${shortDate(settled)}` : 'Nada em aberto'}</span>`
      : `<span class="pp-tile__l">Kilapes</span><b class="pp-tile__v pp-tile__v--muted">Nenhum</b><span class="pp-tile__s">nada emprestado</span>`;
  const right = sup.total
    ? `<span class="pp-tile__l"><span class="pp-heart">${iconHeart}</span>Apoiaste</span><b class="pp-tile__v">${formatKz(sup.year || sup.total)}</b>
       <span class="pp-tile__s">${sup.year ? `em ${currentYear()} · ${plural(sup.yearCount, 'vez', 'vezes')}` : 'ao todo'}</span>`
    : `<span class="pp-tile__l"><span class="pp-heart">${iconHeart}</span>Apoiaste</span><b class="pp-tile__v pp-tile__v--muted">Nada</b><span class="pp-tile__s">ainda</span>`;
  wrap.appendChild(el(`<div class="grid-2 pp-tiles"><div class="card pp-tile">${left}</div><div class="card pp-tile">${right}</div></div>`));

  if (loans.length) wrap.appendChild(el(onTimeHtml(loans)));

  const acts = [
    ['data-action="pp-register" data-kind="lend" data-person-id="' + p.id + '"', iconArrowOut, 'Emprestar', ''],
    ['data-action="pp-register" data-kind="support" data-person-id="' + p.id + '"', iconHeart, 'Apoiar', ' pp-act__ic--sup'],
    owes ? ['data-action="pp-remind" data-id="' + p.id + '"', iconMessage, 'Lembrar', ''] : null,
    entriesFor(p.id).length ? ['data-action="pp-statement" data-id="' + p.id + '"', iconDoc, 'Extrato', ''] : null
  ].filter(Boolean);
  const phone = (p.phone || '').replace(/[^\d+]/g, '');
  const actHtml = acts.map(([a, ic, l, c]) => `<button type="button" class="pp-act" ${a}><span class="pp-act__ic${c}">${ic}</span>${l}</button>`).join('')
    + (phone && acts.length < 4 ? `<a class="pp-act" href="tel:${phone}"><span class="pp-act__ic">${iconPhone}</span>Ligar</a>` : '');
  wrap.appendChild(el(`<div class="pp-acts">${actHtml}</div>`));

  wrap.appendChild(timelineCard(p, bal));

  const stats = statsHtml(p, sup);
  if (stats) wrap.appendChild(el(stats));

  wrap.appendChild(el(`
    <div class="menu-list">
      ${p.note ? `<div class="kp-note">${escapeHtml(p.note)}</div>` : ''}
      <button type="button" class="menu-row" data-action="edit-person" data-id="${p.id}">
        <span class="menu-row__label">Editar contacto<span>${p.phone ? escapeHtml(p.phone) : 'Nome, relação, telefone e foto'}</span></span>${iconChevronRight}
      </button>
      <button type="button" class="menu-row" data-action="delete-person" data-id="${p.id}">
        <span class="menu-row__label t-neg">Eliminar ${first}</span>
      </button>
    </div>`));
}

/* ----------------------- Vai a tempo? ----------------------- */
const BADGE = {
  ok: ['pp-badge pp-badge--ok', iconCheck], warn: ['pp-badge pp-badge--warn', iconAlert],
  bad: ['pp-badge pp-badge--bad', iconOver], none: ['pp-badge pp-badge--none', '']
};
function badgeHtml(kind, text) {
  const [cls, ic] = BADGE[kind];
  return `<span class="${cls}">${ic}${text}</span>`;
}

function loanStatus(l) {
  if (l.plan) {
    const p = l.plan;
    if (l.status === 'late') return badgeHtml('bad', 'Atrasada');
    if (p.covered > p.dueCount) return badgeHtml('ok', 'Sim, até adiantada');
    return badgeHtml('ok', 'Sim, a tempo');
  }
  if (l.status === 'late') return badgeHtml('bad', 'Atrasado');
  if (l.status === 'soon') return badgeHtml('warn', l.days === 0 ? 'Vence hoje' : 'Perto do prazo');
  if (l.status === 'ok') return badgeHtml('ok', 'Sim, até agora');
  return badgeHtml('none', 'Sem prazo');
}

function loanBodyHtml(l) {
  const mine = l.entry.kind === 'lend';
  const late = l.status === 'late' ? ` ${mine ? 'Devia ter pago' : 'Devias ter pago'} há ${plural(-l.days, 'dia', 'dias')}.` : '';
  if (l.plan) {
    const p = l.plan;
    const blocks = p.n <= 24
      ? `<div class="pp-blocks" role="img" aria-label="${p.n} prestações: ${p.covered} pagas" style="grid-template-columns:repeat(${p.n},minmax(0,1fr))">${Array.from({ length: p.n }, (_, i) => `<i class="${i < p.covered ? 'on' : i === p.covered ? (l.status === 'late' ? 'next late' : 'next') : ''}"></i>`).join('')}</div>`
      : `<div class="flow__bar"><i class="flow__fill flow__fill--in" style="width:${(p.covered / p.n) * 100}%"></i></div>`;
    return `${blocks}
      <p class="pp-sum__txt"><b>${p.covered} de ${p.n} prestações</b> de ${formatKz(p.amount)}, ${planRhythm(l.entry.plan)}. ${l.nextDate ? `A próxima é <b>${longDate(l.nextDate)}</b>; a última, ${shortDate(p.last)}.` : ''}${late}</p>`;
  }
  const paid = l.paid > 0
    ? `<div class="flow__bar"><i class="flow__fill flow__fill--in" style="width:${(l.paid / l.amount) * 100}%"></i></div>` : '';
  if (!l.entry.due) {
    return `${paid}<p class="pp-sum__txt"><b>${formatKz(l.remaining)}</b> sem prazo combinado.${l.paid > 0 ? ` Já ${mine ? 'pagou' : 'pagaste'} ${formatKz(l.paid)} de ${formatKz(l.amount)}.` : ''}</p>`;
  }
  return `${paid}<p class="pp-sum__txt"><b>${formatKz(l.remaining)}</b> para devolver até <b>${longDate(l.entry.due)}</b>.${l.paid > 0 ? ` Já ${mine ? 'pagou' : 'pagaste'} ${formatKz(l.paid)} de ${formatKz(l.amount)}.` : ''}${late}</p>`;
}

function onTimeHtml(loans) {
  const mine = loans.some((l) => l.entry.kind === 'lend');
  const multi = loans.length > 1;
  return `
    <section class="card pp-ontime" aria-label="Prazos">
      <div class="card-head"><h2>${mine ? 'Vai a tempo?' : 'Vais a tempo?'}</h2>${multi ? '' : loanStatus(loans[0])}</div>
      ${loans.map((l) => `
        <div class="pp-loan">
          ${multi ? `<div class="pp-loan__head"><span>${l.entry.kind === 'lend' ? 'Emprestaste' : 'Pediste'} ${formatKz(l.amount)} · ${shortDate(l.entry.date)}${l.entry.note ? ` · ${escapeHtml(l.entry.note)}` : ''}</span>${loanStatus(l)}</div>` : ''}
          ${loanBodyHtml(l)}
          <button type="button" class="pp-link" data-action="loan-terms" data-id="${l.id}">${l.entry.due || l.entry.plan ? 'Mudar o prazo' : 'Combinar prazo'}</button>
        </div>`).join('')}
    </section>`;
}

/* ----------------------- O que aconteceu entre vocês? ----------------------- */
const VISIBLE = 6;
function timelineCard(p, bal) {
  const items = personTimeline(p.id);
  const card = el(`<section class="card pp-chat-card" aria-label="Histórico"><div class="card-head"><h2>O que aconteceu entre vocês?</h2></div><div class="pp-chat"></div></section>`);
  const list = qs('.pp-chat', card);
  if (!items.length) {
    list.appendChild(el(`<p class="t-foot">Ainda sem registos com ${escapeHtml(shortName(p.name))}.</p>`));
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
    const sup = it.type === 'support' || it.kind === 'forgive';
    const cls = sup ? 'pp-b--sup' : it.side === 'me' && it.kind === 'lend' ? 'pp-b--mine' : '';
    const action = it.type === 'support' ? `data-action="open-tx-sheet" data-id="${it.id}"` : `data-action="edit-kilape-entry" data-id="${it.id}"`;
    list.appendChild(el(`
      <button type="button" class="pp-b ${it.side === 'me' ? 'pp-b--me' : 'pp-b--them'} ${cls}" ${action}>
        <small class="pp-b__t">${sup ? iconHeart : ''}${escapeHtml(it.title)}</small>
        <b>${formatKz(it.amount)}</b>
        ${it.text ? `<small>${escapeHtml(it.text)}</small>` : ''}
        <em>${shortDate(it.date)}</em>
      </button>`));
    if (it.settledAfter && i < shown.length - 1) list.appendChild(el(`<div class="kp-mark">${iconCheck}Ficaram quites · ${shortDate(it.date)}</div>`));
  });
  // O ponto de situação só faz sentido quando há kilapes (o apoio não se devolve).
  if (items.some((it) => it.type === 'entry')) {
    const now = bal > 0 ? `<span class="t-pos">falta ${formatKz(bal)}</span>` : bal < 0 ? `deves ${formatKz(-bal)}` : 'quites';
    list.appendChild(el(`<div class="pp-chat__now">Agora · ${now}</div>`));
  }
  return card;
}

/* ----------------------- Como costuma correr? ----------------------- */
function statsHtml(p, sup) {
  const s = personStats(p.id);
  if (!s) return '';
  const stat = (l, v, sub) => `<div class="pp-stat"><span>${l}</span><b>${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const cells = [
    stat('Emprestaste ao todo', formatKz(s.lent), `${plural(s.count, 'vez', 'vezes')} desde ${s.since}`),
    stat('Já devolveu', formatKz(s.back), s.late ? `${plural(s.late, 'kilape atrasado', 'kilapes atrasados')}` : s.open > 0 ? `falta ${formatKz(s.open)}` : 'tudo'),
    s.avgDays !== null ? stat('Costuma acertar em', plural(s.avgDays, 'dia', 'dias'), s.avgAgreed !== null ? `combinaram ${s.avgAgreed}` : '') : '',
    s.due ? stat('Prazos cumpridos', `${s.onTime} de ${s.due}`, s.due - s.onTime ? `${s.due - s.onTime} com atraso` : 'todos a tempo') : ''
  ].filter(Boolean);
  return `
    <section class="card pp-stats-card" aria-label="Como costuma correr">
      <div class="card-head"><h2>Como costuma correr?</h2></div>
      <div class="pp-stats">${cells.join('')}</div>
      ${sup.total ? `<div class="pp-stat pp-stat--row"><span class="pp-heart">${iconHeart}</span><span>Apoiaste ao todo</span><b>${formatKz(sup.total)}</b></div>` : ''}
      <p class="t-foot">São só factos do vosso histórico, para te ajudar a decidir. Ninguém recebe nota.</p>
    </section>`;
}

/* ======================= Peças das folhas ======================= */

async function savePerson(person) { await DB.put('people', person); }

const newPersonRecord = (name) => ({ id: DB.uid(), name, phone: '', note: '', photo: null, relation: '', reminders: [], createdAt: todayISO() });

/** Pessoas pela atividade mais recente (kilapes ou apoio). */
export function peopleByRecent() {
  const last = new Map();
  STATE.kilapes.forEach((k) => { if ((last.get(k.personId) || '') < k.date) last.set(k.personId, k.date); });
  supportTx().forEach((t) => { if (t.personId && (last.get(t.personId) || '') < t.date) last.set(t.personId, t.date); });
  return [...STATE.people].sort((a, b) => (last.get(b.id) || '').localeCompare(last.get(a.id) || '') || a.name.localeCompare(b.name, 'pt'));
}

function peopleChipsHtml(selectedId) {
  return `<button type="button" class="chip chip--new${selectedId ? '' : ' active'}" data-person="__new">${iconPlus}Nova</button>`
    + peopleByRecent().map((p) => `<button type="button" class="chip${p.id === selectedId ? ' active' : ''}" data-person="${p.id}">${personAvatarHtml(p, 'avatar--xs')}${escapeHtml(p.name)}</button>`).join('');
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

export async function ensureSupportCat() {
  if (STATE.categories.some((c) => c.type === 'expense' && c.name === SUPPORT_CAT)) return;
  await DB.put('categories', { id: DB.uid(), name: SUPPORT_CAT, type: 'expense', color: 'c7', icon: 'care' });
}

/** Resolve a pessoa escolhida nos chips (ou cria a nova pelo nome). Devolve null se faltar. */
async function resolvePerson(form, chosen) {
  if (chosen && chosen !== '__new') return personById(chosen);
  const name = form.newName.value.trim();
  if (!name) { showToast('Escolhe a pessoa ou escreve o nome', 'warn'); form.newName.classList.remove('hidden'); form.newName.focus(); return null; }
  const existing = STATE.people.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing;
  const person = newPersonRecord(name);
  await savePerson(person);
  return person;
}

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

const PURPOSES = ['Saúde', 'Propinas', 'Comida', 'Renda', 'Transporte', 'Outro'];
const KIND_COPY = {
  lend: { who: 'A quem?', hint: 'vai voltar para ti', acc: 'Saiu de', terms: 'Como vai devolver?', submit: 'Registar kilape' },
  borrow: { who: 'Quem te emprestou?', hint: 'vais devolver', acc: 'Entrou em', terms: 'Como vais devolver?', submit: 'Registar kilape' },
  support: { who: 'A quem?', hint: 'não é para devolver', acc: 'Saiu de', terms: '', submit: 'Registar apoio' }
};

export function openRegisterSheet(opts = {}) {
  let kind = opts.kind || 'lend';
  const fixedId = opts.personId || '';
  const fixed = fixedId ? personById(fixedId) : null;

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
      <div class="field">
        <label id="ppWho"></label>
        <div class="${STATE.people.length > 3 ? 'cat-scroll' : 'chip-group'}" id="ppPeople">${peopleChipsHtml(fixedId)}</div>
        <input class="input${fixedId ? ' hidden' : ''}" type="text" name="newName" placeholder="Nome da pessoa" maxlength="30" autocomplete="off">
      </div>
      <div id="ppLoan" class="stack">${termsHtml(null, '')}</div>
      <div id="ppSup" class="stack">
        <div class="field">
          <label>Para quê?</label>
          <div class="chip-group" id="ppFor">${PURPOSES.map((x) => `<button type="button" class="chip" data-for="${x}">${x}</button>`).join('')}</div>
          <input class="input hidden" type="text" name="purpose" maxlength="40" placeholder="Ex: material escolar">
        </div>
        <p class="pp-note pp-note--sup">${iconHeart}<span id="ppSupNote"></span></p>
      </div>
      <details class="kp-more">
        <summary>Mais opções<span class="rec-sum" id="ppSum"></span></summary>
        <div class="stack">
          <div class="field" id="ppAccField">
            <label id="ppAccLabel"></label>
            <div class="hscroll" id="ppAcc">${accountChipsHtml(fixedId ? lastAccountFor(fixedId) : (STATE.accounts[0] ? STATE.accounts[0].id : ''), 'Nenhuma')}</div>
          </div>
          ${dateFieldHtml(todayISO())}
          <div class="field" id="ppNoteField"><label>Nota <span class="opt">(opcional)</span></label><input class="input" type="text" name="note" maxlength="60" placeholder="Ex: para a renda"></div>
          <div id="ppSupOpts">
            <label class="pp-switch"><span><b>Todos os meses</b><small>Para uma ajuda fixa, como a da mãe</small></span><input type="checkbox" name="monthly" role="switch"></label>
            <label class="pp-switch"><span><b>Foi antes de usar a app</b><small>Fica no histórico e nos totais, mas não mexe no saldo de hoje.</small></span><input type="checkbox" name="offBook" role="switch"></label>
          </div>
        </div>
      </details>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block" id="ppSubmit"></button></div>
      <p class="pp-split-link" id="ppSplit">Pagaste por várias pessoas? <button type="button" class="pp-link" data-action="pp-split">Dividir uma conta</button></p>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);

  const getPerson = singleChoice(form, '#ppPeople .chip', 'person', (v) => {
    form.newName.classList.toggle('hidden', v !== '__new');
    if (v === '__new') form.newName.focus();
    updateCopy();
  });
  const getFor = singleChoice(form, '#ppFor .chip', 'for', (v) => {
    form.purpose.classList.toggle('hidden', v !== 'Outro');
    if (v === 'Outro') form.purpose.focus();
  });
  const getAcc = STATE.accounts.length ? singleChoice(form, '#ppAcc .chip', 'acc', () => updateSum()) : () => '';
  const amount = () => parseFloat(form.amount.value) || 0;
  const terms = wireTerms(form, amount, null, () => updateSum());
  qs('.pp-terms-label', form).id = 'ppTermsLabel';

  function personName() {
    const id = getPerson();
    if (id && id !== '__new') { const p = personById(id); return p ? shortName(p.name) : ''; }
    return shortName(form.newName.value.trim());
  }
  function updateSum() {
    const off = kind === 'support' && form.offBook.checked;
    const acc = getAcc();
    const where = off ? 'Antes da app' : acc ? `${KIND_COPY[kind].acc} ${accName(acc)}` : 'Fora das contas';
    const parts = [where, dateWord(form.date.value || todayISO())];
    if (kind === 'support') { if (form.monthly.checked && !off) parts.push('todos os meses'); }
    else parts.push(form.note.value.trim() ? 'com nota' : 'sem nota');
    qs('#ppSum', form).textContent = parts.join(' · ');
  }
  function updateCopy() {
    const name = personName();
    qs('#ppSupNote', form).innerHTML = `Fica como despesa em <b>${SUPPORT_CAT}</b>. Conta no orçamento, nas análises e no que já deste${name ? ` a ${escapeHtml(name)}` : ''}.`;
  }
  const setKind = (k) => {
    kind = k;
    const sup = k === 'support';
    qsa('#ppKind button', form).forEach((b) => { b.className = b.dataset.kind === k ? `active ${k === 'lend' ? 'income' : k === 'support' ? 'sup' : 'expense'}` : ''; });
    qs('.amount-field', form).classList.toggle('income', k === 'lend');
    qs('.amount-field', form).classList.toggle('sup', sup);
    qs('#ppHint', form).textContent = KIND_COPY[k].hint;
    qs('#ppWho', form).textContent = KIND_COPY[k].who;
    qs('#ppAccLabel', form).textContent = KIND_COPY[k].acc;
    qs('#ppTermsLabel', form).textContent = KIND_COPY[k].terms;
    qs('#ppLoan', form).classList.toggle('hidden', sup);
    qs('#ppSup', form).classList.toggle('hidden', !sup);
    qs('#ppSupOpts', form).classList.toggle('hidden', !sup);
    qs('#ppNoteField', form).classList.toggle('hidden', sup);
    qs('#ppSplit', form).classList.toggle('hidden', k !== 'lend');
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
  form.newName.addEventListener('input', updateCopy);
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

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const value = amount();
    if (value <= 0) { showToast('Indica o valor', 'warn'); form.amount.focus(); return; }
    let t = null;
    if (kind !== 'support') { t = terms.read(); if (t.error) { showToast(t.error, 'warn'); return; } }
    if (kind === 'support') {
      const f = getFor();
      if (f === 'Outro' && !form.purpose.value.trim()) { showToast('Diz para quê', 'warn'); form.purpose.focus(); return; }
    }
    const person = await resolvePerson(form, getPerson());
    if (!person) return;
    const date = form.date.value || todayISO();

    if (kind === 'support') {
      await ensureSupportCat();
      const f = getFor();
      const description = f === 'Outro' ? form.purpose.value.trim() : f || '';
      const offBook = form.offBook.checked;
      const accountId = offBook ? null : getAcc() || (STATE.accounts[0] && STATE.accounts[0].id);
      if (form.monthly.checked && !offBook) {
        const rule = {
          id: DB.uid(), type: 'expense', category: SUPPORT_CAT, amount: value, description: description || `Apoio a ${shortName(person.name)}`,
          frequency: 'monthly', accountId, startDate: date, endDate: null, active: true, autoPost: false, variable: false, nextIndex: 0,
          personId: person.id
        };
        await DB.put('recurring', rule);
        await loadState();
        await settleOccurrence(rule.id, date, value);
      } else {
        await DB.put('transactions', {
          id: DB.uid(), type: 'expense', category: SUPPORT_CAT, amount: value, description, date, accountId, personId: person.id,
          ...(offBook ? { offBook: true } : {})
        });
      }
    } else {
      await DB.put('kilapes', {
        id: DB.uid(), personId: person.id, kind, amount: value, date, accountId: getAcc() || null,
        note: form.note.value.trim(), createdAt: new Date().toISOString(),
        ...(t.due ? { due: t.due } : {}), ...(t.plan ? { plan: t.plan } : {})
      });
    }
    await loadState();
    openPerson(person.id);
    showToast(kind === 'support' ? 'Apoio registado' : 'Kilape registado');
  });

  openSheet('Registar', body);
  if (fixed) updateCopy();
  setTimeout(() => form.amount.focus(), 320);
}

/* ======================= Recebi / Paguei ======================= */

export function openSettleSheet(personId) {
  const p = personById(personId);
  if (!p) return;
  const bal = personBalance(p.id);
  if (bal === 0) return;
  const owes = bal > 0;
  const total = Math.abs(bal);
  const first = escapeHtml(shortName(p.name));
  const kind = owes ? 'receive' : 'pay';
  const planLoan = openLoans(p.id).find((l) => l.plan && l.entry.kind === (owes ? 'lend' : 'borrow'));
  const inst = planLoan ? Math.min(planLoan.plan.nextAmount, total) : 0;
  const start = inst || total;

  const body = el(`
    <form class="stack" id="ppSettle">
      <p class="pp-settle__owe">${owes ? `Deve-te <b>${formatKz(total)}</b>` : `Deves <b>${formatKz(total)}</b>`}</p>
      <div class="amount-field${owes ? ' income' : ''}"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" name="amount" value="${start}" required aria-label="Valor em kwanzas"></div>
      <div class="chip-group center-row" id="ppQuick">
        ${inst ? `<button type="button" class="chip" data-v="${inst}">Prestação <small>${formatKz(inst).replace('Kz ', '')}</small></button>` : ''}
        <button type="button" class="chip" data-v="${total}">Tudo <small>${formatKz(total).replace('Kz ', '')}</small></button>
        <button type="button" class="chip" data-v="">Outro</button>
      </div>
      ${STATE.accounts.length ? `
      <div class="field">
        <label>${owes ? 'Recebido em' : 'Pago de'}</label>
        <div class="hscroll" id="ppAcc">${accountChipsHtml(lastAccountFor(p.id), 'Nenhuma')}</div>
      </div>` : ''}
      ${dateFieldHtml(todayISO())}
      <p class="pp-note pp-note--pos" id="ppResult"></p>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">${owes ? 'Registar recebimento' : 'Registar pagamento'}</button></div>
      ${owes ? `<div class="pp-forgive"><span>Não vai conseguir pagar o resto?</span><button type="button" class="pp-forgive__btn" data-action="pp-forgive" data-id="${p.id}">${iconHeart}Perdoar</button></div>` : ''}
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
    out.innerHTML = `${iconCheck}<span>${inst ? inst + ' ' : ''}${rest > 0 ? `Depois disto, ${owes ? 'falta' : 'ainda deves'} <b>${formatKz(rest)}</b>.` : `Ficam quites.`}</span>`;
  };
  form.amount.addEventListener('input', () => { syncQuick(); result(); });
  form.date.addEventListener('input', result);
  qsa('[data-quickdate]', form).forEach((c) => c.addEventListener('click', result));
  syncQuick();
  result();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let a = parseFloat(form.amount.value) || 0;
    if (a <= 0) { showToast('Indica o valor', 'warn'); return; }
    a = Math.min(a, total);
    await DB.put('kilapes', {
      id: DB.uid(), personId: p.id, kind, amount: a, date: form.date.value || todayISO(), accountId: getAcc() || null,
      note: '', createdAt: new Date().toISOString()
    });
    await loadState();
    closeSheet();
    render();
    showToast(a >= total ? `Quites com ${shortName(p.name)}!` : owes ? 'Recebimento registado' : 'Pagamento registado');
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
        <div class="pp-step"><span class="pp-step__ic pp-step__ic--sup">${iconHeart}</span><span>Os <b id="ppStepV">${formatKz(bal)}</b> passam a <b>apoio</b>: despesa de hoje em ${SUPPORT_CAT}, no orçamento e nas análises.</span></div>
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
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = value();
    if (v <= 0) { showToast('Indica quanto perdoas', 'warn'); return; }
    await ensureSupportCat();
    // O perdão e a despesa de apoio passam pela mesma conta: o saldo fica igual.
    const accountId = (lend[0] && lend[0].entry.accountId) || (STATE.accounts[0] && STATE.accounts[0].id) || null;
    const entryId = DB.uid(), txId = DB.uid(), date = todayISO();
    await DB.put('kilapes', { id: entryId, personId: p.id, kind: 'forgive', amount: v, date, accountId, note: '', txId, createdAt: new Date().toISOString() });
    await DB.put('transactions', { id: txId, type: 'expense', category: SUPPORT_CAT, amount: v, description: 'Kilape perdoado', date, accountId, personId: p.id, forgiveId: entryId });
    await loadState();
    closeSheet();
    render();
    showToast(`Perdoaste ${formatKz(v)} a ${shortName(p.name)}`);
  });
  openSheet('Perdoar o kilape?', body);
}

/* ======================= Dividir uma conta ======================= */

/** Dividir uma conta. Com `fromTx` (um movimento já registado), o valor e os dados vêm dele e a tua parte
 *  passa a ser o valor desse movimento (se não entrares na divisão, o movimento sai). */
export function openSplitSheet(fromTx = null) {
  const people = peopleByRecent();
  const extra = []; // pessoas novas, criadas ao gravar
  const cats = catList('expense').filter((c) => c.name !== SUPPORT_CAT);
  const body = el(`
    <form class="stack" id="ppSplitForm">
      <div>
        <p class="t-foot center">Quanto pagaste ao todo?</p>
        <div class="amount-field"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" name="amount" placeholder="0" value="${fromTx ? fromTx.amount : ''}" required aria-label="Total em kwanzas"></div>
      </div>
      <div class="field"><label for="ppWhat">Pelo quê?</label><input class="input" id="ppWhat" type="text" name="what" maxlength="40" placeholder="Ex: almoço no Miradouro" value="${fromTx ? escapeHtml(fromTx.description || '') : ''}"></div>
      <div class="field">
        <label>Com quem?</label>
        <div class="pp-who-grid" id="ppWho">
          <button type="button" class="pp-who on" data-who="me" aria-pressed="true"><span class="avatar pp-av pp-av--me">Tu</span>Tu</button>
          ${people.map((p) => `<button type="button" class="pp-who" data-who="${p.id}" aria-pressed="false">${personAvatarHtml(p)}${escapeHtml(shortName(p.name))}</button>`).join('')}
          <button type="button" class="pp-who pp-who--new" data-who="__new"><span class="avatar">${iconPlus}</span>Outra</button>
        </div>
        <div class="pp-newwho hidden" id="ppNewWho"><input class="input" type="text" name="newName" maxlength="30" placeholder="Nome da pessoa" autocomplete="off"><button type="button" class="btn btn-sm" id="ppAddWho">Juntar</button></div>
      </div>
      <div class="segmented" id="ppMode"><button type="button" class="active" data-mode="equal">Partes iguais</button><button type="button" data-mode="diff">Valores diferentes</button></div>
      <section class="card pp-split" id="ppSplitList" aria-label="Como fica"></section>
      <div class="field" id="ppCatField">
        <label>A tua parte entra em</label>
        <div class="hscroll" id="ppCat">${cats.map((c) => `<button type="button" class="chip" data-cat="${escapeHtml(c.name)}">${catDotHtml(c.name, 'expense')}${escapeHtml(c.name)}</button>`).join('')}</div>
      </div>
      ${STATE.accounts.length ? `<div class="field"><label>Saiu de</label><div class="hscroll" id="ppAcc">${STATE.accounts.map((a, i) => `<button type="button" class="chip${(fromTx ? a.id === fromTx.accountId : i === 0) ? ' active' : ''}" data-acc="${a.id}">${escapeHtml(a.name)}</button>`).join('')}</div></div>` : ''}
      ${dateFieldHtml(fromTx ? fromTx.date : todayISO())}
      <p class="pp-note" id="ppSplitNote"></p>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Dividir e registar</button></div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const getAcc = STATE.accounts.length ? singleChoice(form, '#ppAcc .chip', 'acc') : () => '';
  let catTouched = false;
  const getCat = singleChoice(form, '#ppCat .chip', 'cat', () => { catTouched = true; render2(); });
  let mode = 'equal';
  const custom = {};

  const selected = () => qsa('#ppWho .pp-who.on', form).map((b) => b.dataset.who);
  const nameOf = (id) => (id === 'me' ? 'A tua parte' : (personById(id) || extra.find((x) => x.id === id) || {}).name || '');
  const personOf = (id) => personById(id) || extra.find((x) => x.id === id);

  function shares() {
    const total = parseFloat(form.amount.value) || 0;
    const who = selected();
    if (mode === 'diff') return who.map((id) => [id, parseFloat(custom[id]) || 0]);
    if (!who.length) return [];
    const each = Math.floor((total / who.length) * 100) / 100;
    const rest = r2(total - each * who.length);
    return who.map((id, i) => [id, r2(each + (i === 0 ? rest : 0))]);
  }

  function render2() {
    const total = parseFloat(form.amount.value) || 0;
    const sh = shares();
    const list = qs('#ppSplitList', form);
    const mine = sh.find(([id]) => id === 'me');
    const cat = getCat();
    list.innerHTML = sh.length ? sh.map(([id, v]) => {
      const p = id === 'me' ? null : personOf(id);
      const av = p ? personAvatarHtml(p, 'avatar--sm') : '<span class="avatar avatar--sm pp-av pp-av--me">Tu</span>';
      const sub = id === 'me' ? `Despesa${cat ? ` · ${escapeHtml(cat)}` : ''}` : 'Fica a dever-te';
      const val = mode === 'diff'
        ? `<input class="input pp-split__in" type="number" inputmode="decimal" min="0" data-share="${id}" value="${custom[id] || ''}" placeholder="0" aria-label="Parte de ${escapeHtml(nameOf(id))}">`
        : `<b>${formatKz(v)}</b>`;
      return `<div class="pp-split__row">${av}<span class="pp-split__body"><span>${escapeHtml(id === 'me' ? 'A tua parte' : p.name)}</span><small>${sub}</small></span>${val}</div>`;
    }).join('') : '<p class="t-foot">Escolhe com quem dividiste.</p>';
    qsa('[data-share]', list).forEach((inp) => inp.addEventListener('input', () => { custom[inp.dataset.share] = inp.value; note(); }));
    qs('#ppCatField', form).classList.toggle('hidden', !mine);
    note();
    function note() {
      const s = shares();
      const sum = r2(s.reduce((a, [, v]) => a + v, 0));
      const my = (s.find(([id]) => id === 'me') || [0, 0])[1];
      const others = r2(sum - my);
      const acc = accName(getAcc());
      const n = qs('#ppSplitNote', form);
      if (mode === 'diff' && total > 0 && Math.abs(sum - total) > 0.005) {
        n.innerHTML = `${iconAlert}<span>As partes somam <b>${formatKz(sum)}</b>; ${sum < total ? 'faltam' : 'sobram'} <b>${formatKz(Math.abs(r2(total - sum)))}</b>.</span>`;
        n.className = 'pp-note pp-note--warn';
        return;
      }
      n.className = 'pp-note';
      n.innerHTML = total > 0 ? `<span>Saem <b>${formatKz(total)}</b>${acc ? ` do ${escapeHtml(acc)}` : ''}. ${my ? `Só os teus <b>${formatKz(my)}</b> contam como gasto; os` : 'Os'} outros <b>${formatKz(others)}</b> voltam quando te pagarem.</span>` : '';
    }
  }

  qs('#ppWho', form).addEventListener('click', (e) => {
    const b = e.target.closest('.pp-who');
    if (!b) return;
    if (b.dataset.who === '__new') { qs('#ppNewWho', form).classList.remove('hidden'); form.newName.focus(); return; }
    b.classList.toggle('on');
    b.setAttribute('aria-pressed', b.classList.contains('on'));
    render2();
  });
  qs('#ppAddWho', form).addEventListener('click', () => {
    const name = form.newName.value.trim();
    if (!name) return;
    const known = STATE.people.find((p) => p.name.toLowerCase() === name.toLowerCase()) || extra.find((p) => p.name.toLowerCase() === name.toLowerCase());
    const p = known || newPersonRecord(name);
    if (!known) extra.push(p);
    let btn = qs(`#ppWho [data-who="${p.id}"]`, form);
    if (!btn) {
      btn = el(`<button type="button" class="pp-who" data-who="${p.id}" aria-pressed="false">${personAvatarHtml(p)}${escapeHtml(shortName(p.name))}</button>`);
      qs('#ppWho .pp-who--new', form).before(btn);
    }
    btn.classList.add('on');
    btn.setAttribute('aria-pressed', 'true');
    form.newName.value = '';
    qs('#ppNewWho', form).classList.add('hidden');
    render2();
  });
  qsa('#ppMode button', form).forEach((b) => b.addEventListener('click', () => {
    mode = b.dataset.mode;
    qsa('#ppMode button', form).forEach((x) => x.classList.toggle('active', x === b));
    if (mode === 'diff') shares().forEach(([id, v]) => { if (custom[id] === undefined) custom[id] = ''; });
    render2();
  }));
  const pickCat = () => {
    if (fromTx && !catTouched) { catTouched = true; qsa('#ppCat .chip', form).forEach((c) => c.classList.toggle('active', c.dataset.cat === fromTx.category)); }
    if (catTouched) return;
    const guess = suggestCategory(form.what.value, 'expense');
    const name = guess && guess !== SUPPORT_CAT ? guess : 'Alimentação';
    qsa('#ppCat .chip', form).forEach((c) => c.classList.toggle('active', c.dataset.cat === name));
    if (!qs('#ppCat .chip.active', form)) { const c = qs('#ppCat .chip', form); if (c) c.classList.add('active'); }
  };
  form.what.addEventListener('input', () => { pickCat(); render2(); });
  form.amount.addEventListener('input', render2);
  qsa('#ppAcc .chip', form).forEach((c) => c.addEventListener('click', render2));
  pickCat();
  render2();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const total = parseFloat(form.amount.value) || 0;
    if (total <= 0) { showToast('Indica o total', 'warn'); form.amount.focus(); return; }
    const sh = shares().filter(([, v]) => v > 0);
    if (!sh.some(([id]) => id !== 'me')) { showToast('Escolhe com quem dividiste', 'warn'); return; }
    const sum = r2(sh.reduce((a, [, v]) => a + v, 0));
    if (Math.abs(sum - total) > 0.005) { showToast('As partes têm de somar o total', 'warn'); return; }
    const what = form.what.value.trim();
    const date = form.date.value || todayISO();
    const accountId = getAcc() || (STATE.accounts[0] && STATE.accounts[0].id) || null;
    for (const [id, v] of sh) {
      if (id === 'me') {
        await DB.put('transactions', { ...(fromTx || {}), id: fromTx ? fromTx.id : DB.uid(), type: 'expense', category: getCat() || 'Outros', amount: v, description: what, date, accountId });
        continue;
      }
      const fresh = extra.find((x) => x.id === id);
      if (fresh) await savePerson(fresh);
      await DB.put('kilapes', { id: DB.uid(), personId: id, kind: 'lend', amount: v, date, accountId, note: what, createdAt: new Date().toISOString() });
    }
    if (fromTx && !sh.some(([id]) => id === 'me')) await DB.delete('transactions', fromTx.id);
    await loadState();
    closeSheet();
    if (!fromTx) {
      UI.tab = 'pessoas';
      UI.personId = null;
      history.pushState(null, '', '#/pessoas');
    }
    render();
    const n = sh.filter(([id]) => id !== 'me').length;
    showToast(`Dividido: ${plural(n, 'pessoa fica', 'pessoas ficam')} a dever-te`);
  });
  openSheet(fromTx ? 'Dividir este movimento' : 'Dividir uma conta', body);
  setTimeout(() => form.amount.focus(), 320);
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
      ${remind ? '<p class="t-foot center">A app regista que lembraste hoje.</p>' : ''}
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
  const record = async () => {
    if (!remind) return;
    const today = todayISO();
    await savePerson({ ...p, reminders: [...(p.reminders || []).filter((d) => d !== today), today] });
    await loadState();
    closeSheet();
    render();
  };
  qs('#ppWa', body).addEventListener('click', () => { setTimeout(record, 300); });
  qs('#ppCopy', body).addEventListener('click', async () => {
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
      ${k.kind === 'forgive' ? `<p class="pp-note pp-note--sup">${iconHeart}<span>Está também em Movimentos, como despesa em ${SUPPORT_CAT}. Mudar ou eliminar aqui muda os dois.</span></p>` : ''}
      ${loan ? `<button type="button" class="menu-row pp-terms-row" data-action="loan-terms" data-id="${k.id}"><span class="menu-row__label">Prazo<span>${terms || 'Sem prazo combinado'}</span></span>${iconChevronRight}</button>` : ''}
      ${STATE.accounts.length && k.kind !== 'forgive' ? `<div class="field"><label>Conta</label><div class="hscroll" id="ppAcc">${accountChipsHtml(k.accountId || '', 'Nenhuma')}</div></div>` : ''}
      ${dateFieldHtml(k.date)}
      <div class="field"><label>Nota <span class="opt">(opcional)</span></label><input class="input" type="text" name="note" maxlength="60" value="${escapeHtml(k.note || '')}"></div>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">Guardar</button>
        <button type="button" class="btn btn-danger btn-block" id="ppEntryDel">Eliminar</button>
      </div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const getAcc = qs('#ppAcc', form) ? singleChoice(form, '#ppAcc .chip', 'acc') : () => k.accountId || '';
  const linkedTx = k.txId ? STATE.transactions.find((t) => t.id === k.txId) : null;
  const done = async (msg) => { await loadState(); closeSheet(); render(); showToast(msg); };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = parseFloat(form.amount.value) || 0;
    if (amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    const date = form.date.value || k.date;
    await DB.put('kilapes', { ...k, amount, date, accountId: getAcc() || null, note: form.note.value.trim() });
    if (linkedTx) await DB.put('transactions', { ...linkedTx, amount, date });
    await done('Registo atualizado');
  });
  qs('#ppEntryDel', form).addEventListener('click', async () => {
    const detail = k.kind === 'forgive' ? 'A despesa de apoio ligada também sai, e a pessoa volta a dever este valor.' : 'Não dá para desfazer.';
    if (!(await askConfirm(`Eliminar “${ENTRY_LABEL[k.kind]} ${formatKz(k.amount)}”?`, 'Eliminar', true, detail))) return;
    await DB.delete('kilapes', k.id);
    if (linkedTx) await DB.delete('transactions', linkedTx.id);
    await done('Registo eliminado');
  });
  openSheet('Registo', body);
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
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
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

const RELATIONS = ['Família', 'Amigo', 'Amiga', 'Colega', 'Vizinho', 'Cliente'];

export function openPersonEditSheet(personId) {
  const p = personById(personId);
  if (!p) return;
  const body = el(`
    <form class="stack" id="ppPerson">
      ${photoPickerHtml(p.photo, p.name)}
      <div class="field"><label>Nome</label><input class="input" type="text" name="name" value="${escapeHtml(p.name)}" maxlength="30" required></div>
      <div class="field"><label>Relação <span class="opt">(opcional)</span></label>
        <div class="chip-group" id="ppRel">${RELATIONS.map((r) => `<button type="button" class="chip${(p.relation || '') === r ? ' active' : ''}" data-rel="${r}">${r}</button>`).join('')}</div>
        <input class="input" type="text" name="relation" value="${escapeHtml(p.relation || '')}" maxlength="30" placeholder="Ex: prima, padrinho, vizinha do 3.º">
      </div>
      <div class="field"><label>Telefone <span class="opt">(para lembrar no WhatsApp)</span></label><input class="input" type="tel" name="phone" value="${escapeHtml(p.phone || '')}" placeholder="Ex: 923 456 789"></div>
      <div class="field"><label>Nota <span class="opt">(opcional)</span></label><input class="input" type="text" name="note" value="${escapeHtml(p.note || '')}" maxlength="80"></div>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Guardar</button></div>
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
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = form.name.value.trim();
    if (!name) { showToast('Indica o nome', 'warn'); return; }
    if (STATE.people.some((x) => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) { showToast('Já existe alguém com este nome', 'warn'); return; }
    await savePerson({ ...p, name, relation: form.relation.value.trim(), phone: form.phone.value.trim(), note: form.note.value.trim(), photo: photoCtl.get() });
    await loadState();
    closeSheet();
    render();
    showToast('Contacto atualizado');
  });
  openSheet('Editar contacto', body);
}

export async function deletePerson(personId) {
  const p = personById(personId);
  if (!p) return;
  const entries = STATE.kilapes.filter((k) => k.personId === p.id);
  const support = supportTx(p.id).filter((t) => !t.forgiveId);
  const parts = [
    entries.length ? `Os ${plural(entries.length, 'registo', 'registos')} de kilapes saem, e os saldos das contas voltam ao que eram.` : '',
    support.length ? `O apoio (${formatKz(support.reduce((s, t) => s + t.amount, 0))}) fica nos movimentos, sem o nome.` : ''
  ].filter(Boolean).join(' ');
  if (!(await askConfirm(`Eliminar ${escapeHtml(p.name)}?`, 'Eliminar', true, parts))) return;
  for (const k of entries) {
    await DB.delete('kilapes', k.id);
    if (k.txId) await DB.delete('transactions', k.txId);
  }
  for (const t of support) { const rest = { ...t }; delete rest.personId; await DB.put('transactions', rest); }
  for (const r of STATE.recurring.filter((x) => x.personId === p.id)) { const rest = { ...r }; delete rest.personId; await DB.put('recurring', rest); }
  await DB.delete('people', p.id);
  await loadState();
  UI.personId = null;
  history.replaceState(null, '', '#/pessoas');
  render();
  showToast(`${shortName(p.name)} eliminado(a)`);
}

