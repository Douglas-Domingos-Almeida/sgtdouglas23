const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const net = require('node:net');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { before, after, test } = require('node:test');
const mysql = require('mysql2/promise');
const { PNG } = require('pngjs');
const { loadMysqlConfig } = require('../mysql-config');
const { createCarteiraApp, cleanupExpired } = require('../carteira-api');
const { bootstrapCarteiraAdmin } = require('../carteira-bootstrap');
const { createCarteiraMailer } = require('../carteira-mail');
const { hmac, hashToken } = require('../carteira-security');
const { hashPassword } = require('../carteira-security');
const { authenticateAssociado } = require('../associados-auth');

const schema = `uca_ct_${crypto.randomBytes(8).toString('hex')}`;
const origin = 'http://127.0.0.1:5173';
const secret = crypto.randomBytes(32);
const password = 'senha-sintetica-forte-123';
const imagePng = new PNG({ width: 1, height: 1 });
imagePng.data.fill(255);
const image = `data:image/png;base64,${PNG.sync.write(imagePng).toString('base64')}`;
const sent = [];
let control;
let pool;
let server;
let baseUrl;
let admin;
let member;
let passwordMember;
let mailFailure = false;
let created = false;

async function request(method, url, body, session, overrides = {}) {
  const headers = { Origin: origin, ...overrides.headers };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (session) {
    headers.Cookie = session.cookie;
    if (session.csrf && !overrides.omitCsrf) headers['X-CSRF-Token'] = session.csrf;
  }
  const response = await fetch(`${baseUrl}${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  return { response, body: text ? JSON.parse(text) : null };
}

async function clearRate() {
  await pool.query('DELETE FROM carteira_rate_limits');
}

async function requestCode(email) {
  const response = await request('POST', '/auth/code', { email });
  assert.equal(response.response.status, 202);
  const latest = sent.at(-1);
  assert.equal(latest.email, email);
  return latest.code;
}

async function verify(email, code, secretPassword) {
  const body = { email, code };
  if (secretPassword !== undefined) body.password = secretPassword;
  const result = await request('POST', '/auth/verify', body);
  const cookie = result.response.headers.get('set-cookie')?.split(';', 1)[0];
  return { ...result, session: cookie ? { cookie, csrf: result.body.csrfToken } : null };
}

before(async () => {
  const config = loadMysqlConfig();
  if (!['127.0.0.1', 'localhost', '::1'].includes(config.host)
    || !/^uca_ct_[a-f0-9]{16}$/.test(schema)) {
    throw new Error('Teste exige um esquema temporário em MySQL local.');
  }
  control = await mysql.createConnection({
    host: config.host, port: config.port, user: config.user, password: config.password
  });
  await control.query(`CREATE DATABASE \`${schema}\` CHARACTER SET utf8mb4`);
  created = true;
  pool = mysql.createPool({
    host: config.host, port: config.port, user: config.user, password: config.password,
    database: schema, multipleStatements: true, connectionLimit: 10, charset: 'utf8mb4'
  });
  const [selected] = await pool.query('SELECT DATABASE() AS name');
  if (selected[0].name !== schema) throw new Error('Esquema de teste incorreto.');
  await pool.query(`CREATE TABLE Associados (
    linha_planilha INT UNSIGNED NOT NULL PRIMARY KEY,
    BRA TEXT NOT NULL, Nome TEXT NOT NULL, \`D. NASC\` TEXT NOT NULL,
    UF TEXT NOT NULL, CPF VARCHAR(14) NULL, foto LONGTEXT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(await fs.readFile(path.join(__dirname, '..', 'carteira-schema.sql'), 'utf8'));
  await pool.execute(
    'INSERT INTO Associados (linha_planilha, BRA, Nome, `D. NASC`, UF, CPF, foto) VALUES (?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?)',
    [1, 'BRA TESTE A', 'Pessoa Teste A', '01/01/2000', 'SC', '00000000001', image,
      2, 'BRA TESTE B', 'Pessoa Teste B', '02/02/2000', 'PR', '00000000002', null]
  );
  await bootstrapCarteiraAdmin(pool, 'admin@example.test', password);
  const mailer = createCarteiraMailer({
    CARTEIRA_SMTP_HOST: '127.0.0.1',
    CARTEIRA_SMTP_PORT: '465',
    CARTEIRA_SMTP_USER: 'test',
    CARTEIRA_SMTP_PASSWORD: 'test',
    CARTEIRA_SMTP_FROM: 'sender@example.test'
  }, () => ({
    async sendMail(message) {
      if (mailFailure) throw new Error('simulated mail failure');
      const code = /\b\d{6}\b/.exec(message.text)?.[0];
      assert.match(code, /^\d{6}$/);
      sent.push({ email: message.to, code });
    },
    close() {}
  }));
  const app = createCarteiraApp({
    pool, origin, secret, secureCookie: false, mailer
  });
  server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (pool) await pool.end();
  if (created && control) {
    if (!/^uca_ct_[a-f0-9]{16}$/.test(schema)) throw new Error('Nome temporário inválido.');
    await control.query(`DROP DATABASE \`${schema}\``);
  }
  if (control) await control.end();
});

