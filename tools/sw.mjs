// Mantém certos o sw.js (a lista dos ficheiros do app e a versão, tirada do conteúdo deles) e a lista de módulos do index.html.
// Uso: npm run sw (atualiza) · node tools/sw.mjs --check (só diz se está atualizado)
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { files, read, ROOT } from '../tests/lib/files.mjs';

const FIXED = ['index.html', 'manifest.json'];
export const shell = () => [...FIXED, ...['css', 'fonts', 'js', 'icons'].flatMap((d) => files(d))];

/** O index.html como devia estar: com os módulos que o app importa, a partir do main.js. */
export function page() {
  const seen = new Set(['js/app/main.js']);
  for (const f of seen) for (const m of read(f).matchAll(/^(?:import|export)[^;'"]*?(?:from )?'(\.[^']+)'/gm)) seen.add(path.posix.join(path.posix.dirname(f), m[1]));
  return read('index.html').replace(/\r\n/g, '\n').replace(/(<!-- preload:.*-->\n)[\s\S]*?( *<!-- \/preload -->)/, (_, a, b) => a + [...seen].map((f) => `  <link rel="modulepreload" href="./${f}">\n`).join('') + b);
}

/** O sw.js como devia estar. */
export function build() {
  const list = shell();
  const sw = read('sw.js').replace(/\r\n/g, '\n');
  const text = /\.(html|json|css|js|svg)$/;
  const hash = createHash('sha256');
  const body = sw.replace(/const CACHE_NAME = .*;/, '').replace(/const APP_SHELL = \[[\s\S]*?\];/, '');
  hash.update(body);
  list.forEach((f) => { hash.update(f); hash.update(text.test(f) ? read(f).replace(/\r\n/g, '\n') : fs.readFileSync(ROOT + f)); });
  const lines = ['./', ...list.map((f) => './' + f)].map((f) => `  '${f}'`).join(',\n');
  return sw.replace(/const CACHE_NAME = .*;/, `const CACHE_NAME = PREFIX + 'v-${hash.digest('hex').slice(0, 12)}';`)
    .replace(/const APP_SHELL = \[[\s\S]*?\];/, `const APP_SHELL = [\n${lines}\n];`);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const html = page(), old = html !== read('index.html').replace(/\r\n/g, '\n');
  if (old && !process.argv.includes('--check')) fs.writeFileSync(ROOT + 'index.html', html);
  const next = build(), same = !old && next === read('sw.js').replace(/\r\n/g, '\n');
  if (process.argv.includes('--check')) { console.log(same ? 'sw.js atualizado' : 'sw.js desatualizado: corre "npm run sw"'); process.exitCode = same ? 0 : 1; } else if (!same) { fs.writeFileSync(ROOT + 'sw.js', next); console.log('sw.js atualizado'); }
}
