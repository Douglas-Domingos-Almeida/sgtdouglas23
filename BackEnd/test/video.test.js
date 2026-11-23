const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { validateVideo } = require('../video-validation');
const { MysqlStore } = require('../mysql-store');

const origin = 'http://127.0.0.1:5173';
const valid = { title: 'Vídeo', url: 'https://youtu.be/abcdefghijk', description: '' };
let child;
let base;

before(async () => {
  const listener = net.createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, [
    '--require', path.join(__dirname, '..', 'test-fixtures', 'video-server.js'),
    path.join(__dirname, '..', 'server.js')
  ], { env: { ...process.env, PORT: String(port), APP_ORIGIN: origin }, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
  let errors = '';
  child.stderr.on('data', (data) => { errors += data; });
  await Promise.race([
    once(child, 'message'),
    once(child, 'exit').then(() => { throw new Error(`A API de teste não iniciou: ${errors}`); })
  ]);
});

after(async () => {
  if (child && child.exitCode === null) {
    child.kill();
    await once(child, 'exit');
  }
});

test('valida links e dados do vídeo', () => {
  assert.equal(validateVideo({ ...valid, title: ' Vídeo ' }).title, 'Vídeo');
  assert.equal(validateVideo({ ...valid, url: 'https://cdn.example.com/a.mp4?token=1' }).url, 'https://cdn.example.com/a.mp4?token=1');
  assert.equal(validateVideo({ ...valid, url: 'https://youtube.com/shorts/abcdefghijk' }).url, 'https://youtube.com/shorts/abcdefghijk');
  for (const url of ['javascript:alert(1)', 'http://example.com/a.mp4', 'https://localhost/a.mp4',
    'https://127.0.0.1/a.mp4', 'https://youtube.com/watch?v=bad', 'https://example.com/a.html']) {
    assert.throws(() => validateVideo({ ...valid, url }));
  }
  assert.throws(() => validateVideo({ ...valid, id: 'forged' }));
  assert.throws(() => validateVideo({ ...valid, title: ' ' }));
});

test('armazena e recupera campos da coleção usando parâmetros SQL', async () => {
  const store = new MysqlStore({ host: '127.0.0.1', user: 'test', database: 'test' });
  const queries = [];
  store.pool.query = async (sql, values) => {
    queries.push({ sql, values });
    if (sql.startsWith('SELECT')) {
      return [[{ id: '1', id_type: 'string', ...valid, createdAt: '2026-01-01T00:00:00.000Z', extra_json: '{}' }]];
    }
    return [[]];
  };
  const result = await store.create('videos', { id: '1', ...valid, createdAt: '2026-01-01T00:00:00.000Z' });
  assert.equal(result.url, valid.url);
  assert.ok(queries[0].sql.includes('VALUES (?, ?, ?, ?, ?, ?, ?)'));
  assert.ok(queries[0].values.includes(valid.url));
  await store.close();
});

test('exige sessão e CSRF para salvar e publica os vídeos criados', async () => {
  const post = (headers = {}, body = valid) => fetch(`${base}/videos`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });

  assert.equal((await post()).status, 401);
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test', password: 'test' })
  });
  const csrf = (await login.json()).csrfToken;
  const cookie = login.headers.get('set-cookie').split(';', 1)[0];
  assert.equal((await post({ Cookie: cookie })).status, 403);
  const headers = { Cookie: cookie, 'X-CSRF-Token': csrf };
  assert.equal((await post(headers, { ...valid, url: 'javascript:alert(1)' })).status, 400);
  assert.equal((await post(headers)).status, 201);
  const videos = await (await fetch(`${base}/videos`)).json();
  assert.equal(videos.length, 1);
  assert.equal(videos[0].title, valid.title);
  assert.equal(videos[0].url, valid.url);
});