test('servidor isolado inicia com configuração explícita e exige sessão', async () => {
  const reservation = net.createServer();
  await new Promise((resolve) => reservation.listen(0, '127.0.0.1', resolve));
  const port = reservation.address().port;
  await new Promise((resolve, reject) => reservation.close((error) => error ? reject(error) : resolve()));
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'carteira-server.js')], {
    env: {
      ...process.env,
      NODE_ENV: 'test',
      CARTEIRA_DATABASE: schema,
      CARTEIRA_SECRET: secret.toString('hex'),
      CARTEIRA_APP_ORIGIN: origin,
      CARTEIRA_INSECURE_LOCAL: 'true',
      CARTEIRA_TRUST_LOCAL_PROXY: 'false',
      CARTEIRA_ALLOW_CPF_ONLY: 'false',
      CARTEIRA_PORT: String(port),
      CARTEIRA_SMTP_HOST: '127.0.0.1',
      CARTEIRA_SMTP_PORT: '465',
      CARTEIRA_SMTP_USER: 'test',
      CARTEIRA_SMTP_PASSWORD: 'test',
      CARTEIRA_SMTP_FROM: 'sender@example.test'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let errorOutput = '';
  child.stderr.on('data', (chunk) => { errorOutput += chunk; });
  try {
    const deadline = Date.now() + 5000;
    let response;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) throw new Error(`Servidor não iniciou: ${errorOutput}`);
      try {
        response = await fetch(`http://127.0.0.1:${port}/auth/session`);
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    assert.ok(response, 'Servidor não ficou disponível.');
    assert.equal(response.status, 401);
  } finally {
    if (child.exitCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  }
});

test('bootstrap e acesso administrativo exigem senha e código único', async () => {
  await assert.rejects(bootstrapCarteiraAdmin(pool, 'other-admin@example.test', password), /Já existe/);
  const code = await requestCode('admin@example.test');
  assert.equal((await verify('admin@example.test', code, 'senha-incorreta')).response.status, 401);
  const loggedIn = await verify('admin@example.test', code, password);
  assert.equal(loggedIn.response.status, 200);
  assert.equal(loggedIn.body.role, 'admin');
  assert.match(loggedIn.response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/i);
  admin = loggedIn.session;
  assert.equal((await verify('admin@example.test', code, password)).response.status, 401);
});

test('admin vincula e-mail e impede duplicidade e acesso sem CSRF', async () => {
  const forbidden = await request('POST', '/admin/associados/1/email', { email: 'member@example.test' }, admin, { omitCsrf: true });
  assert.equal(forbidden.response.status, 403);
  const result = await request('POST', '/admin/associados/1/email', { email: 'member@example.test' }, admin);
  assert.equal(result.response.status, 202);
  const duplicate = await request('POST', '/admin/associados/2/email', { email: 'member@example.test' }, admin);
  assert.equal(duplicate.response.status, 409);
  assert.equal((await request('POST', '/admin/associados/999/email', { email: 'other@example.test' }, admin)).response.status, 404);
});

test('sessão por código de e-mail confirma o endereço, mas não exibe a carteira', async () => {
  await clearRate();
  const code = await requestCode('member@example.test');
  const loggedIn = await verify('member@example.test', code);
  assert.equal(loggedIn.response.status, 200);
  member = loggedIn.session;
  const [states] = await pool.execute(
    'SELECT state FROM carteira_emails WHERE email = ?', ['member@example.test']
  );
  assert.deepEqual(states, [{ state: 'verified' }]);
  const own = await request('GET', '/carteira', undefined, member);
  assert.equal(own.response.status, 403);
  assert.doesNotMatch(JSON.stringify(own.body), /Pessoa Teste A/);
  assert.equal((await request('GET', '/carteira', undefined, admin)).response.status, 403);
  assert.equal((await request('GET', '/carteira')).response.status, 401);
});

test('origem, CSRF e privilégios administrativos são validados no servidor', async () => {
  const change = { currentPassword: 'senha-individual-x1', newPassword: 'senha-individual-x2' };
  assert.equal((await request('POST', '/auth/member/password', change, member, { omitCsrf: true })).response.status, 403);
  assert.equal((await request('POST', '/auth/member/password', change, member, { headers: { Origin: 'https://other.example.test' } })).response.status, 403);
  assert.equal((await request('PUT', '/admin/associados/2/cpf', { cpf: '00000000003' }, member)).response.status, 403);
  assert.equal((await request('POST', '/admin/associados/2/email', { email: 'attacker@example.test' }, member)).response.status, 403);
});

test('códigos expiram e bloqueiam após cinco tentativas incorretas', async () => {
  await clearRate();
  const code = await requestCode('member@example.test');
  const [expiry] = await pool.execute(
    'SELECT TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(3), expires_at) AS seconds FROM carteira_codes WHERE email_hash = ?',
    [hmac(secret, 'email', 'member@example.test')]
  );
  assert.ok(expiry[0].seconds >= 598 && expiry[0].seconds <= 600);
  const wrong = code === '000000' ? '000001' : '000000';
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await verify('member@example.test', wrong)).response.status, 401);
  }
  assert.equal((await verify('member@example.test', code)).response.status, 401);
  await clearRate();
  const expiredCode = await requestCode('member@example.test');
  await pool.execute(
    'UPDATE carteira_codes SET expires_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND) WHERE email_hash = ?',
    [hmac(secret, 'email', 'member@example.test')]
  );
  assert.equal((await verify('member@example.test', expiredCode)).response.status, 401);
});

