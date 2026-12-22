// Os ficheiros do app, para os testes que leem o código.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './chrome.mjs';

export { ROOT };
export const read = (rel, root = ROOT) => fs.readFileSync(path.join(root, rel), 'utf8');
/** Todos os ficheiros de uma pasta (caminhos desde a raiz, com "/"). */
export function files(dir, ext = '', root = ROOT) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true, recursive: true })
    .filter((f) => f.isFile() && f.name.endsWith(ext))
    .map((f) => path.relative(root, path.join(f.parentPath, f.name)).split(path.sep).join('/')).sort();
}
/** O que cada módulo importa: Map(ficheiro → [ficheiros]). */
export function imports() {
  return new Map(files('js', '.js').map((f) => [f, [...read(f).matchAll(/(?:from|import)\s*\(?\s*'(\.[^']+)'/g)].map((m) => path.posix.join(path.posix.dirname(f), m[1]))]));
}
/** Grupos de módulos que se importam em círculo. */
export function cycles(graph) {
  const index = new Map(), low = new Map(), on = new Set(), stack = [], out = [];
  let i = 0;
  const visit = (v) => {
    index.set(v, i); low.set(v, i++); stack.push(v); on.add(v);
    for (const w of graph.get(v) || []) {
      if (!index.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); } else if (on.has(w)) low.set(v, Math.min(low.get(v), index.get(w)));
    }
    if (low.get(v) !== index.get(v)) return;
    const group = [];
    let w;
    do { w = stack.pop(); on.delete(w); group.push(w); } while (w !== v);
    if (group.length > 1) out.push(group.sort());
  };
  for (const v of graph.keys()) if (!index.has(v)) visit(v);
  return out;
}