test('cadastro de membros exige administrador, CSRF e dados válidos', async () => {
  const member = { name: 'Pessoa de teste', birthDate: '01/02/2000', bra: 'BRA TESTE', state: 'SC' };
  const login = async (username) => {
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: 'test' })
    });
    const body = await response.json();
    return { Cookie: response.headers.get('set-cookie').split(';', 1)[0], 'X-CSRF-Token': body.csrfToken };
  };
  const post = (headers = {}, data = member) => fetch(`${base}/associados`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data)
  });
  assert.equal((await post()).status, 401);
  const memberHeaders = await login('test');
  assert.equal((await post(memberHeaders)).status, 403);
  const adminHeaders = await login('admin');
  assert.equal((await post({ Cookie: adminHeaders.Cookie })).status, 403);
  assert.equal((await post(adminHeaders, { ...member, birthDate: '31/02/2000' })).status, 400);
  assert.equal((await post(adminHeaders)).status, 201);
});

test('impede repetir o mesmo membro na sessão e libera após encerrá-la', async () => {
  const login = (username, password, cookie = '') => fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify({ username, password })
  });
  const first = await login('shared', 'first');
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  const cookie = first.headers.get('set-cookie').split(';', 1)[0];
  assert.equal(Object.hasOwn(firstBody, 'memberId'), false);
  const firstDuplicate = await login('shared', 'first', cookie);
  assert.equal(firstDuplicate.status, 409);
  assert.deepEqual(await firstDuplicate.json(), { message: 'Membro já cadastrado.' });
  assert.equal((await login('shared', 'first')).status, 200);

  const wrong = await login('shared', 'wrong', cookie);
  assert.equal(wrong.status, 401);
  const second = await login('shared', 'second', cookie);
  assert.equal(second.status, 200);
  const secondBody = await second.json();
  const secondCookie = second.headers.get('set-cookie').split(';', 1)[0];
  assert.notEqual(secondCookie, cookie);
  assert.notEqual(secondBody.csrfToken, firstBody.csrfToken);
  const previousSession = await fetch(`${base}/auth/session`, { headers: { Cookie: cookie } });
  assert.equal((await previousSession.json()).authenticated, false);
  assert.equal((await login('shared', 'first', cookie)).status, 401);

  const duplicate = await login('shared', 'first', secondCookie);
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), { message: 'Membro já cadastrado.' });
  const session = await fetch(`${base}/auth/session`, { headers: { Cookie: secondCookie } });
  assert.equal((await session.json()).authenticated, true);

  const logout = await fetch(`${base}/auth/logout`, {
    method: 'POST',
    headers: { Origin: origin, Cookie: secondCookie, 'X-CSRF-Token': secondBody.csrfToken }
  });
  assert.equal(logout.status, 204);
  assert.equal((await login('shared', 'first')).status, 200);
});

test('duas validações simultâneas do mesmo membro não geram duplicidade', async () => {
  const login = (username, password, cookie = '') => fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify({ username, password })
  });
  const first = await login('test', 'test');
  assert.equal(first.status, 200);
  const cookie = first.headers.get('set-cookie').split(';', 1)[0];
  const responses = await Promise.all([
    login('shared', 'first', cookie),
    login('shared', 'first', cookie)
  ]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 401]);
});

test('trocar de membro revoga a sessão anterior e preserva as permissões do novo membro', async () => {
  const login = (username, cookie = '') => fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify({ username, password: 'test' })
  });
  const admin = await login('admin');
  const oldCookie = admin.headers.get('set-cookie').split(';', 1)[0];
  const adminCsrf = (await admin.json()).csrfToken;
  const member = await login('test', oldCookie);
  assert.equal(member.status, 200);
  const newCookie = member.headers.get('set-cookie').split(';', 1)[0];
  const memberCsrf = (await member.json()).csrfToken;
  const memberData = { name: 'Pessoa de teste', birthDate: '01/02/2000', bra: 'BRA TESTE', state: 'SC' };
  const register = (cookie, csrf) => fetch(`${base}/associados`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify(memberData)
  });
  assert.equal((await register(oldCookie, adminCsrf)).status, 401);
  assert.equal((await register(newCookie, memberCsrf)).status, 403);
});
