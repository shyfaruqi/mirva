// Local-only review server. Run after npm run build:web. The response header
// blocks all off-origin traffic even if a mock endpoint isn't recognized.
const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http'),
  ts = require('typescript');
require.extensions['.ts'] = (m, file) =>
  m._compile(
    ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText,
    file,
  );
const core = (n) => require('../src/core/' + n + '.ts');
const day = core('dates').today();
const plan = core('household').sharedPlan(core('actions').rollForward(core('sample').sampleData(day), day));
const base = path.resolve('dist');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};
const host = '127.0.0.1:58249';
async function bootstrap(plan, scripts) {
  const q = new URLSearchParams(location.search),
    run = q.get('run'),
    device = q.get('device');
  const open = indexedDB.open.bind(indexedDB);
  indexedDB.open = (name, ...args) => open('invite-' + run + '-' + device + '-' + name, ...args);
  const normal = window.fetch.bind(window);
  window.fetch = async (url, init) => {
    if (typeof url !== 'string' || !url.startsWith('https://')) return normal(url, init);
    const u = new URL(url),
      ms = u.hostname !== 'www.googleapis.com',
      key = run + (ms ? 'M' : 'G');
    const p = u.pathname.replace(/^\/v1.0/, '');
    const ok = (o) => Response.json(o);
    const denied = () => new Response('', { status: 403 });
    const email = device + '@example.com';
    if (p === '/me/drive') return ok({ id: device, owner: { user: { displayName: email } } });
    if (p === '/drive/v3/about') return ok({ user: { permissionId: device, emailAddress: email } });
    const data = JSON.parse(localStorage.getItem(key) || '{"files":[],"access":{"owner@example.com":"write"}}');
    if (p === '/me/drive/root/children' || (p === '/drive/v3/files' && init.method === 'POST')) {
      if (device !== 'owner') return denied();
      data.id = crypto.randomUUID();
      data.files = [];
      data.access = { [email]: 'write' };
      localStorage.setItem(key, JSON.stringify(data));
      return ok({ id: data.id });
    }
    if (!data.access[email]) return denied();
    if (p.endsWith('/permissions') && !init.method) return ok({ value: [{ roles: [data.access[email]] }] });
    if (u.searchParams.get('fields') === 'capabilities(canAddChildren)')
      return ok({ capabilities: { canAddChildren: data.access[email] === 'write' } });
    if (p.endsWith('/invite') || p.endsWith('/permissions')) {
      if (device !== 'owner') return denied();
      const fields = JSON.parse(init.body);
      const to = ms ? fields.recipients[0].email : fields.emailAddress;
      data.access[to] = ms ? fields.roles[0] : fields.role === 'reader' ? 'read' : 'write';
      localStorage.setItem(key, JSON.stringify(data));
      localStorage.setItem(run + 'mail', JSON.stringify({ to, body: fields.message || u.searchParams.get('emailMessage') }));
      return ok(ms ? { value: [{ id: 'test' }] } : { id: 'test' });
    }
    if (p.endsWith('/children') || p === '/drive/v3/files') return ok(ms ? { value: data.files } : { files: data.files });
    if (p.endsWith('/content') || p.startsWith('/upload/')) {
      if (data.access[email] !== 'write') return denied();
      const parts = init.body.split('\r\n');
      const body = ms ? init.body : parts[7];
      const name = ms ? p.split('/').at(-2).slice(0, -1) : JSON.parse(parts[3]).name;
      const entry = { id: crypto.randomUUID(), name, body };
      data.files.push(entry);
      localStorage.setItem(key, JSON.stringify(data));
      return ok(entry);
    }
    const entry = data.files.find((f) => f.id === p.split('/').pop());
    if (!entry) return denied();
    if (ms && u.hostname !== 'test.invalid') return ok({ '@microsoft.graph.downloadUrl': 'https://test.invalid/' + entry.id });
    return new Response(entry.body);
  };
  if (device === 'owner')
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('keepwise', 1);
      req.onerror = () => reject(req.error);
      req.onupgradeneeded = () =>
        req.result
          .createObjectStore('plans')
          .put({ revision: 1, previous: null, body: JSON.stringify({ version: 2, active: 0, accounts: [plan] }) }, 1);
      req.onsuccess = () => {
        req.result.close();
        resolve();
      };
    });
  history.replaceState({}, '', '/share');
  for (const src of scripts) {
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.onload = resolve;
      s.onerror = reject;
      s.src = src;
      document.body.appendChild(s);
    });
  }
}
const landing =
  '<!doctype html><meta name="viewport" content="width=device-width"><title>Mirva · Family preview</title><style>body{margin:8vh auto;padding:20px;max-width:620px;background:#121313;color:white;font:17px/1.6 system-ui}a{padding:12px 18px;background:#83e4bc;color:#13241f;font-weight:600;display:inline-block;border-radius:10px;text-decoration:none}article{white-space:pre-wrap;overflow-wrap:anywhere;color:#83e4bc}small{color:#83e4bc}</style><small>MIRVA　/　LOCAL PREVIEW</small><h1>Invite your family</h1><p>These are simulated accounts with sample bills. No email or budget leaves this browser.</p><p>1. Create a household with either provider. Invite <b>family@example.com</b> and choose their access.</p><a target="_blank" id="owner">Open as owner ↗</a><h3>Family inbox</h3><article id="mail">Waiting for your invitation…</article><p>2. Copy the MV1 code above. Open the second account, choose Join with a code and paste it.</p><a target="_blank" id="family">Open as family ↗</a><p>Reload this page for a fresh test.</p><script>const run=crypto.randomUUID();for(const device of ["owner","family"])document.getElementById(device).href="/?run="+run+"&device="+device;window.onstorage=e=>{if(e.key===run+"mail"){const msg=JSON.parse(e.newValue);document.getElementById("mail").textContent="To "+msg.to+"\\n"+msg.body}}</script>';
http
  .createServer((req, res) => {
    try {
      if (req.headers.host !== host || req.method !== 'GET') throw Error();
      const u = new URL(req.url, 'http://' + host);
      const p = decodeURIComponent(u.pathname);
      const sandbox =
        p === '/' &&
        /^[0-9a-f-]{36}$/.test(u.searchParams.get('run')) &&
        ['owner', 'family'].includes(u.searchParams.get('device'));
      let file = path.resolve(base, '.' + p);
      if (!file.startsWith(base + path.sep) && file !== base) throw Error();
      if (!path.extname(file)) file = path.join(base, 'index.html');
      let body = fs.readFileSync(file);
      if (sandbox) {
        const scripts = [];
        body = body.toString().replace(/<script src="([^"]+)" defer><\/script>/g, (_, src) => {
          scripts.push(src);
          return '';
        });
        body = body.replace(
          '</body>',
          () =>
            '<script>(' +
            bootstrap.toString() +
            ')(' +
            JSON.stringify(plan) +
            ',' +
            JSON.stringify(scripts) +
            ').catch(e=>document.body.textContent=e.message)</script></body>',
        );
      } else if (file.endsWith('.html')) body = landing;
      else if (file.endsWith('.js') && body.includes('drive_auth')) {
        body = body
          .toString()
          .replace(/(\w+\.access=async function\([^)]*\)\{)(?=[^}]{0,400}drive_auth)/, '$1return {token:"simulation"};');
      }
      res.writeHead(200, {
        'Content-Type': types[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'self'; connect-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'",
      });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  })
  .listen(58249, '127.0.0.1', () => console.log('http://127.0.0.1:58249/'));
