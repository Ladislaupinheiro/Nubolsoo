/* =========================================================
   app/features.js — As funcionalidades do app. Uma nova é uma pasta em features/ com um index.js e uma linha aqui.
   Cada uma expõe:
     screens — { id: { title, render(main), detail?(), route?(partes), top?(), fab?() } }; o id é a morada (#/id)
       detail — o que está aberto por cima da lista (diz se o ecrã entra como detalhe); route — lê o resto da morada
       top    — o cabeçalho: { title, plain?, kicker?, back?, actions?, home?, wire? } (ver topbar.js)
       fab    — o + do ecrã: { action, label, data? }, ou null
     actions — { nome: (botão) => … }: o que faz cada data-action
   ========================================================= */

import { ajustes } from '../features/ajustes/index.js';
import { analises } from '../features/analises/index.js';
import { atualizar } from '../features/atualizar/index.js';
import { bloqueio } from '../features/bloqueio/index.js';
import { boasVindas } from '../features/boas-vindas/index.js';
import { copia } from '../features/copia/index.js';
import { futuro } from '../features/futuro/index.js';
import { inicio } from '../features/inicio/index.js';
import { movimentos } from '../features/movimentos/index.js';
import { pessoas } from '../features/pessoas/index.js';
import { recorrentes } from '../features/recorrentes/index.js';

const FEATURES = [inicio, movimentos, analises, recorrentes, futuro, pessoas, ajustes, copia, boasVindas, bloqueio, atualizar];

/** Todos os ecrãs, pela morada. */
export const SCREENS = Object.assign({}, ...FEATURES.map((f) => f.screens));
/** Todas as ações, pelo nome. */
export const ACTIONS = Object.assign({}, ...FEATURES.map((f) => f.actions));