test('código não pode gerar duas sessões simultâneas e sessão expira', async () => {
  await clearRate();
  const code = await requestCode('member@example.test');
  const results = await Promise.all([
    verify('member@example.test', code),
    verify('member@example.test', code)
  ]);
  assert.deepEqual(results.map((result) => result.response.status).sort(), [200, 401]);
  const newSession = results.find((result) => result.session).session;
  const token = newSession.cookie.split('=')[1];
  await pool.execute(
    'UPDATE carteira_sessions SET expires_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND) WHERE token_hash = ?',
    [hashToken(token)]
  );
  assert.equal((await request('GET', '/auth/session', undefined, newSession)).response.status, 401);
  assert.equal((await request('GET', '/auth/session', undefined, member)).response.status, 200);
});

test('limitador, falha SMTP e endereços não cadastrados não concedem sessão', async () => {
  await clearRate();
  const code = await requestCode('unknown@example.test');
  assert.equal((await verify('unknown@example.test', code)).response.status, 401);
  await clearRate();
  for (let i = 0; i < 5; i += 1) assert.equal((await request('POST', '/auth/code', { email: 'other@example.test' })).response.status, 202);
  assert.equal((await request('POST', '/auth/code', { email: 'other@example.test' })).response.status, 429);
  await clearRate();
  mailFailure = true;
  try {
    const failed = await request('POST', '/auth/code', { email: 'member@example.test' });
    assert.equal(failed.response.status, 503);
    assert.doesNotMatch(JSON.stringify(failed.body), /simulated|member@example/);
  } finally {
    mailFailure = false;
  }
});

