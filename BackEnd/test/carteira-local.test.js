const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const net = require('node:net');
const { before, after, test } = require('node:test');
const { PNG } = require('pngjs');
const CrcCalculator = require('pngjs/lib/crc');
const { createCarteiraApp } = require('../carteira-api');
const { main } = require('../carteira-server');
const { createSyntheticPool } = require('../scripts/carteira-sintetica');

const origin = 'http://127.0.0.1:5173';
const png = new PNG({ width: 1, height: 1 });
png.data.fill(255);
const bytes = PNG.sync.write(png);
const base64 = bytes.toString('base64');
const image = `data:image/png;base64,${base64}`;
const corrupted = Buffer.from(bytes);
corrupted[29] ^= 1;
const oversized = Buffer.alloc(2 * 1024 * 1024 + 1);
bytes.copy(oversized);
const records = [
  { BRA: 'BRA 0007', CPF: '000.000.001-91', Nome: 'Pessoa Sintética', 'D. NASC': '01/01/2000', UF: 'SC', foto: image },
  { CPF: '00000000272', Nome: 'Sem Foto', 'D. NASC': null, UF: null, foto: null },
  { CPF: '00000000353', Nome: 'Foto Inválida', 'D. NASC': null, UF: 'SC', foto: 'invalid' },
  { CPF: '00000000515', Nome: 'Imagem Binária', 'D. NASC': null, UF: 'SC', foto: bytes },
  { CPF: '00000000604', Nome: 'Imagem Base64', 'D. NASC': null, UF: 'SC', foto: base64 },
  { CPF: '00000000787', Nome: 'Texto em Bytes', 'D. NASC': null, UF: 'SC', foto: Buffer.from(image) },
  { CPF: '00000000868', Nome: 'Imagem Truncada', 'D. NASC': null, UF: 'SC', foto: bytes.subarray(0, -8) },
  { CPF: '00000000949', Nome: 'Imagem Corrompida', 'D. NASC': null, UF: 'SC', foto: corrupted },
  { CPF: '00000001082', Nome: 'Imagem Grande', 'D. NASC': null, UF: 'SC', foto: oversized },
  { CPF: '00000001163', Nome: 'Duplicado A', 'D. NASC': null, UF: 'SC', foto: null },
  { CPF: '000.000.011-63', Nome: 'Duplicado B', 'D. NASC': null, UF: 'SC', foto: null },
  { CPF: '00000001244', Nome: 'Formato Legado', 'D. NASC': null, UF: 'SC', foto: 'data:image/jpeg;base64,/9j/' }
];
let instance;
let base;
const synthetic = createSyntheticPool(records);
const { pool, statements } = synthetic;

