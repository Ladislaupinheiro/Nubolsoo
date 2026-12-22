/* =========================================================
   shared/form.js — Guardar sem surpresas, num só sítio para todas as folhas e ações:
   • enquanto grava, o formulário não se envia outra vez (nem depois, já com a folha a fechar): nada fica a dobrar;
   • se a gravação falhar, diz-se sempre e a folha fica aberta, com tudo o que foi escrito.
   ========================================================= */

import { WRITES } from '../core/state.js';
import { reportProblem } from './dom.js';
import { closeSheet } from './sheet.js';
import { showToast } from './toast.js';

/** Corre `fn` (que grava) e trata a falha. Devolve true se correu tudo bem. */
export async function saving(fn) {
  const before = WRITES.done;
  try {
    await fn();
    return true;
  } catch (err) {
    reportProblem(err);
    if (WRITES.done > before) {
      // Gravou e só falhou a seguir (a ler ou a desenhar): repetir criava um segundo registo.
      closeSheet();
      showToast('Ficou guardado. Se não aparecer, fecha e abre o Nubolso.', 'warn');
    } else {
      showToast(!err || !err.fromDB ? 'Algo falhou. Tenta outra vez.'
        : err.name === 'QuotaExceededError' ? 'Não ficou guardado: o telemóvel está sem espaço.' : 'Não ficou guardado. Tenta outra vez.', 'warn');
    }
    return false;
  }
}

/** O mesmo para um botão que grava: enquanto corre, tocar outra vez não faz nada. */
export function onTap(button, fn) {
  let busy = false;
  button.addEventListener('click', async () => {
    if (busy || button.closest('.is-closing')) return;
    busy = true;
    try { await saving(fn); } finally { busy = false; }
  });
}

/** Liga o envio de um formulário a `save(form)`. Voltar cedo (ex.: falta o valor) deixa-o pronto a enviar outra vez. */
export function onSubmit(form, save) {
  let busy = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || !form.isConnected || form.closest('.is-closing')) return;
    busy = true;
    form.setAttribute('aria-busy', 'true');
    try { await saving(() => save(form)); } finally { busy = false; form.removeAttribute('aria-busy'); }
  });
}
