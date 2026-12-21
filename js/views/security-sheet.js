/* =========================================================
   views/security-sheet.js — Bloqueio de privacidade por PIN: definições, bloqueio automático ao voltar do
   segundo plano, atraso crescente após tentativas erradas e ecrã de bloqueio.
   NOTA HONESTA: o PIN impede que outra pessoa abra a app no teu telemóvel, mas NÃO cifra os dados guardados.
   ========================================================= */

import { el, escapeHtml, qs, qsa, reportProblem } from '../core/dom.js';
import { iconAlert, iconChevronRight, iconLock, iconOver, iconShield } from '../core/icons.js';
import { hashPin, randomSalt } from '../core/security.js';
import { STATE } from '../core/state.js';
import { render } from '../router.js';
import { announce, trapFocus } from '../ui/a11y.js';
import { onSubmit, onTap } from '../ui/form.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { brandMarkHtml } from '../ui/widgets.js';

const LOCK_OPTIONS = [[0, 'Já'], [60000, '1 min'], [300000, '5 min']];
const MAX_FREE_TRIES = 5;
/* Cadeado aberto (desligar o código). */
const iconUnlock = '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>';

function hasPin() { return !!(STATE.security && STATE.security.pinHash); }
const pinLength = () => (STATE.security && STATE.security.pinLength) || 4;
const lockAfter = () => (STATE.security && STATE.security.lockAfterMs !== undefined ? STATE.security.lockAfterMs : 60000);

/* ----------------------- Definições ----------------------- */
export function openSecuritySheet() {
  if (!hasPin()) { openPinFormSheet('create'); return; }
  // O código está ligado: quando volta a pedir, e as três coisas que se fazem com ele (desligar fica por último).
  const body = el(`
    <div class="stack">
      <div class="aj-sec-state">
        <span class="menu-row__icon" style="--tile:var(--p-inv);--tile-ink:var(--ink)">${iconLock}</span>
        <p><b>O código está ligado</b><span>Ninguém abre o Nubolso sem ele, neste telemóvel.</span></p>
      </div>
      <div class="field">
        <label id="lockAfterT">Pedir o código ao voltar ao app</label>
        <div class="segmented" id="lockAfterSeg" role="group" aria-labelledby="lockAfterT">
          ${LOCK_OPTIONS.map(([ms, label]) => `<button type="button" class="${lockAfter() === ms ? 'active neutral' : ''}" data-ms="${ms}" aria-pressed="${lockAfter() === ms}">${label}</button>`).join('')}
        </div>
      </div>
      <div class="menu-list">
        <button type="button" class="menu-row" data-action="lock-now">
          <span class="menu-row__icon">${iconLock}</span><span class="menu-row__label">Bloquear agora</span>${iconChevronRight}
        </button>
        <button type="button" class="menu-row" data-action="open-pin-form" data-mode="change">
          <span class="menu-row__icon">${iconShield}</span><span class="menu-row__label">Mudar o código</span>${iconChevronRight}
        </button>
        <button type="button" class="menu-row" data-action="open-pin-form" data-mode="disable">
          <span class="menu-row__icon">${iconUnlock}</span><span class="menu-row__label">Desligar o código</span>${iconChevronRight}
        </button>
      </div>
      <p class="t-foot">O código não cifra os dados guardados: para os proteger, mantém o telemóvel com código de desbloqueio.</p>
    </div>
  `);
  qsa('#lockAfterSeg button', body).forEach((btn) => onTap(btn, async () => {
    const record = { ...STATE.security, lockAfterMs: Number(btn.dataset.ms) };
    await DB.put('settings', record);
    STATE.security = record;
    qsa('#lockAfterSeg button', body).forEach((b) => { b.classList.remove('active', 'neutral'); b.setAttribute('aria-pressed', 'false'); });
    btn.classList.add('active', 'neutral');
    btn.setAttribute('aria-pressed', 'true');
  }));
  openSheet('Código e bloqueio', body);
}