async function post(path, body, requestOrigin = origin) {
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { Origin: requestOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return { status: response.status, headers: response.headers, body: await response.json() };
}

before(async () => {
  const reservation = net.createServer();
  await new Promise((resolve) => reservation.listen(0, '127.0.0.1', resolve));
  const port = reservation.address().port;
  await new Promise((resolve, reject) => reservation.close((error) => error ? reject(error) : resolve()));
  instance = await main({
    environment: {
      NODE_ENV: 'test',
      CARTEIRA_APP_ORIGIN: origin,
      CARTEIRA_INSECURE_LOCAL: 'true',
      CARTEIRA_ALLOW_CPF_ONLY: 'true',
      CARTEIRA_PORT: String(port),
      CARTEIRA_SECRET: crypto.randomBytes(32).toString('hex')
    },
    poolFactory: () => pool,
    mailerFactory: () => { throw new Error('SMTP não deve ser iniciado'); }
  });
  base = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (instance) await instance.close();
  assert.equal(synthetic.isClosed(), true);
});

test('consulta CPF válido usando consulta parametrizada e não armazena em cache', async () => {
  const result = await post('/consulta/cpf', { cpf: '000.000.001-91' });
  assert.equal(result.status, 200);
  assert.equal(result.body.cpf, '00000000191');
  assert.equal(result.body.bra, 'BRA 0007');
  assert.equal(result.body.foto, image);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.deepEqual(statements.at(-1).params, ['00000000191']);
});

test('CPF inválido e CPF ausente não retornam dados', async () => {
  assert.equal((await post('/consulta/cpf', { cpf: '00000000190' })).status, 400);
  assert.equal((await post('/consulta/cpf', { cpf: '11111111111' })).status, 400);
  assert.equal((await post('/consulta/cpf', { cpf: '00000000434' })).status, 404);
  const duplicate = await post('/consulta/cpf', { cpf: '00000001163' });
  assert.equal(duplicate.status, 409);
  assert.doesNotMatch(JSON.stringify(duplicate.body), /Duplicado [AB]/);
});

test('apresenta o mesmo PNG a partir de bytes, Base64 e texto armazenado como bytes', async () => {
  records.push(
    { CPF: validCpf(307), Nome: 'Base64 sem padding', 'D. NASC': null, UF: null, foto: base64.replace(/=+$/, '') },
    { CPF: validCpf(308), Nome: 'Base64 inválido', 'D. NASC': null, UF: null, foto: `${base64}=` },
    { CPF: validCpf(311), Nome: 'Base64 em bytes', 'D. NASC': null, UF: null, foto: Buffer.from(base64) }
  );
  for (const cpf of ['00000000515', '00000000604', '00000000787']) {
    const result = await post('/consulta/cpf', { cpf });
    assert.equal(result.status, 200);
    assert.equal(result.body.foto, image);
  }
  assert.equal((await post('/consulta/cpf', { cpf: validCpf(307) })).body.foto, image);
  assert.equal((await post('/consulta/cpf', { cpf: validCpf(308) })).status, 503);
  assert.equal((await post('/consulta/cpf', { cpf: validCpf(311) })).body.foto, image);
});

function pngWithSize(size) {
  const data = Buffer.alloc(size - bytes.length - 12, 97);
  data[1] = 0;
  const type = Buffer.from('tEXt');
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length, 0);
  type.copy(chunk, 4);
  data.copy(chunk, 8);
  chunk.writeInt32BE(CrcCalculator.crc32(Buffer.concat([type, data])), data.length + 8);
  return Buffer.concat([bytes.subarray(0, -12), chunk, bytes.subarray(-12)]);
}

test('aceita PNG válido de até 2 MB e rejeita um byte acima do limite', async () => {
  const limit = 2 * 1024 * 1024;
  const atLimit = pngWithSize(limit);
  const aboveLimit = pngWithSize(limit + 1);
  assert.equal(PNG.sync.read(aboveLimit).width, 1);
  records.push(
    { CPF: validCpf(301), Nome: 'No Limite', 'D. NASC': null, UF: null, foto: atLimit },
    { CPF: validCpf(302), Nome: 'Acima do Limite', 'D. NASC': null, UF: null, foto: aboveLimit }
  );
  const accepted = await post('/consulta/cpf', { cpf: validCpf(301) });
  assert.equal(accepted.status, 200);
  assert.equal(Buffer.from(accepted.body.foto.slice('data:image/png;base64,'.length), 'base64').length, limit);
  assert.equal((await post('/consulta/cpf', { cpf: validCpf(302) })).status, 503);
});

test('rejeita PNG válido com dimensão acima de 4096 pixels', async () => {
  const wide = new PNG({ width: 4097, height: 1 });
  const within = new PNG({ width: 4096, height: 1 });
  records.push(
    { CPF: validCpf(303), Nome: 'Dimensão Permitida', 'D. NASC': null, UF: null, foto: PNG.sync.write(within) },
    { CPF: validCpf(304), Nome: 'Dimensão Excedida', 'D. NASC': null, UF: null, foto: PNG.sync.write(wide) }
  );
  assert.equal((await post('/consulta/cpf', { cpf: validCpf(303) })).status, 200);
  assert.equal((await post('/consulta/cpf', { cpf: validCpf(304) })).status, 503);
});

test('aceita quatro milhões de pixels e rejeita área maior', async () => {
  const within = new PNG({ width: 2000, height: 2000 });
  const above = new PNG({ width: 2001, height: 2000 });
  records.push(
    { CPF: validCpf(305), Nome: 'Área Permitida', 'D. NASC': null, UF: null, foto: PNG.sync.write(within) },
    { CPF: validCpf(306), Nome: 'Área Excedida', 'D. NASC': null, UF: null, foto: PNG.sync.write(above) }
  );
  assert.equal((await post('/consulta/cpf', { cpf: validCpf(305) })).status, 200);
  assert.equal((await post('/consulta/cpf', { cpf: validCpf(306) })).status, 503);
});

