// A forma do projeto: ficheiros em falta, camadas trocadas, círculos, ações sem dono, código ou estilos sem uso.
import { build, page } from '../../tools/sw.mjs';
import { cycles, files, imports, read } from '../lib/files.mjs';
import { end, ok } from '../lib/report.mjs';

const js = files('js', '.js'), graph = imports();
const src = new Map([...js, 'index.html'].map((f) => [f, read(f)]));
const word = (n) => new RegExp(`(?<![\\w-])${n.replace(/[$-]/g, '\\$&')}(?![\\w-])`);
const links = [...graph].flatMap(([from, to]) => to.map((t) => ({ from, to: t, text: `${from} → ${t}` })));
const wrong = (bad) => links.filter(bad).map((l) => l.text);

const missing = wrong((l) => !src.has(l.to));
ok('todos os ficheiros importados existem', !missing.length, missing);
ok('sw.js com a lista e a versão certas (npm run sw)', build() === read('sw.js').replace(/\r\n/g, '\n'));

ok('index.html pede de uma vez todos os módulos (npm run sw)', page() === read('index.html').replace(/\r\n/g, '\n'));

/* ---- Camadas: o que cada pasta pode importar ---- */
const MAY = { core: ['core'], data: ['core', 'data'], shared: ['core', 'shared'], features: ['core', 'data', 'shared', 'features'], app: ['core', 'data', 'shared', 'features', 'app'] };
const layer = (f) => f.split('/')[1], area = (f) => (layer(f) === 'features' ? f.split('/')[2] : '');
const lost = js.filter((f) => !MAY[layer(f)]);
ok('cada ficheiro está numa camada', !lost.length, lost);
const up = wrong((l) => !(MAY[layer(l.from)] || []).includes(layer(l.to)));
ok('as camadas só importam para baixo', !up.length, up);
const inside = wrong((l) => area(l.to) && area(l.to) !== area(l.from) && !l.to.endsWith('/index.js'));
ok('uma funcionalidade só usa outra pela porta dela (index.js)', !inside.length, inside);
const store = wrong((l) => l.to === 'js/data/db.js' && layer(l.from) !== 'data');
ok('só data/ fala com a base de dados', !store.length, store);
const rounds = cycles(graph);
ok('nenhum ficheiro se importa em círculo', !rounds.length, rounds);
const screenInCore = js.filter((f) => ['core', 'data'].includes(layer(f)) && /\bdocument\.|innerHTML|\bshowToast\b/.test(read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
ok('core/ e data/ não mexem no ecrã', !screenInCore.length, screenInCore);

/* ---- Tamanho: um ficheiro lê-se de uma vez ---- */
const big = js.map((f) => [f, src.get(f).split('\n').length]).filter(([, n]) => n > 600).map((x) => x.join(': '));
ok('nenhum ficheiro com mais de 600 linhas', !big.length, big);

/* ---- Ações: cada data-action tem quem a trate, e uma só vez ---- */
const all = [...src.values()].join('\n');
const used = new Set([...all.matchAll(/data-action="([a-z][a-z-]*)"/g)].map((m) => m[1]));
const maps = js.filter((f) => /\/(actions|index)\.js$/.test(f) && layer(f) !== 'core');
const handled = maps.flatMap((f) => [...src.get(f).matchAll(/^ {2,4}'?([a-z][a-z-]*)'?(?:: |,?$|\()/gm)].map((m) => m[1]));
ok('cada data-action tem uma ação', used.size > 50 && [...used].every((a) => handled.includes(a)), [...used].filter((a) => !handled.includes(a)));
// Uma ação com o mesmo nome em duas funcionalidades: a segunda apagava a primeira sem aviso.
const names = maps.flatMap((f) => {
  const map = src.get(f).match(/^export const actions = \{\n([\s\S]*?)^\};|^ {2}actions: \{\n([\s\S]*?)^ {2}\}/m);
  return map ? [...(map[1] || map[2]).matchAll(map[1] ? /^ {2}'?([a-z][\w-]*)'?(?=: |,?$|\()/gm : /^ {4}'?([a-z][\w-]*)'?(?=: |,?$|\()/gm)].map((m) => m[1]) : [];
});
const twice = names.filter((n, i) => names.indexOf(n) !== i);
ok('nenhuma ação com o mesmo nome em duas funcionalidades', names.length > 100 && !twice.length, twice.length ? twice : [names.length + ' ações']);

/* ---- Sem uso ---- */
const dead = js.flatMap((f) => [...src.get(f).matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+(\w+)/g)].map((m) => m[1])
  .filter((n) => ![...src].some(([g, s]) => g !== f && word(n).test(s)) && src.get(f).match(new RegExp(word(n), 'g')).length < 2).map((n) => `${f}: ${n}`));
ok('nenhuma função exportada sem uso', !dead.length, dead);
// Classes que o código nunca escreve. As que se montam por partes (sv-hero--${pilar}) reconhecem-se pelo início.
const parts = [...new Set([...all.matchAll(/([a-z][\w-]*-)\$\{/g)].map((m) => m[1]))];
const classes = new Set(files('css', '.css').flatMap((f) => [...read(f).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@]+)\{/g)].flatMap((m) => [...m[1].matchAll(/\.([A-Za-z_][\w-]*)/g)].map((c) => c[1]))));
const loose = [...classes].filter((c) => !word(c).test(all) && !parts.some((p) => c.startsWith(p)));
ok('nenhuma classe de CSS sem uso', !loose.length, loose);
end();