export function openPinFormSheet(mode) {
  const needsCurrent = mode === 'change' || mode === 'disable';
  const needsNew = mode === 'create' || mode === 'change';
  const body = el(`
    <form class="stack" id="pinForm">
      ${needsCurrent ? `<div class="field"><label>Código atual</label><input class="input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" name="current" required autocomplete="off"></div>` : ''}
      ${needsNew ? `
        <div class="field">
          <label>Tamanho do código</label>
          <div class="segmented" id="pinLenSeg">
            <button type="button" class="${pinLength() === 4 && mode !== 'create' ? 'active neutral' : mode === 'create' ? 'active neutral' : ''}" data-len="4">4 dígitos</button>
            <button type="button" data-len="6">6 dígitos</button>
          </div>
        </div>
        <div class="field"><label>${mode === 'change' ? 'Novo código' : 'Código'}</label><input class="input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" name="pin1" required autocomplete="off"></div>
        <div class="field"><label>Confirmar o código</label><input class="input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" name="pin2" required autocomplete="off"></div>
        <p class="t-foot">Guarda-o bem: <b>não há como recuperar o código</b>. Se o esqueceres, só voltas a entrar apagando o app e restaurando uma cópia de segurança.</p>
      ` : ''}
      <div class="sheet-actions">
        <button type="submit" class="btn ${mode === 'disable' ? 'btn-danger' : 'btn-accent'} btn-block">${mode === 'disable' ? 'Desligar o código' : mode === 'change' ? 'Guardar o novo código' : 'Ligar o código'}</button>
      </div>
    </form>
  `);

  let len = 4;
  const setLen = (n) => {
    len = n;
    qsa('#pinLenSeg button', body).forEach((b) => { const on = Number(b.dataset.len) === n; b.classList.toggle('active', on); b.classList.toggle('neutral', on); });
    ['pin1', 'pin2'].forEach((name) => { if (body[name]) { body[name].maxLength = n; body[name].value = ''; } });
  };
  if (needsNew) {
    qsa('#pinLenSeg button', body).forEach((b) => b.addEventListener('click', () => setLen(Number(b.dataset.len))));
    setLen(mode === 'change' ? pinLength() : 4);
  }

  onSubmit(body, async () => {
    const f = body;

    if (needsCurrent) {
      const currentHash = await hashPin(f.current.value, STATE.security.pinSalt);
      if (currentHash !== STATE.security.pinHash) { showToast('Não é este o código atual', 'warn'); return; }
    }
    if (mode === 'disable') {
      await DB.delete('settings', 'security');
      STATE.security = null;
      closeSheet();
      render();
      showToast('Bloqueio desativado');
      return;
    }
    if (!new RegExp(`^\\d{${len}}$`).test(f.pin1.value)) { showToast(`O código tem ${len} dígitos`, 'warn'); return; }
    if (f.pin1.value !== f.pin2.value) { showToast('Os dois códigos são diferentes', 'warn'); return; }

    const salt = randomSalt();
    const hash = await hashPin(f.pin1.value, salt);
    const record = { key: 'security', pinHash: hash, pinSalt: salt, pinLength: len, lockAfterMs: STATE.security && STATE.security.lockAfterMs !== undefined ? STATE.security.lockAfterMs : 60000 };
    await DB.put('settings', record);
    STATE.security = record;
    closeSheet();
    render();
    showToast(mode === 'change' ? 'Código atualizado' : 'Bloqueio ativado');
  });

  openSheet(mode === 'disable' ? 'Desligar o código' : mode === 'change' ? 'Mudar o código' : 'Ligar o código', body);
}

/* ----------------------- Bloqueio automático ----------------------- */
let hiddenAt = null;

/** Corre `fn` já, ou assim que o PIN for posto (ex.: o atalho "Novo movimento" no ícone). */
let onUnlock = [];
export function whenUnlocked(fn) { if (document.getElementById('lockScreen')) onUnlock.push(fn); else fn(); }
export const isPinSet = hasPin;
/** Depois de recarregar por uma atualização feita em segundo plano: o tempo fora conta desde quando saíste. */
export function resumeHidden(at) { hiddenAt = at; }

/** Liga o bloqueio ao ciclo de vida da app: ao voltar do segundo plano, pede o PIN se passou o tempo escolhido. */
export function setupAutoLock() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    if (hasPin() && hiddenAt !== null && Date.now() - hiddenAt >= lockAfter()) showLockScreen();
    hiddenAt = null;
  });
}

/* ----------------------- Atraso após tentativas erradas ----------------------- */
async function getLockout() { return (await DB.get('settings', 'lockout')) || { key: 'lockout', fails: 0, until: 0 }; }

async function registerFail() {
  const l = await getLockout();
  l.fails += 1;
  if (l.fails >= MAX_FREE_TRIES) {
    // 30 s, 60 s, 2 min, 4 min… até 15 min
    l.until = Date.now() + Math.min(15 * 60000, 30000 * 2 ** (l.fails - MAX_FREE_TRIES));
  }
  await DB.put('settings', l);
  return l;
}

async function clearFails() { await DB.put('settings', { key: 'lockout', fails: 0, until: 0 }); }

