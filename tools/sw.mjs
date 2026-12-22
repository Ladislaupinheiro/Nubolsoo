// Mantém o sw.js certo: a lista dos ficheiros do app e a versão, tirada do conteúdo deles.
// Uso: npm run sw (atualiza) · node tools/sw.mjs --check (só diz se está atualizado)
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { files, read, ROOT } from '../tests/lib/files.mjs';

const FIXED = ['index.html', 'manifest.json'];
export const shell = (root = ROOT) => [...FIXED, ...['css', 'fonts', 'js', 'icons'].flatMap((d) => files(d, '', root))];

/** O sw.js como devia estar (`root`: outra pasta com o app, ver tools/site.mjs). */
export function build(root = ROOT) {
  const list = shell(root);
  const sw = read('sw.js').replace(/\r\n/g, '\n');
  const text = /\.(html|json|css|js|svg)$/;
  const hash = createHash('sha256');
  const body = sw.replace(/const CACHE_NAME = .*;/, '').replace(/const APP_SHELL = \[[\s\S]*?\];/, '');
  hash.update(body);
  list.forEach((f) => { hash.update(f); hash.update(text.test(f) ? read(f, root).replace(/\r\n/g, '\n') : fs.readFileSync(path.join(root, f))); });
  const lines = ['./', ...list.map((f) => './' + f)].map((f) => `  '${f}'`).join(',\n');
  return sw.replace(/const CACHE_NAME = .*;/, `const CACHE_NAME = PREFIX + 'v-${hash.digest('hex').slice(0, 12)}';`)
    .replace(/const APP_SHELL = \[[\s\S]*?\];/, `const APP_SHELL = [\n${lines}\n];`);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const next = build(), same = next === read('sw.js').replace(/\r\n/g, '\n');
  if (process.argv.includes('--check')) { console.log(same ? 'sw.js atualizado' : 'sw.js desatualizado: corre "npm run sw"'); process.exitCode = same ? 0 : 1; } else if (!same) { fs.writeFileSync(ROOT + 'sw.js', next); console.log('sw.js atualizado'); }
}
