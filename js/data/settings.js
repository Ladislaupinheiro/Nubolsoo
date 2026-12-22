/* =========================================================
   data/settings.js — Gravar as definições: o perfil, o código, as boas-vindas.
   ========================================================= */

import { STATE } from '../core/state.js';
import { DB } from './db.js';
import { save } from './save.js';

/** O nome e a foto. */
export async function saveProfile(profile) {
  const record = { key: 'profile', ...profile };
  await DB.put('settings', record);
  STATE.profile = record;
}

/** O código e quando volta a ser pedido (null: desliga). */
export async function saveSecurity(change) {
  const record = change && { ...STATE.security, key: 'security', ...change };
  if (record) await DB.put('settings', record); else await DB.delete('settings', 'security');
  STATE.security = record;
}

/** As tentativas erradas do código, para o atraso continuar a contar depois de recarregar. */
export const getLockout = async () => (await DB.get('settings', 'lockout')) || { key: 'lockout', fails: 0, until: 0 };
export const saveLockout = (fails = 0, until = 0) => DB.put('settings', { key: 'lockout', fails, until });

const ONBOARDING = 'onboarding';
/** As boas-vindas já foram feitas? */
export async function onboardingDone() {
  const s = await DB.get('settings', ONBOARDING);
  return !!(s && s.done);
}

/** O fim das boas-vindas: o nome (se o disseste), as contas, e fica escrito que já foram feitas. */
export const finishOnboarding = (name, accounts) => save([
  ...(name ? [['put', 'settings', { ...(STATE.profile || {}), key: 'profile', name, photo: STATE.profile ? STATE.profile.photo || null : null }]] : []),
  ...accounts.map((a) => ['put', 'accounts', a]),
  ['put', 'settings', { key: ONBOARDING, done: true, at: Date.now() }]
]);

/** Apaga tudo deste telemóvel. */
export const clearAll = () => DB.clearAll();
