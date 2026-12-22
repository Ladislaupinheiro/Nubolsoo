// Para testar as contas e as gravações no Node, sem browser: o mínimo que os módulos pedem ao importar, e uma base de
// dados em memória.
import 'fake-indexeddb/auto';
import { files } from './files.mjs';

globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem: () => {} };

/** Tudo o que core/ e data/ exportam, num só objeto: os testes não sabem em que ficheiro está cada conta. */
export async function app() {
  const all = {};
  for (const f of [...files('js/core', '.js'), ...files('js/data', '.js')]) Object.assign(all, await import(new URL('../../' + f, import.meta.url).href));
  return all;
}
export { ok, end } from './report.mjs';
