/* =========================================================
   features/pessoas/people.js — Pessoas: quem te deve, a quem deves e quem apoias.
   Lista (#/pessoas): "Como está o teu dinheiro com as pessoas?" → filtro Todos/Kilapes/Apoio → pessoas
   (atrasos primeiro) → "Quanto já apoiaste?" (apoio por mês e quem mais apoiaste).
   Pessoa (#/pessoas/<id>): saldo e apoio → "Vai a tempo?" (prazos e prestações) → atalhos →
   "O que aconteceu entre vocês?" (conversa) → "Como costuma correr?" (factos do histórico).
   Folhas: Registar (Emprestei/Pedi/Apoiei), Recebi/Paguei, Perdoar, Lembrar/Extrato,
   lançamento, prazo de um empréstimo, contacto.
   Cores: lima = a teu favor; violeta (c7) = apoio; vermelho só para atrasos, sempre com ícone e palavra.
   ========================================================= */

import { formatNum } from '../../core/format.js';
import { dueText } from '../../core/kilapes.js';
import { agoText, currentYear, peopleCounts, peopleRows, personById, settledSince, supportYear, whenText } from '../../core/people.js';
import { STATE, UI } from '../../core/state.js';
import { el, escapeHtml } from '../../shared/dom.js';
import { iconOver, iconPlus } from '../../shared/icons.js';
import { personAvatarHtml } from '../../shared/marks.js';
import { compact, more, plural } from '../../shared/text.js';
import { emptyArtHtml } from '../../shared/widgets.js';
import { renderPerson } from './person-page.js';
import { summaryCard } from './summary.js';

/* ======================= Navegação ======================= */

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
  let sub, value = '', small = '', cls = '', action = '';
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