test('cabeçalhos de IP não são confiáveis sem proxy explicitamente configurado', async () => {
  await clearRate();
  for (let i = 0; i < 5; i += 1) {
    const result = await request('POST', '/auth/code', { email: `proxy${i}@example.test` }, null,
      { headers: { 'X-Forwarded-For': `192.0.2.${i + 1}` } });
    assert.equal(result.response.status, 202);
  }
  const blocked = await request('POST', '/auth/code', { email: 'proxy5@example.test' }, null,
    { headers: { 'X-Forwarded-For': '192.0.2.6' } });
  assert.equal(blocked.response.status, 429);
});

test('proxy local configurado separa o limite dos visitantes', async () => {
  await clearRate();
  const proxied = createCarteiraApp({
    pool, origin, secret, secureCookie: false, trustLocalProxy: true,
    mailer: { async sendCode() {} }
  });
  const listener = await new Promise((resolve) => {
    const active = proxied.listen(0, '127.0.0.1', () => resolve(active));
  });
  try {
    const target = `http://127.0.0.1:${listener.address().port}/auth/code`;
    const send = (email, ip) => fetch(target, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
      body: JSON.stringify({ email })
    });
    for (let i = 0; i < 5; i += 1) {
      assert.equal((await send(`visitor${i}@example.test`, '192.0.2.1')).status, 202);
    }
    assert.equal((await send('visitor5@example.test', '192.0.2.1')).status, 429);
    assert.equal((await send('visitor6@example.test', '192.0.2.2')).status, 202);
  } finally {
    await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  }
});

test('admin atualiza CPF e foto, audita ação e bloqueia CPF duplicado', async () => {
  assert.equal((await request('PUT', '/admin/associados/2/cpf', { cpf: '00000000001' }, admin)).response.status, 409);
  assert.equal((await request('PUT', '/admin/associados/2/cpf', { cpf: '000.000.000-03' }, admin)).response.status, 200);
  assert.equal((await request('PUT', '/admin/associados/2/foto', { foto: image }, admin)).response.status, 200);
  assert.equal((await request('PUT', '/admin/associados/2/foto', { foto: 'data:image/png;base64,YWJj' }, admin)).response.status, 400);
  const [audit] = await pool.query('SELECT action, member_id FROM carteira_audit ORDER BY id');
  assert.deepEqual(audit.map((row) => row.action), ['EMAIL_PENDING', 'CPF_UPDATE', 'PHOTO_UPDATE']);
  assert.doesNotMatch(JSON.stringify(audit), /00000000003|example\.test|base64/);
});

test('alterações concorrentes de CPF rejeitam duplicidade', async () => {
  const results = await Promise.all([
    request('PUT', '/admin/associados/1/cpf', { cpf: '00000000004' }, admin),
    request('PUT', '/admin/associados/2/cpf', { cpf: '00000000004' }, admin)
  ]);
  assert.deepEqual(results.map((result) => result.response.status).sort(), [200, 409]);
  const [rows] = await pool.execute('SELECT COUNT(*) AS count FROM Associados WHERE CPF = ?', ['00000000004']);
  assert.equal(rows[0].count, 1);
});

test('confirmação de novo e-mail revoga sessões anteriores e logout invalida sessão', async () => {
  assert.equal((await request('POST', '/admin/associados/1/email', { email: 'new@example.test' }, admin)).response.status, 202);
  await clearRate();
  const code = await requestCode('new@example.test');
  const loggedIn = await verify('new@example.test', code);
  assert.equal(loggedIn.response.status, 200);
  assert.equal((await request('GET', '/auth/session', undefined, member)).response.status, 401);
  assert.equal((await request('POST', '/auth/logout', {}, loggedIn.session)).response.status, 204);
  assert.equal((await request('GET', '/auth/session', undefined, loggedIn.session)).response.status, 401);
});

