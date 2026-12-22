// O servidor e o Chrome dos testes. Cada teste tem o seu servidor, o seu perfil e as suas portas (escolhidas pelo
// sistema): podem correr vários ao mesmo tempo. O Chrome procura-se nos sítios habituais, ou em CHROME=<caminho>.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const FIXTURES = path.join(ROOT, 'tests/fixtures');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

/**
 * Serve o app (e os ficheiros de teste em /__nome). `ctl.patch(url, conteúdo)` pode mudar um ficheiro ao servir e
 * `ctl.down = true` simula ficar sem rede; `ctl.root` passa a servir outra versão do app. Devolve { base, close }.
 */
export async function serve(ctl = {}, port = 0, root = ROOT) {
  const server = http.createServer((req, res) => {
    if (ctl.down) { req.socket.destroy(); return; }
    const url = decodeURIComponent(req.url.split('?')[0]);
    const [dir, rel] = url.startsWith('/__') ? [FIXTURES, url.slice(3)] : [ctl.root || root, url === '/' ? 'index.html' : url];
    // Para os testes: tudo o que o app exporta, num só módulo (sem saberem em que ficheiro está cada coisa).
    if (url === '/__app.js') {
      const js = fs.readdirSync(path.join(root, 'js'), { recursive: true }).map((f) => f.split(path.sep).join('/')).filter((f) => f.endsWith('.js') && !f.startsWith('app/'));
      res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' });
      res.end(js.map((f) => `export * from '/js/${f}';`).join('\n'));
      return;
    }
    const file = path.join(dir, rel);
    if (!file.startsWith(path.normalize(dir))) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('não existe'); return; }
      const body = (ctl.patch && ctl.patch(url, data)) ?? data;
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(body);
    });
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

function chromePath() {
  const known = [
    process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
  ];
  const found = known.find((p) => p && fs.existsSync(p));
  if (!found) throw new Error('Não encontrei o Chrome: diz onde está com CHROME=<caminho>');
  return found;
}

const running = new Set();
process.on('exit', () => running.forEach((c) => c.kill()));

/** Abre um Chrome sem janela, com um perfil novo. Devolve { api, connect, quit }. */
export async function chrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nubolso-teste-'));
  const proc = spawn(chromePath(), ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  running.add(proc);
  const portFile = path.join(profile, 'DevToolsActivePort');
  let port = '';
  for (let i = 0; i < 120 && !port; i++) { await sleep(100); try { [port] = fs.readFileSync(portFile, 'utf8').split('\n'); } catch { /* ainda não abriu */ } }
  if (!port) throw new Error('O Chrome não abriu a tempo');
  const api = async (route, method = 'GET') => (await fetch(`http://127.0.0.1:${port}/json/${route}`, { method })).json();
  return {
    api,
    /** Liga-se a um separador (o primeiro, ou o que for dado). `on(método, params)` recebe os acontecimentos. */
    async connect(tab, on = () => {}) {
      let target = tab;
      for (let i = 0; i < 80 && !target; i++) { target = (await api('list')).find((t) => t.type === 'page'); if (!target) await sleep(100); }
      const ws = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise((r) => { ws.onopen = r; });
      let id = 0;
      const waiting = new Map();
      ws.onmessage = (m) => {
        const d = JSON.parse(m.data);
        if (d.id) { waiting.get(d.id)?.(d); waiting.delete(d.id); } else on(d.method, d.params);
      };
      const send = (method, params = {}) => new Promise((r) => { const i = ++id; waiting.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
      return { send, close: () => ws.close() };
    },
    async quit() {
      const gone = new Promise((r) => proc.once('exit', r));
      proc.kill();
      await Promise.race([gone, sleep(3000)]);
      running.delete(proc);
      for (let i = 0; i < 10; i++) { try { fs.rmSync(profile, { recursive: true, force: true }); return; } catch { await sleep(200); } }
    }
  };
}