test('fotografia ausente é informada e fotografia incompatível falha explicitamente', async () => {
  records.push(
    { CPF: validCpf(312), Nome: 'Texto Vazio', 'D. NASC': null, UF: null, foto: '' },
    { CPF: validCpf(313), Nome: 'Bytes Vazios', 'D. NASC': null, UF: null, foto: Buffer.alloc(0) }
  );
  const absent = await post('/consulta/cpf', { cpf: '00000000272' });
  assert.equal(absent.status, 200);
  assert.equal(absent.body.foto, null);
  for (const cpf of [validCpf(312), validCpf(313)]) {
    const empty = await post('/consulta/cpf', { cpf });
    assert.equal(empty.status, 200);
    assert.equal(empty.body.foto, null);
    assert.equal(empty.body.bra, null);
  }
  const invalid = await post('/consulta/cpf', { cpf: '00000000353' });
  assert.equal(invalid.status, 503);
  assert.doesNotMatch(JSON.stringify(invalid.body), /Foto Inválida/);
  for (const cpf of ['00000000868', '00000000949', '00000001082']) {
    const result = await post('/consulta/cpf', { cpf });
    assert.equal(result.status, 503);
    assert.match(result.body.message, /fotografia/i);
    assert.equal(result.headers.get('cache-control'), 'no-store');
  }
  const corruptedMetadata = pngWithSize(1024);
  corruptedMetadata[bytes.length - 12 + 8] ^= 1;
  const duplicateHeader = Buffer.concat([bytes.subarray(0, 33), bytes.subarray(8, 33), bytes.subarray(33)]);
  records.push(
    { CPF: validCpf(309), Nome: 'Metadados Corrompidos', 'D. NASC': null, UF: null, foto: corruptedMetadata },
    { CPF: validCpf(310), Nome: 'Cabeçalho Duplicado', 'D. NASC': null, UF: null, foto: duplicateHeader }
  );
  assert.equal((await post('/consulta/cpf', { cpf: validCpf(309) })).status, 503);
  assert.equal((await post('/consulta/cpf', { cpf: validCpf(310) })).status, 503);
});

test('preserva a compatibilidade das fotografias JPEG já aceitas', async () => {
  const result = await post('/consulta/cpf', { cpf: '00000001244' });
  assert.equal(result.status, 200);
  assert.equal(result.body.foto, 'data:image/jpeg;base64,/9j/');
});

test('SMTP ausente não concede código nem libera rotas protegidas', async () => {
  const code = await post('/auth/code', { email: 'teste@example.invalid' });
  assert.equal(code.status, 503);
  assert.match(code.body.message, /SMTP não configurado/);
  const first = await post('/auth/member/first-access', { bra: 'BRA 0001', cpf: '00191' });
  assert.equal(first.status, 503);
  assert.match(first.body.message, /SMTP não configurado/);
  assert.equal((await post('/admin/associados/1/email', { email: 'teste@example.invalid' })).status, 401);
  const card = await fetch(`${base}/carteira`, { headers: { Origin: origin } });
  assert.equal(card.status, 401);
  assert.equal((await post('/consulta/cpf', { cpf: '00000000191' }, 'https://other.example.test')).status, 403);
});

test('SMTP parcialmente configurado falha em vez de desativar silenciosamente o envio', async () => {
  let closed = false;
  await assert.rejects(main({
    environment: {
      NODE_ENV: 'test',
      CARTEIRA_APP_ORIGIN: origin,
      CARTEIRA_INSECURE_LOCAL: 'true',
      CARTEIRA_PORT: '3001',
      CARTEIRA_SECRET: crypto.randomBytes(32).toString('hex'),
      CARTEIRA_SMTP_HOST: 'smtp.example.invalid'
    },
    poolFactory: () => ({ async end() { closed = true; } })
  }), /SMTP/i);
  assert.equal(closed, true);
});

test('consulta somente por CPF continua bloqueada em produção', async () => {
  await assert.rejects(main({
    environment: {
      NODE_ENV: 'production',
      CARTEIRA_APP_ORIGIN: 'https://example.invalid',
      CARTEIRA_TRUST_LOCAL_PROXY: 'true',
      CARTEIRA_ALLOW_CPF_ONLY: 'true'
    },
    poolFactory: () => { throw new Error('O banco não deve ser acessado.'); }
  }), /consulta por CPF/i);
});

