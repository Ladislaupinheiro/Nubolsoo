// A versão para publicar, em site/: o mesmo app com o JS num só ficheiro e o CSS noutro. Um telemóvel modesto abre-o em
// metade do tempo (são 3 ficheiros para ir buscar em vez de 160). O código do repo continua a correr tal como está.
// Uso: npm run site [-- pasta]
import fs from 'node:fs';
import path from 'node:path';
import { build as bundle } from 'esbuild';
import { ROOT } from '../tests/lib/files.mjs';
import { build as sw } from './sw.mjs';

const OUT = path.resolve(ROOT, process.argv[2] || 'site'), out = (f) => path.join(OUT, f);
fs.rmSync(out('css'), { recursive: true, force: true });
fs.rmSync(out('js'), { recursive: true, force: true });
fs.mkdirSync(out('css'), { recursive: true });
['fonts', 'icons', 'manifest.json'].forEach((f) => fs.cpSync(path.join(ROOT, f), out(f), { recursive: true }));

const common = { bundle: true, minify: true, charset: 'utf8', logLevel: 'warning' };
await bundle({ ...common, entryPoints: [path.join(ROOT, 'js/app/main.js')], format: 'esm', target: 'es2020', outfile: out('js/app/main.js') });

// As folhas de estilo pela ordem em que o index.html as pede, na primeira delas.
const LINK = / *<link rel="stylesheet" href="\.\/css\/([\w-]+\.css)">\n/g;
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/\r\n/g, '\n'), sheets = [...html.matchAll(LINK)].map((m) => m[1]);
if (sheets.length !== fs.readdirSync(path.join(ROOT, 'css')).length) throw new Error('Há CSS que o index.html não pede');
await bundle({ ...common, stdin: { contents: sheets.map((f) => `@import './${f}';`).join('\n'), resolveDir: path.join(ROOT, 'css'), loader: 'css' }, external: ['*.woff2'], outfile: out('css/app.css') });
let first = true;
fs.writeFileSync(out('index.html'), html.replace(LINK, (link) => { const keep = first; first = false; return keep ? link.replace(/css\/[\w-]+\.css/, 'css/app.css') : ''; }));
fs.writeFileSync(out('sw.js'), sw(OUT));
console.log('site pronto em ' + OUT);
