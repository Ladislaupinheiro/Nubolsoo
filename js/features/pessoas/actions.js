/* =========================================================
   features/pessoas/actions.js — O que os botões de Pessoas fazem: kilapes, apoio e contactos.
   ========================================================= */

import { UI } from '../../core/state.js';
import { render } from '../../shared/navigate.js';
import { deletePerson, openPersonEditSheet } from './contact.js';
import { deleteKilapeEntry, openEntrySheet } from './entry.js';
import { openPerson } from './open.js';
import { openPersonMenu } from './person-page.js';
import { openRegisterSheet } from './register.js';
import { openRemindSheet } from './remind.js';
import { openForgiveSheet, openSettleSheet } from './settle.js';
import { openSupportSheet } from './summary.js';
import { openLoanTermsSheet } from './terms.js';

export const actions = {
  'pp-register': (t) => openRegisterSheet({ kind: t.dataset.kind, personId: t.dataset.personId }),
  'open-person': (t) => openPerson(t.dataset.id),
  'pp-settle': (t) => openSettleSheet(t.dataset.id, t.dataset.kind),
  'pp-forgive': (t) => openForgiveSheet(t.dataset.id),
  'pp-remind': (t) => openRemindSheet(t.dataset.id, 'remind'),
  'pp-statement': (t) => openRemindSheet(t.dataset.id, 'statement'),
  'loan-terms': (t) => openLoanTermsSheet(t.dataset.id),
  'edit-kilape-entry': (t) => openEntrySheet(t.dataset.id),
  'delete-kilape-entry': (t) => deleteKilapeEntry(t.dataset.id),
  'pp-new-person': () => openPersonEditSheet(),
  'pp-menu': (t) => openPersonMenu(t.dataset.id),
  'edit-person': (t) => openPersonEditSheet(t.dataset.id),
  'delete-person': (t) => deletePerson(t.dataset.id),
  'people-filter': (t) => { UI.peopleFilter = t.dataset.f; render(); },
  'person-show-all': () => { UI.personShowAll = true; render(); },
  'pp-support': () => openSupportSheet()
};