test('limpeza remove somente dados temporários expirados', async () => {
  await clearRate();
  await requestCode('expired@example.test');
  await pool.execute('UPDATE carteira_codes SET expires_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND) WHERE email_hash = ?',
    [hmac(secret, 'email', 'expired@example.test')]);
  await pool.query('UPDATE carteira_rate_limits SET expires_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND)');
  await pool.query(
    `INSERT INTO carteira_sessions (token_hash, account_id, csrf_token, expires_at)
     SELECT ?, id, ?, DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND)
     FROM carteira_accounts WHERE role = 'admin'`,
    [crypto.randomBytes(32), 'a'.repeat(64)]
  );
  await cleanupExpired(pool);
  const [codes] = await pool.execute('SELECT email_hash FROM carteira_codes WHERE email_hash = ?',
    [hmac(secret, 'email', 'expired@example.test')]);
  const [rates] = await pool.query('SELECT bucket FROM carteira_rate_limits');
  const [expiredSessions] = await pool.query('SELECT token_hash FROM carteira_sessions WHERE expires_at <= UTC_TIMESTAMP(3)');
  assert.equal(codes.length, 0);
  assert.equal(rates.length, 0);
  assert.equal(expiredSessions.length, 0);
  assert.equal((await request('GET', '/auth/session', undefined, admin)).response.status, 200);
});

test('primeiro acesso exige BRA, dígitos do CPF, código por e-mail e senha individual', async () => {
  await clearRate();
  await pool.execute(
    'INSERT INTO Associados (linha_planilha, BRA, Nome, `D. NASC`, UF, CPF, foto) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [3, 'BRA TESTE C', 'Pessoa Teste C', '03/03/2000', 'SC', '00000000009', image]
  );
  assert.equal((await request('POST', '/admin/associados/3/reset-acesso', {})).response.status, 401);
  assert.equal((await request('POST', '/admin/associados/3/reset-acesso', {}, admin)).response.status, 409);
  assert.equal((await request('POST', '/admin/associados/3/email', { email: 'member3@example.test' }, admin)).response.status, 202);
  const before = sent.length;
  const wrongDigits = await request('POST', '/auth/member/first-access', { bra: 'BRA TESTE C', cpf: '11111' });
  assert.equal(wrongDigits.response.status, 202);
  const unknownBra = await request('POST', '/auth/member/first-access', { bra: 'BRA INEXISTENTE', cpf: '00009' });
  assert.equal(unknownBra.response.status, 202);
  assert.equal(unknownBra.body.message, wrongDigits.body.message);
  assert.equal(sent.length, before);
  const requested = await request('POST', '/auth/member/first-access', { bra: ' bra teste c ', cpf: '00009' });
  assert.equal(requested.response.status, 202);
  assert.equal(sent.length, before + 1);
  assert.equal(sent.at(-1).email, 'member3@example.test');
  const code = sent.at(-1).code;
  const wrong = code === '000000' ? '000001' : '000000';
  assert.equal((await request('POST', '/auth/member/first-access/verify', {
    bra: 'BRA TESTE C', cpf: '00009', code, password: 'curta'
  })).response.status, 400);
  assert.equal((await request('POST', '/auth/member/first-access/verify', {
    bra: 'BRA TESTE C', cpf: '00009', code: wrong, password: 'senha-individual-c1'
  })).response.status, 401);
  assert.equal((await request('POST', '/auth/member/login', { bra: 'BRA TESTE C', password: 'senha-individual-c1' })).response.status, 401);
  const verified = await request('POST', '/auth/member/first-access/verify', {
    bra: 'BRA TESTE C', cpf: '00009', code, password: 'senha-individual-c1'
  });
  assert.equal(verified.response.status, 200);
  assert.match(verified.response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/i);
  const session = { cookie: verified.response.headers.get('set-cookie').split(';', 1)[0], csrf: verified.body.csrfToken };
  const options = { associatesSchema: schema, credentialsSchema: schema };
  assert.equal(await authenticateAssociado(pool, '03/03/2000', 'BRA TESTE C', null, options), null);
  assert.deepEqual(await authenticateAssociado(pool, '03/03/2000', 'senha-individual-c1', null, options),
    { username: '03/03/2000', memberId: 3, role: 'member' });
  const [states] = await pool.execute(
    'SELECT state FROM carteira_emails WHERE email = ?', ['member3@example.test']
  );
  assert.deepEqual(states, [{ state: 'verified' }]);
  const own = await request('GET', '/carteira', undefined, session);
  assert.equal(own.response.status, 200);
  assert.equal(own.body.nome, 'Pessoa Teste C');
  assert.equal(own.body.cpf, '00000000009');
  assert.equal(own.body.foto, image);
  assert.equal(own.response.headers.get('cache-control'), 'no-store');
  assert.equal((await request('POST', '/auth/member/first-access/verify', {
    bra: 'BRA TESTE C', cpf: '00009', code, password: 'senha-individual-c1'
  })).response.status, 401);
  await clearRate();
  const repeated = await request('POST', '/auth/member/first-access', { bra: 'BRA TESTE C', cpf: '00009' });
  assert.equal(repeated.response.status, 202);
  assert.equal(sent.length, before + 1);
  assert.deepEqual(await authenticateAssociado(pool, '03/03/2000', 'senha-individual-c1', null, options),
    { username: '03/03/2000', memberId: 3, role: 'member' });
  passwordMember = session;
});

