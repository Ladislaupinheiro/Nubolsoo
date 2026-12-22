// O texto do app: sem formas de género, culpa nem palavras fora do glossário.
import { files as list, read } from '../lib/files.mjs';
import { end, log, ok } from '../lib/report.mjs';

const RULES = [
  ['género', /(?<=\s|^)[a-zà-ú]{3,}[oe]s?\((?:a|as)\)|\b[a-zà-ú]+o\/a\b|\b(?:[Bb]em-vind[oa]s?|[Oo]brigad[oa]|[Pp]rotegid[oa]|[Pp]reparad[oa]|[Cc]onvencid[oa]|[Ss]urpreendid[oa])\b/g],
  ['culpa', /\b(?:Passaste|passaste|errad[oa]s?|Errad[oa]|Atenção|Cuidado|falhaste|Falhaste|esqueceste|Esqueceste)\b/g],
  ['eliminar', /\b(?:Eliminar|eliminar|eliminad[oa]s?|Eliminad[oa])\b/g],
  ['glossário: o app', /\b(?:[Aa]|[Nn]a|[Dd]a|[Pp]ela|[Àà]) app\b/g],
  ['glossário: movimento', /\b(?:[Ll]ançamentos?|[Tt]ransaç(?:ão|ões))\b/g],
  ['glossário: aplicação', /\b(?:[Cc]ofres?|[Pp]otes?)\b/g],
  ['glossário: entrada/saída', /\b(?:Despesas?(?! financeiras)|Receitas?|despesas?|receitas?)\b/g], // "Despesas financeiras": nome da taxonomia aprovada
  ['glossário: reserva', /[Ff]undo de emergência/g],
  ['glossário: movimento (registo)', /\b[Rr]egistos?\b/g],
  ['vago', /Indica um valor válido|Valor inválido|Erro\b|Ocorreu um erro/g],
];
const files = [...list('js', '.js'), 'index.html', 'manifest.json'];
const out = [];
for (const f of files) {
  let s = read(f);
  if (/\.(js|html)$/.test(f)) s = s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  if (f.endsWith('.html')) s = s.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
  s.split('\n').forEach((line, i) => {
    if (/^\s*\[\//.test(line)) return; // listas de expressões regulares (código, não texto)
    for (const [name, re] of RULES) {
      re.lastIndex = 0; let m;
      while ((m = re.exec(line))) { out.push(`${name} :: ${f}:${i + 1} :: «${m[0]}» :: ${line.trim().slice(0, 140)}`); }
    }
  });
}
out.forEach(log);
ok('texto dentro do glossário', !out.length, out.length + ' por corrigir');
end();
