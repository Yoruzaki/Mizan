/* Offline smoke test. Does not transmit pilot credentials outside loopback. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const domain = process.argv[2] || 'pilot.invalid';
const port = Number(process.argv[3] || 3186);
if (![3186, 3187].includes(port)) throw Error('Unexpected pilot port');
const origin = 'https://' + domain;
function call(route, expected, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1', port, path: route, method: body ? 'POST' : 'GET',
      headers: {
        Host: domain, Origin: origin, 'X-Forwarded-Proto': 'https',
        'X-Legal-Client': '1', 'Content-Type': 'application/json', ...headers,
      },
    }, res => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', part => text += part);
      res.on('end', () => {
        if (res.statusCode !== expected) return reject(new Error(route + ': unexpected status ' + res.statusCode));
        resolve({ text, headers: res.headers });
      });
    });
    req.setTimeout(10000, () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end(body ? JSON.stringify(body) : undefined);
  });
}
async function run() {
  const html = (await call('/', 200)).text;
  assert(html.includes('Plateforme de l’avocat'));
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)];
  assert(assets.length >= 2);
  for (const [, asset] of assets) await call(asset, 200);
  await call('/clerk/overview', 200);
  await call('/admin/overview', 200);
  await call('/docs', 404);
  await call('/', 308, null, {'X-Forwarded-Proto':'http'});
  await call('/api/v1/health', 403, null, {'X-Forwarded-Proto':'http'});
  await call('/api/v1/health', 403, null, {Host:'wrong.invalid'});
  await call('/api/v1/health', 403, null, {Origin:'https://wrong.invalid'});
  assert(JSON.parse((await call('/api/v1/health', 200)).text).ok);
  assert.equal(JSON.parse((await call('/api/v1/auth/login-options', 200)).text).demoAdminUntil, null);
  for (const url of ['requests', 'requests/me','users','audit-logs','auth/me']) {
    await call('/api/v1/' + url, 401);
  }
  console.log('Web assets, routing, HTTPS, origin checks, private data and login settings passed.');
  if (!process.argv.includes('--initial')) return;
  const accounts = JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA,'MizanPilot','accounts.local'),'utf8'));
  function login(username, mobile, code = 201) {
    const {temporary} = accounts.find(a => a.username === username);
    return call('/api/v1/auth/login', code, {username,password:temporary,mobile});
  }
  await login('admin',false,401);
  const clerk = await login('clerk1', false);
  const cookies = clerk.headers['set-cookie'];
  assert(cookies.length === 2 && cookies.every(c => /HttpOnly/.test(c) && /Secure/.test(c)));
  assert(JSON.parse(clerk.text).user.mustChangePassword);
  await call('/api/v1/auth/logout',201,{}, {Cookie:cookies.map(c=>c.split(';')[0]).join('; ')});
  const lawyer = JSON.parse((await login('lawyer1', true)).text);
  assert(lawyer.user.mustChangePassword && lawyer.access);
  const auth = {Authorization: 'Bearer ' + lawyer.access};
  await call('/api/v1/requests/me',403,null,auth);
  await call('/api/v1/auth/logout',201,{},auth);
  await call('/api/v1/auth/me',401,null,auth);
  console.log('Initial clerk and mobile logins, forced password change, logout and administrator OTP requirement passed.');
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
