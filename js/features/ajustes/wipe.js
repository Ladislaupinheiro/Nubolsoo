/* =========================================================
   features/ajustes/wipe.js — Apagar todos os dados: uma cópia primeiro, a palavra escrita e o dedo no botão.
   ========================================================= */

import { STATE } from '../../core/state.js';
import { clearAll } from '../../data/settings.js';
import { iconCheck, iconDownload } from '../../shared/icons.js';
import { askTypedConfirm } from '../../shared/sheet.js';
import { listText, plural } from '../../shared/text.js';
import { startOnboarding } from '../boas-vindas/index.js';
import { backupBadge, exportData, reloadAll } from '../copia/index.js';

export async function wipeAllData() {
  const { detail, extra } = wipeAsk();
  const sure = await askTypedConfirm('Apagar todos os dados?', 'APAGAR TUDO', 'Apagar', detail, { ...extra, run: exportData }, 'Manter os meus dados');
  if (!sure) return;
  await clearAll();
  await reloadAll();
  startOnboarding();
}

/**
 * O texto de "Apagar todos os dados?": o que sai deste telemóvel e, como 1.º passo,
 * a cópia, com há quanto tempo foi a última.
 */
function wipeAsk() {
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
