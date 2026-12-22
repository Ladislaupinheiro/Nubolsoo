/* =========================================================
   features/boas-vindas/onboarding.js — Primeira utilização: o que ganhas (3 ecrãs, com o próprio app) → o teu nome e a tua cor
   → onde tens dinheiro (várias contas; os bancos pelo logótipo) → o saldo de cada uma → pronto (e o que já passou)
   → pôr no ecrã principal (só no navegador).
   Escolher um banco não liga o app ao banco: o que entra e sai regista-o a pessoa.
   No iPhone, o app do ecrã principal não vê os dados do Safari: o último passo guarda primeiro uma cópia, e as
   boas-vindas do app instalado oferecem restaurá-la.
   Mostra-se uma só vez (settings 'onboarding'); nunca aparece se já houver movimentos (ex.: cópia restaurada).
   Os exemplos dos 3 primeiros ecrãs são inventados (não há dados ainda).
   ========================================================= */

import { bankOf } from '../../core/banks.js';
import { CATEGORY_PALETTE } from '../../core/constants.js';
import { formatKzCompact } from '../../core/format.js';
import { uid } from '../../core/ids.js';
import { startPastOps } from '../../core/past.js';
import { STATE } from '../../core/state.js';
import { save } from '../../data/save.js';
import { finishOnboarding, onboardingDone } from '../../data/settings.js';
import { trapFocus } from '../../shared/a11y.js';
import { el, qs, qsa } from '../../shared/dom.js';
import { onSubmit, saving } from '../../shared/form.js';
import { setLook } from '../../shared/look.js';
import { render } from '../../shared/navigate.js';
import { fitAmountInput } from '../../shared/widgets.js';
import { BENEFITS } from './benefits.js';
import { canInstall, installLater } from './install.js';
import { accName, amount, chosen, firstName, nextLabel, STEPS, uniqueNames } from './steps.js';
import { exportData, importDataFromFile } from '../copia/index.js';

/** Deve mostrar-se? Só numa app ainda vazia (com a conta por omissão, que as boas-vindas transformam na tua) e nunca concluída. */
export async function shouldOnboard() {
  if (STATE.transactions.length > 0 || STATE.accounts.length > 1) return false;
  return !(await onboardingDone());
}

export function startOnboarding() {
  if (qs('#onboarding')) return;
  const firstAcc = STATE.accounts[0];
  const data = {
    name: STATE.profile.name || '',
    sel: ['cash'], // onde tens dinheiro (ids de KINDS)
    vals: { cash: firstAcc && firstAcc.openingBalance ? String(firstAcc.openingBalance) : '' },
    otherName: '',
    page: 0, // qual dos 3 ecrãs do passo 0
    past: false,
    saved: false // a cópia para levar para o app do ecrã principal (iPhone)
  };
  const root = el(`<div class="onb" id="onboarding" role="dialog" aria-modal="true" aria-label="Boas-vindas" tabindex="-1"></div>`);
  document.body.appendChild(root);
  document.body.classList.add('onb-open');
  const release = trapFocus(root);

  function show(n) {
    root.innerHTML = STEPS[n](data);
    root.scrollTop = 0;
    const title = qs('h1', root);
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
    qsa('[data-go]', root).forEach((b) => b.addEventListener('click', () => {
      const to = Number(b.dataset.go);
      if (to === 0) data.page = BENEFITS.length - 1; // voltar das perguntas leva ao último ecrã
      show(to);
    }));

    const form = qs('[data-step-form]', root);
    if (n === 0) {
      const next = qs('[data-page-next]', root);
      if (next) next.addEventListener('click', () => { data.page += 1; show(0); });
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
        preview.textContent = firstName(data) ? `Olá, ${(data.name || '').trim().split(/\s+/)[0]}` : 'Olá!';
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
        await finishSetup(data);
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
        if (data.past) { await save(startPastOps()); render(); }
        if (canInstall()) show(5); else close();
      });
    }
    if (n === 5) {
      qs('[data-later]', root).addEventListener('click', () => { installLater(); close(); });
      const saveBtn = qs('[data-save]', root);
      if (saveBtn) saveBtn.addEventListener('click', () => saving(async () => { if (await exportData()) { data.saved = true; show(5); } }));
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
async function finishSetup(data) {
  const list = chosen(data);
  const base = STATE.accounts[0];
  const usedColors = new Set();
  const names = uniqueNames(list.map((k) => accName(data, k)));
  const accounts = list.map((k, i) => {
    const color = k.color && !usedColors.has(k.color) ? k.color : CATEGORY_PALETTE.find((c) => !usedColors.has(c)) || 'c1';
    usedColors.add(color);
    const name = names[i];
    const reuse = i === 0 && base;
    const rec = { ...(reuse ? base : {}), id: reuse ? base.id : uid(), name, type: k.type, color, openingBalance: amount(data.vals[k.id]) };
    // O banco escolhido dá o logótipo; "Outro banco" com nome de banco conhecido guarda-se como "nenhum" (como nos Ajustes).
    if (k.bank) rec.bank = k.bank;
    else if (k.type === 'bank' && bankOf({ name })) rec.bank = '';
    else delete rec.bank;
    return rec;
  });
  await finishOnboarding(data.name, accounts);
  render();
}