/* ----------------------- Ecrã de bloqueio ----------------------- */
const ICON_BACKSPACE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z"/><path d="M17 9.5l-5 5M12 9.5l5 5"/></svg>';
/** Tapa tudo até ao PIN. O que estava aberto fica por baixo, como o deixaste: um formulário a meio não se perde. */
export function showLockScreen() {
  if (document.getElementById('lockScreen')) return;
  document.body.classList.add('locked');
  const len = pinLength();
  const first = ((STATE.profile && STATE.profile.name) || '').trim().split(/\s+/)[0];
  const overlay = el(`
    <div class="lock-screen" id="lockScreen" role="dialog" aria-modal="true" aria-label="Nubolso bloqueado" tabindex="-1">
      <div class="lock-screen__inner">
        ${brandMarkHtml('brand-mark--sm')}
        <h1 class="display">${first ? `Olá, ${escapeHtml(first)}` : 'Nubolso'}</h1>
        <p class="lock-screen__sub" id="lockSub">Escreve o teu código</p>
        <div class="lock-dots" id="lockDots" aria-hidden="true">${'<span></span>'.repeat(len)}</div>
        <p class="lock-screen__error" id="lockError" role="alert">${iconOver}Não é este o código. Tenta outra vez.</p>
        <div class="keypad" id="lockKeypad">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-key="${n}">${n}</button>`).join('')}
          <span></span>
          <button type="button" data-key="0">0</button>
          <button type="button" data-key="back" aria-label="Apagar">${ICON_BACKSPACE}</button>
        </div>
      </div>
    </div>
  `);
  document.body.appendChild(overlay);
  const release = trapFocus(overlay);

  let entered = '';
  let locked = false; // demasiadas tentativas: nem o toque nem o teclado contam até passar o tempo
  let timer = null;
  const dots = qsa('#lockDots span', overlay);
  const errorEl = qs('#lockError', overlay);
  const subEl = qs('#lockSub', overlay);
  const inner = qs('.lock-screen__inner', overlay);
  const keypad = qs('#lockKeypad', overlay);

  const updateDots = () => dots.forEach((d, i) => d.classList.toggle('filled', i < entered.length));
  const setLocked = (v) => { locked = v; keypad.classList.toggle('is-off', v); qsa('button', keypad).forEach((b) => { b.disabled = v; }); };

  async function refreshLockout() {
    const l = await getLockout();
    const left = Math.ceil((l.until - Date.now()) / 1000);
    clearInterval(timer);
    if (left > 0) {
      setLocked(true);
      const tick = () => {
        const s = Math.ceil((l.until - Date.now()) / 1000);
        if (s <= 0) { clearInterval(timer); setLocked(false); subEl.classList.remove('is-wait'); subEl.textContent = 'Escreve o teu código'; return; }
        subEl.classList.add('is-wait');
        subEl.innerHTML = `${iconAlert}Muitas tentativas. Espera ${s >= 60 ? Math.ceil(s / 60) + ' min' : s + ' s'}.`;
      };
      tick();
      timer = setInterval(tick, 1000);
    }
  }
  refreshLockout();

  async function attempt() {
    const hash = await hashPin(entered, STATE.security.pinSalt);
    if (hash === STATE.security.pinHash) {
      clearInterval(timer);
      await clearFails();
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      document.body.classList.remove('locked');
      release();
      const next = onUnlock;
      onUnlock = [];
      next.forEach((fn) => fn());
    } else {
      const l = await registerFail();
      errorEl.style.visibility = 'visible';
      inner.classList.add('shake');
      setTimeout(() => inner.classList.remove('shake'), 320);
      entered = '';
      updateDots();
      if (l.until > Date.now()) refreshLockout();
    }
  }

  const press = (key) => {
    if (locked) return;
    errorEl.style.visibility = 'hidden';
    if (key === 'back') { entered = entered.slice(0, -1); updateDots(); return; }
    if (entered.length >= len) return;
    entered += key;
    updateDots();
    if (entered.length === len) setTimeout(() => attempt().catch((err) => {
      // A base de dados falhou a meio: volta a pedir o PIN, em vez de ficar preso.
      reportProblem(err);
      entered = '';
      updateDots();
    }), 140); else announce(`${entered.length} de ${len}`);
  };
  keypad.addEventListener('click', (e) => { const btn = e.target.closest('button[data-key]'); if (btn) press(btn.dataset.key); });
  // No computador, o PIN escreve-se no teclado.
  const onKey = (e) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('back'); };
  document.addEventListener('keydown', onKey);
}