test('acessos seguintes usam BRA e senha individual e a troca de senha revoga sessões', async () => {
  await clearRate();
  assert.equal((await request('POST', '/auth/member/login', { bra: 'BRA TESTE C', password: 'senha-incorreta' })).response.status, 401);
  const loggedIn = await request('POST', '/auth/member/login', { bra: 'bra teste c', password: 'senha-individual-c1' });
  assert.equal(loggedIn.response.status, 200);
  assert.equal(loggedIn.body.role, 'member');
  const session = { cookie: loggedIn.response.headers.get('set-cookie').split(';', 1)[0], csrf: loggedIn.body.csrfToken };
  assert.equal((await request('GET', '/carteira', undefined, session)).response.status, 200);
  assert.equal((await request('POST', '/admin/associados/3/reset-acesso', {}, session)).response.status, 403);
  assert.equal((await request('POST', '/auth/member/password', {
    currentPassword: 'senha-individual-c1', newPassword: 'curta'
  }, session)).response.status, 400);
  assert.equal((await request('POST', '/auth/member/password', {
    currentPassword: 'senha-individual-c1', newPassword: 'senha-individual-c1'
  }, session)).response.status, 400);
  assert.equal((await request('POST', '/auth/member/password', {
    currentPassword: 'senha-individual-c1', newPassword: 'senha-individual-c2'
  }, session)).response.status, 200);
  assert.equal((await request('GET', '/auth/session', undefined, session)).response.status, 401);
  assert.equal((await request('GET', '/auth/session', undefined, passwordMember)).response.status, 401);
  assert.equal((await request('POST', '/auth/member/login', { bra: 'BRA TESTE C', password: 'senha-individual-c1' })).response.status, 401);
  await clearRate();
  const again = await request('POST', '/auth/member/login', { bra: 'BRA TESTE C', password: 'senha-individual-c2' });
  assert.equal(again.response.status, 200);
  passwordMember = { cookie: again.response.headers.get('set-cookie').split(';', 1)[0], csrf: again.body.csrfToken };
});