function validCpf(number) {
  let value = String(number).padStart(9, '0');
  for (let length = 9; length < 11; length += 1) {
    let sum = 0;
    for (let index = 0; index < length; index += 1) {
      sum += Number(value[index]) * (length + 1 - index);
    }
    value += String((sum * 10) % 11 % 10);
  }
  return value;
}

async function withIsolatedLookup(run) {
  const { pool } = createSyntheticPool([]);
  const app = createCarteiraApp({
    pool, origin, secret: crypto.randomBytes(32), secureCookie: false, allowCpfOnly: true
  });
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const url = `http://127.0.0.1:${server.address().port}/consulta/cpf`;
  try {
    await run(async (cpf) => fetch(url, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ cpf })
    }));
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await pool.end();
  }
}

test('limita consultas por CPF e mantém no-store no bloqueio', async () => {
  await withIsolatedLookup(async (lookup) => {
    for (let index = 0; index < 5; index += 1) assert.equal((await lookup(validCpf(100))).status, 404);
    const limited = await lookup(validCpf(100));
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get('cache-control'), 'no-store');
  });
});

test('limita consultas por IP mesmo usando CPFs diferentes', async () => {
  await withIsolatedLookup(async (lookup) => {
    for (let index = 0; index < 50; index += 1) {
      assert.equal((await lookup(validCpf(200 + index))).status, 404);
    }
    assert.equal((await lookup(validCpf(250))).status, 429);
  });
});

