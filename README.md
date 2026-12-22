# Nubolso

App de finanças pessoais em kwanzas, feito para o telemóvel: o que entra, o que sai, o que guardas e o dinheiro com as pessoas. Instala-se no ecrã principal e funciona sem internet.

**Os dados ficam só no telemóvel** (IndexedDB). Não há servidor, conta nem estatísticas, e por isso também não há chaves nem variáveis de ambiente. A única proteção contra perda é a cópia de segurança (Ajustes › Os teus dados).

É JavaScript puro, sem framework: o código corre tal como está no repo. Ao publicar, `npm run site` junta o JS num ficheiro e o CSS noutro, para abrir mais depressa num telemóvel modesto.

## Correr

Precisa de Node 26 ou mais recente.

```
npm install
npm start        # abre o endereço que aparece, com a janela à largura de um telemóvel
```

## Estrutura

```
js/
  core/       contas e regras; não mexe no ecrã nem grava
  data/       a única parte que lê e grava (IndexedDB), cópia de segurança incluída
  shared/     peças comuns: folhas, formulários, gráficos, textos, ícones
  features/   uma pasta por área: inicio, movimentos, analises, recorrentes, futuro,
              pessoas, ajustes, copia, boas-vindas, bloqueio, atualizar
  app/        arranque, moradas, cabeçalho, barra de baixo e toques
css/          app.css (cores e peças comuns) e um ficheiro por área
tests/        static, unit, integration, perf e browser
tools/        servidor local, lista do sw.js e versão para publicar
```

Regras, que `tests/static/estrutura.mjs` faz cumprir:

- Cada camada só importa para baixo: `app → features → data → core`; `shared` só usa `core`.
- Uma área só usa outra pelo `index.js` dela.
- Só `data/` fala com a base de dados. Tudo o que pertence ao mesmo gesto vai numa só gravação (`save(ops)`): ou fica tudo, ou nada.
- Sem importações em círculo, sem código nem estilos sem uso, sem ficheiros com mais de 600 linhas.

## Acrescentar uma área

1. Cria `js/features/<area>/` com um `index.js` que exporta `{ screens, actions }` (o formato está explicado em `js/app/features.js`).
2. Junta-a à lista em `js/app/features.js`. Um botão com `data-action="nome"` corre a ação `nome` da área.
3. As contas vão para `core/` e as gravações para `data/`, com testes.
4. `npm run sw`, para o novo ficheiro também abrir sem internet.

## Mudar a forma dos dados

Há dados reais em uso. Uma mudança ao que se guarda precisa de um passo novo em `js/core/migrate.js`, com teste em `tests/integration/migrar.mjs`, e nunca pode perder nada. Para o experimentar com uma cópia tua, só na tua máquina: `COPIA=<ficheiro> node tests/integration/migrar.mjs`.

**O repo é público:** cópias de segurança e dados reais nunca entram aqui. Os testes usam dados inventados.

## Testar

| Comando | O que faz |
|---|---|
| `npm run lint` | regras do código |
| `npm run test:rapido` | estrutura, textos, contas, gravações, migração, ecrãs, falhas e rapidez, sem browser (é o que corre no GitHub) |
| `npm test` | tudo, incluindo o app num Chrome a sério |
| `npm run retrato` | aceita os ecrãs como estão agora, depois de uma mudança de propósito |

Um teste sozinho: `node tests/run.mjs <parte do nome>`.

## Rapidez

O app tem de correr bem em telemóveis modestos, cerca de 10 vezes mais lentos do que um PC.

- Nunca percorras todos os movimentos por cada dia, conta ou linha: usa os índices que já existem (`txForMonth`, `inMonth`, `balanceOn`) ou guarda a conta com `core/memo.js`.
- Quem grava troca a lista no `STATE`; nunca muda um registo que já lá está. É disso que as contas guardadas dependem.
- `node tests/perf/medir.mjs 20000 --funcoes` mostra onde o tempo se gasta, ecrã a ecrã.
- `node tests/browser/fluidez.mjs 3000 6` mede num Chrome 6 vezes mais lento: abrir, mudar de ecrã, gravar e deslizar.
- Numa lista comprida, o que está fora do ecrã não se desenha (`content-visibility`, ver `.mv-day`).

## Publicar

O GitHub publica o ramo `main`, e só se os testes passarem. Precisa, uma vez, de Settings › Pages › Source › GitHub Actions. Antes: `npm run sw` (atualiza as listas de ficheiros e a versão; por ela os telemóveis descobrem que há uma nova e mostram o aviso, com "Atualizar" e "Depois"), `npm run lint` e `npm test`.

Para voltar atrás, `git revert` do commit e novo push: a versão muda e os telemóveis recebem a anterior. Se a versão a retirar mudou a forma dos dados, não basta voltar atrás: corrige-se para a frente.
