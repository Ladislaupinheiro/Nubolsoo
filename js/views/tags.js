/* =========================================================
   views/tags.js — Etiquetas (Ajustes → Etiquetas): todas as que usaste, com quantas vezes e quanto.
   Tocar numa abre a folha dela: ver os movimentos (a pesquisa "#etiqueta" responde quanto gastaste),
   renomear (para um nome que já existe, junta as duas) e apagar (sai dos movimentos, que ficam).
   As etiquetas escrevem-se ao registar um movimento, em Mais detalhes.
   ========================================================= */

import { el, escapeHtml, qs } from '../core/dom.js';
import { allTags, normTag } from '../core/finance-selectors.js';
import { formatKz } from '../core/format.js';
import { iconChevronRight } from '../core/icons.js';
import { STATE, loadState } from '../core/state.js';
import { render } from '../router.js';
import { onSubmit, saving } from '../ui/form.js';
import { askConfirm, closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { plural } from '../ui/text.js';

const usage = (g) => [plural(g.count, 'movimento', 'movimentos'), g.spend ? `gastaste ${formatKz(g.spend)}` : '', g.income ? `entrou ${formatKz(g.income)}` : ''].filter(Boolean).join(' · ');

export function openTagsSheet() {
  const tags = allTags();
  const body = el(`
    <div class="stack">
      ${tags.length ? `
        <p class="t-foot">Juntam movimentos de categorias diferentes que pertencem ao mesmo: uma viagem, um casamento, uma obra.</p>
        <div class="menu-list">
          ${tags.map((g) => `
            <button type="button" class="menu-row" data-action="open-tag" data-tag="${escapeHtml(g.tag)}">
              <span class="menu-row__label">#${escapeHtml(g.tag)}<span>${usage(g)}</span></span>${iconChevronRight}
            </button>`).join('')}
        </div>` : `
        <div class="empty">
          <p class="display">Ainda sem etiquetas</p>
          <p>Ao registar um movimento, abre “Mais detalhes” e escreve uma etiqueta, como <b>viagem-lisboa</b>. Aqui vês quanto custou tudo junto.</p>
        </div>`}
    </div>`);
  openSheet('Etiquetas', body);
}

/** Muda a etiqueta em todos os movimentos (para `to` = null, tira-a). Sem repetir se o movimento já tiver `to`. */
async function replaceTag(from, to) {
  await DB.batch(STATE.transactions.filter((x) => (x.tags || []).includes(from)).map((t) => {
    const tags = t.tags.filter((x) => x !== from);
    if (to && !tags.includes(to)) tags.splice(t.tags.indexOf(from), 0, to);
    const rec = { ...t, tags };
    if (!tags.length) delete rec.tags;
    return ['put', 'transactions', rec];
  }));
  await loadState();
}

export function openTagSheet(tag) {
  const g = allTags().find((x) => x.tag === tag);
  if (!g) return;
  const body = el(`
    <form class="stack" id="tagForm">
      <p class="t-foot">${usage(g)}</p>
      <button type="button" class="btn btn-block" data-action="tx-find" data-q="#${escapeHtml(tag)}">Ver os movimentos</button>
      <div class="field">
        <label for="tagName">Nome</label>
        <input class="input" id="tagName" type="text" name="name" maxlength="30" value="${escapeHtml(tag)}" autocomplete="off" autocapitalize="off">
        <p class="t-foot" id="tagHint"></p>
      </div>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">Guardar o nome</button>
        <button type="button" class="btn btn-block btn-danger" id="tagDel">Apagar a etiqueta</button>
      </div>
    </form>`);
  const form = body;
  const hint = qs('#tagHint', form);
  const known = new Set(allTags().map((x) => x.tag));
  form.name.addEventListener('input', () => {
    const t = normTag(form.name.value);
    hint.innerHTML = !t || t === tag ? '' : known.has(t) ? `Já existe <b>#${escapeHtml(t)}</b>: as duas juntam-se numa só.` : `Fica <b>#${escapeHtml(t)}</b>.`;
  });
  onSubmit(form, async () => {
    const t = normTag(form.name.value);
    if (!t) { showToast('Escreve o nome da etiqueta', 'warn'); return; }
    if (t === tag) { closeSheet(); return; }
    await replaceTag(tag, t);
    closeSheet();
    render();
    showToast(known.has(t) ? `Juntas em #${t}` : `Agora é #${t}`);
  });
  qs('#tagDel', form).addEventListener('click', async () => {
    if (!(await askConfirm(`Apagar #${escapeHtml(tag)}?`, 'Apagar', true, `Sai de ${plural(g.count, 'movimento', 'movimentos')}. Os movimentos ficam como estão.`))) return;
    await saving(async () => {
      await replaceTag(tag, null);
      closeSheet();
      render();
      showToast(`#${tag} apagada`);
    });
  });
  openSheet(`#${tag}`, body);
}