async function withMemberApi(run) {
  const sent = [];
  const memberRecords = [
    { linha_planilha: 1, BRA: 'BRA 0100', CPF: '000.000.001-91', Nome: 'Primeiro Acesso', 'D. NASC': '01/01/2000', UF: 'SC', foto: image },
    { linha_planilha: 2, BRA: 'BRA 0200', CPF: '00000000272', Nome: 'Sem Conta', 'D. NASC': '02/02/2000', UF: 'PR', foto: null },
    { linha_planilha: 3, BRA: 'BRA 0300', CPF: '00000000353', Nome: 'E-mail Pendente', 'D. NASC': '03/03/2000', UF: 'SC', foto: null }
  ];
  const accounts = [
    { id: 1, member_id: 1, role: 'member', password_hash: null },
    { id: 3, member_id: 3, role: 'member', password_hash: null }
  ];
  const emails = [
    { email: 'primeiro@example.invalid', account_id: 1, state: 'verified' },
    { email: 'pendente@example.invalid', account_id: 3, state: 'pending' }
  ];
  const { pool } = createSyntheticPool(memberRecords, { accounts, emails });
  const app = createCarteiraApp({
    pool, origin, secret: crypto.randomBytes(32), secureCookie: false,
    mailer: { async sendCode(to, code) { sent.push({ to, code }); } }
  });
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, session) => {
    const headers = { Origin: origin };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (session) {
      headers.Cookie = session.cookie;
      if (session.csrf) headers['X-CSRF-Token'] = session.csrf;
    }
    const response = await fetch(`${baseUrl}${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await response.text();
    return { response, body: text ? JSON.parse(text) : null };
  };
  try {
    await run({ call, sent, emails });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await pool.end();
  }
}

test('primeiro acesso usa BRA, cinco dígitos do CPF, código por e-mail e senha individual', async () => {
  await withMemberApi(async ({ call, sent }) => {
    const wrongDigits = await call('POST', '/auth/member/first-access', { bra: 'BRA 0100', cpf: '00000' });
    assert.equal(wrongDigits.response.status, 202);
    const unknownBra = await call('POST', '/auth/member/first-access', { bra: 'BRA 9999', cpf: '00191' });
    assert.equal(unknownBra.response.status, 202);
    const noAccount = await call('POST', '/auth/member/first-access', { bra: 'BRA 0200', cpf: '00272' });
    assert.equal(noAccount.response.status, 202);
    assert.equal(new Set([wrongDigits.body.message, unknownBra.body.message, noAccount.body.message]).size, 1);
    assert.equal(sent.length, 0);

    const requested = await call('POST', '/auth/member/first-access', { bra: ' bra 0100 ', cpf: '00191' });
    assert.equal(requested.response.status, 202);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'primeiro@example.invalid');
    const code = sent[0].code;
    const wrongCode = code === '000000' ? '000001' : '000000';

    assert.equal((await call('POST', '/auth/member/login', { bra: 'BRA 0100', password: 'qualquer-senha' })).response.status, 401);
    assert.equal((await call('POST', '/auth/member/first-access/verify', {
      bra: 'BRA 0100', cpf: '00191', code, password: 'curta'
    })).response.status, 400);
    assert.equal((await call('POST', '/auth/member/first-access/verify', {
      bra: 'BRA 0100', cpf: '00191', code: wrongCode, password: 'senha-individual-nova'
    })).response.status, 401);

    const verified = await call('POST', '/auth/member/first-access/verify', {
      bra: 'BRA 0100', cpf: '00191', code, password: 'senha-individual-nova'
    });
    assert.equal(verified.response.status, 200);
    assert.equal(verified.body.role, 'member');
    const cookie = verified.response.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly; SameSite=Strict/i);
    const session = { cookie: cookie.split(';', 1)[0], csrf: verified.body.csrfToken };

    assert.equal((await call('POST', '/auth/member/first-access/verify', {
      bra: 'BRA 0100', cpf: '00191', code, password: 'senha-individual-nova'
    })).response.status, 401);

    const card = await call('GET', '/carteira', undefined, session);
    assert.equal(card.response.status, 200);
    assert.equal(card.body.nome, 'Primeiro Acesso');
    assert.equal(card.body.cpf, '00000000191');
    assert.equal(card.body.bra, 'BRA 0100');
    assert.equal(card.body.foto, image);
    assert.equal(card.response.headers.get('cache-control'), 'no-store');

    assert.equal((await call('POST', '/auth/logout', {}, { cookie: session.cookie })).response.status, 403);
    assert.equal((await call('POST', '/auth/logout', {}, session)).response.status, 204);
    assert.equal((await call('GET', '/carteira', undefined, session)).response.status, 401);

    assert.equal((await call('POST', '/auth/member/login', { bra: 'BRA 0100', password: 'senha-errada-longa' })).response.status, 401);
    const loggedIn = await call('POST', '/auth/member/login', { bra: 'bra 0100', password: 'senha-individual-nova' });
    assert.equal(loggedIn.response.status, 200);
    const newSession = {
      cookie: loggedIn.response.headers.get('set-cookie').split(';', 1)[0],
      csrf: loggedIn.body.csrfToken
    };
    assert.equal((await call('GET', '/carteira', undefined, newSession)).response.status, 200);

    const repeated = await call('POST', '/auth/member/first-access', { bra: 'BRA 0100', cpf: '00191' });
    assert.equal(repeated.response.status, 202);
    assert.equal(sent.length, 1);
  });
});

test('primeiro acesso confirma e-mail pendente cadastrado pela UCA', async () => {
  await withMemberApi(async ({ call, sent, emails }) => {
    assert.equal((await call('POST', '/auth/member/first-access', { bra: 'BRA 0300', cpf: '00353' })).response.status, 202);
    assert.equal(sent.at(-1).to, 'pendente@example.invalid');
    const verified = await call('POST', '/auth/member/first-access/verify', {
      bra: 'BRA 0300', cpf: '00353', code: sent.at(-1).code, password: 'senha-pendente-nova'
    });
    assert.equal(verified.response.status, 200);
    assert.deepEqual(emails.filter((row) => row.account_id === 3),
      [{ email: 'pendente@example.invalid', account_id: 3, state: 'verified' }]);
  });
});

test('tentativas de primeiro acesso e códigos incorretos são limitados', async () => {
  await withMemberApi(async ({ call, sent }) => {
    for (let index = 0; index < 5; index += 1) {
      assert.equal((await call('POST', '/auth/member/first-access', { bra: 'BRA 0100', cpf: '99999' })).response.status, 202);
    }
    assert.equal((await call('POST', '/auth/member/first-access', { bra: 'BRA 0100', cpf: '00191' })).response.status, 429);
    assert.equal(sent.length, 0);
    assert.equal((await call('POST', '/auth/member/first-access', { bra: 'BRA 0300', cpf: '00353' })).response.status, 202);
    const code = sent.at(-1).code;
    const wrongCode = code === '000000' ? '000001' : '000000';
    for (let index = 0; index < 5; index += 1) {
      assert.equal((await call('POST', '/auth/member/first-access/verify', {
        bra: 'BRA 0300', cpf: '00353', code: wrongCode, password: 'senha-pendente-nova'
      })).response.status, 401);
    }
    assert.equal((await call('POST', '/auth/member/first-access/verify', {
      bra: 'BRA 0300', cpf: '00353', code, password: 'senha-pendente-nova'
    })).response.status, 401);
  });
});