test('reset administrativo revoga sessões, invalida códigos e exige novo primeiro acesso', async () => {
  await clearRate();
  const previousCode = await requestCode('member3@example.test');
  assert.equal((await request('POST', '/admin/associados/3/reset-acesso', {}, admin, { omitCsrf: true })).response.status, 403);
  const reset = await request('POST', '/admin/associados/3/reset-acesso', {}, admin);
  assert.equal(reset.response.status, 200);
  assert.doesNotMatch(JSON.stringify(reset.body), /senha-individual/);
  assert.equal((await request('GET', '/auth/session', undefined, passwordMember)).response.status, 401);
  assert.equal((await request('POST', '/auth/member/login', { bra: 'BRA TESTE C', password: 'senha-individual-c2' })).response.status, 401);
  assert.equal((await request('POST', '/auth/member/first-access/verify', {
    bra: 'BRA TESTE C', cpf: '00009', code: previousCode, password: 'senha-individual-c3'
  })).response.status, 401);
  await clearRate();
  assert.equal((await request('POST', '/auth/member/first-access', { bra: 'BRA TESTE C', cpf: '00009' })).response.status, 202);
  const verified = await request('POST', '/auth/member/first-access/verify', {
    bra: 'BRA TESTE C', cpf: '00009', code: sent.at(-1).code, password: 'senha-individual-c3'
  });
  assert.equal(verified.response.status, 200);
  passwordMember = { cookie: verified.response.headers.get('set-cookie').split(';', 1)[0], csrf: verified.body.csrfToken };
  const [audit] = await pool.query("SELECT action, member_id FROM carteira_audit WHERE action = 'PASSWORD_RESET'");
  assert.deepEqual(audit, [{ action: 'PASSWORD_RESET', member_id: 3 }]);
});

test('tentativas de login por BRA são limitadas sem bloquear outros BRAs', async () => {
  await clearRate();
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await request('POST', '/auth/member/login', { bra: 'BRA TESTE C', password: 'senha-sintetica-invalida' })).response.status, 401);
  }
  assert.equal((await request('POST', '/auth/member/login', { bra: 'BRA TESTE C', password: 'senha-individual-c3' })).response.status, 429);
  assert.equal((await request('POST', '/auth/member/login', { bra: 'BRA TESTE OUTRO', password: 'senha-sintetica-invalida' })).response.status, 401);
});

test('BRA duplicado não autentica nem envia código de primeiro acesso', async () => {
  await clearRate();
  await pool.execute(
    'INSERT INTO Associados (linha_planilha, BRA, Nome, `D. NASC`, UF, CPF, foto) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [4, ' bra teste c ', 'Pessoa Teste D', '04/04/2000', 'SC', '000.000.000-09', null]
  );
  try {
    assert.equal((await request('POST', '/auth/member/login', { bra: 'BRA TESTE C', password: 'senha-individual-c3' })).response.status, 401);
    const before = sent.length;
    assert.equal((await request('POST', '/auth/member/first-access', { bra: 'BRA TESTE C', cpf: '00009' })).response.status, 202);
    assert.equal(sent.length, before);
  } finally {
    await pool.execute('DELETE FROM Associados WHERE linha_planilha = ?', [4]);
  }
});

test('associado existente completa o primeiro acesso com o CPF atual do cadastro', async () => {
  await clearRate();
  const [rows] = await pool.execute('SELECT CPF FROM Associados WHERE linha_planilha = ?', [1]);
  const digits = rows[0].CPF.replace(/\D/g, '').slice(-5);
  assert.equal((await request('POST', '/auth/member/first-access', { bra: 'BRA TESTE A', cpf: digits })).response.status, 202);
  assert.equal(sent.at(-1).email, 'new@example.test');
  const verified = await request('POST', '/auth/member/first-access/verify', {
    bra: 'BRA TESTE A', cpf: digits, code: sent.at(-1).code, password: 'senha-individual-a1'
  });
  assert.equal(verified.response.status, 200);
  const session = { cookie: verified.response.headers.get('set-cookie').split(';', 1)[0], csrf: verified.body.csrfToken };
  const own = await request('GET', '/carteira', undefined, session);
  assert.equal(own.response.status, 200);
  assert.equal(own.body.nome, 'Pessoa Teste A');
  assert.doesNotMatch(JSON.stringify(own.body), /Pessoa Teste [BC]/);
  await clearRate();
  const emailCode = await requestCode('new@example.test');
  const emailSession = (await verify('new@example.test', emailCode)).session;
  assert.equal((await request('GET', '/carteira', undefined, emailSession)).response.status, 403);
});

