/* =========================================================
   features/pessoas/person-page.js — A página de uma pessoa: se vai a tempo, o que aconteceu e como costuma correr.
   ========================================================= */

import { monthYear, shortDate } from '../../core/dates.js';
import { formatKz, formatKzShort, formatNum } from '../../core/format.js';
import { entriesFor, openLoans, personBalance } from '../../core/kilapes.js';
import {
  currentYear, firstRecord, longDate, personById, personStats, personSupport, personTimeline, planRhythm, settledSince, shortName
} from '../../core/people.js';
import { UI } from '../../core/state.js';
import { el, escapeHtml, qs } from '../../shared/dom.js';
import {
  iconAlert, iconArrowIn, iconArrowOut, iconCheck, iconChevronRight, iconDoc, iconHeart, iconMessage, iconOver, iconPhone, iconTrash
} from '../../shared/icons.js';
import { personAvatarHtml } from '../../shared/marks.js';
import { openSheet } from '../../shared/sheet.js';
import { compact, plural } from '../../shared/text.js';
import { cap } from './parts.js';

export function renderPerson(main, p) {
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