test('consulta somente por CPF funciona apenas com opção explícita em ambiente sintético', async () => {
  const app = createCarteiraApp({
    pool, origin, secret, secureCookie: false, allowCpfOnly: true,
    mailer: { async sendCode() {} }
  });
  const listener = await new Promise((resolve) => {
    const active = app.listen(0, '127.0.0.1', () => resolve(active));
  });
  try {
    await clearRate();
    await pool.execute(
      'INSERT INTO Associados (linha_planilha, BRA, Nome, `D. NASC`, UF, CPF, foto) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [10, 'TESTE', 'Pessoa Teste Isolada', '01/01/2000', 'SC', '000.000.001-91', image]
    );
    const lookup = (body, requestOrigin = origin) => fetch(`http://127.0.0.1:${listener.address().port}/consulta/cpf`, {
      method: 'POST',
      headers: { Origin: requestOrigin, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const found = await lookup({ cpf: '00000000191' });
    assert.equal(found.status, 200);
    assert.deepEqual(await found.json(), {
      nome: 'Pessoa Teste Isolada', cpf: '00000000191', nascimento: '01/01/2000', uf: 'SC', bra: 'TESTE', foto: image
    });
    assert.equal((await lookup({ cpf: 'inválido' })).status, 400);
    assert.equal((await lookup({ cpf: '00000000191', extra: true })).status, 400);
    assert.equal((await lookup({ cpf: '00000000272' })).status, 404);
    assert.equal((await lookup({ cpf: '00000000191' }, 'https://other.example.test')).status, 403);
    await pool.execute(
      'INSERT INTO Associados (linha_planilha, BRA, Nome, `D. NASC`, UF, CPF, foto) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [11, 'TESTE', 'Pessoa Teste Duplicada', '01/01/2000', 'SC', '00000000191', null]
    );
    assert.equal((await lookup({ cpf: '00000000191' })).status, 409);
    for (let i = 0; i < 3; i += 1) assert.equal((await lookup({ cpf: '00000000191' })).status, 409);
    assert.equal((await lookup({ cpf: '00000000191' })).status, 429);
    assert.equal((await request('POST', '/consulta/cpf', { cpf: '00000000191' })).response.status, 503);
    assert.equal((await request('GET', '/carteira')).response.status, 401);
  } finally {
    await pool.execute('DELETE FROM Associados WHERE linha_planilha IN (?, ?)', [10, 11]);
    await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  }
});

test('credencial ativada da carteira autentica o membro no acesso UCA sem aceitar BRA como senha', async () => {
  const id = 12;
  const password = 'senha-individual-integracao';
  const hash = await hashPassword(password, 10);
  const options = { associatesSchema: schema, credentialsSchema: schema };
  try {
    await pool.execute('INSERT INTO Associados (linha_planilha, BRA, Nome, `D. NASC`, UF) VALUES (?, ?, ?, ?, ?)',
      [id, 'BRA INTEGRACAO', 'Pessoa Integração', '12/12/2000', 'SC']);
    await pool.execute("INSERT INTO carteira_accounts (member_id, role, password_hash) VALUES (?, 'member', ?)", [id, hash]);
    assert.equal(await authenticateAssociado(pool, '12/12/2000', 'BRA INTEGRACAO', null, options), null);
    assert.equal(await authenticateAssociado(pool, '12/12/2000', 'senha-incorreta', null, options), null);
    assert.deepEqual(await authenticateAssociado(pool, '12/12/2000', password, null, options),
      { username: '12/12/2000', memberId: id, role: 'member' });
  } finally {
    await pool.execute('DELETE FROM carteira_accounts WHERE member_id = ?', [id]);
    await pool.execute('DELETE FROM Associados WHERE linha_planilha = ?', [id]);
  }
});

test('servidor recusa consulta somente por CPF em produção', () => {
  const result = spawnSync(process.execPath, [path.join(__dirname, '..', 'carteira-server.js')], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      CARTEIRA_APP_ORIGIN: 'https://example.test',
      CARTEIRA_INSECURE_LOCAL: 'false',
      CARTEIRA_TRUST_LOCAL_PROXY: 'true',
      CARTEIRA_ALLOW_CPF_ONLY: 'true',
      CARTEIRA_DATABASE: 'uca'
    },
    encoding: 'utf8',
    timeout: 5000
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /A consulta somente por CPF é permitida apenas em testes locais/);
});
