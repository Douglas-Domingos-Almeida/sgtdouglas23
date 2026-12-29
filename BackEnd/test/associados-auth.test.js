const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { authenticateAssociado } = require('../associados-auth');
const { loadOptionalAdminConfig } = require('../admin-config');
const { hashPassword } = require('../carteira-security');

function adminConfig(username = 'admin-individual', password = 'senha-sintetica-administrativa') {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return { username, passwordHash: `scrypt$${salt.toString('hex')}$${hash.toString('hex')}` };
}

function poolFor(rows) {
  return {
    async execute(query, parameters) {
      assert.match(query, /BINARY m\.`D\. NASC` = BINARY \?/);
      assert.match(query, /`ABRAM_SC`\.`carteira_accounts`/);
      assert.match(query, /a\.password_hash IS NOT NULL/);
      assert.deepEqual(parameters, [parameters[0]]);
      return [rows.filter((row) => row.date === parameters[0])];
    }
  };
}

test('associados usam senha individual; BRA e nascimento não autenticam sozinhos', async () => {
  const password = 'senha-individual-forte';
  const hash = await hashPassword(password, 10);
  const pool = poolFor([
    { date: '01/02/2000', BRA: 'ADMBRA 0460', linha_planilha: 2, password_hash: hash },
    { date: '02/03/2001', BRA: 'BRA 0001', linha_planilha: 3, password_hash: hash }
  ]);
  assert.equal(await authenticateAssociado(pool, '01/02/2000', 'ADMBRA 0460'), null);
  assert.equal(await authenticateAssociado(pool, '01/02/2000', password), null);
  assert.equal(await authenticateAssociado(poolFor([{ date: '01/02/2000', BRA: 'admbra 0460', linha_planilha: 2, password_hash: hash }]), '01/02/2000', password), null);
  assert.equal(await authenticateAssociado(pool, '02/03/2001', 'BRA 0001'), null);
  assert.equal(await authenticateAssociado(pool, '02/03/2001', 'senha-incorreta'), null);
  assert.deepEqual(await authenticateAssociado(pool, '02/03/2001', password),
    { username: '02/03/2001', memberId: 3, role: 'member' });
  assert.equal(await authenticateAssociado(pool, '01/02/2000 ', 'ADMBRA 0460'), null);
  assert.equal(await authenticateAssociado(pool, '01/02/2000', 'admbra 0460'), null);
  assert.equal(await authenticateAssociado(pool, '', ''), null);
  assert.equal(await authenticateAssociado(poolFor([]), 'x', 'senha-individual-forte'), null);
});

test('admin individual usa scrypt e não consulta o cadastro nem aceita senha cadastral', async () => {
  const pool = { async execute() { assert.fail('admin individual não deve consultar associados'); } };
  const config = adminConfig();
  assert.deepEqual(await authenticateAssociado(pool, config.username, 'senha-sintetica-administrativa', config),
    { username: config.username, memberId: `admin:${config.username}`, role: 'admin' });
  assert.equal(await authenticateAssociado(pool, config.username, 'senha-incorreta', config), null);
  assert.equal(await authenticateAssociado(pool, config.username, 'ADMBRA 0460', config), null);
  assert.equal(await authenticateAssociado(pool, config.username, 'senha-sintetica-administrativa',
    { username: config.username, passwordHash: 'invalid' }), null);
});

test('configuração administrativa ausente não impede membro com senha individual', async () => {
  const password = 'senha-individual-forte';
  const hash = await hashPassword(password, 10);
  const pool = poolFor([
    { date: '01/02/2000', BRA: 'ADMBRA 0460', linha_planilha: 2, password_hash: hash },
    { date: '02/03/2001', BRA: 'BRA 0001', linha_planilha: 3, password_hash: hash }
  ]);
  assert.equal(await authenticateAssociado(pool, '01/02/2000', password, null), null);
  assert.deepEqual(await authenticateAssociado(pool, '02/03/2001', password, null),
    { username: '02/03/2001', memberId: 3, role: 'member' });
  const collidingConfig = adminConfig('02/03/2001');
  assert.deepEqual(await authenticateAssociado(pool, '02/03/2001', password, collidingConfig),
    { username: '02/03/2001', memberId: 3, role: 'member' });
});

test('configuração opcional aceita ambiente ou arquivo e mantém ausência sem erro', () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'uca-admin-optional-'));
  const configPath = path.join(temporary, 'admin.json');
  const config = adminConfig();
  try {
    assert.equal(loadOptionalAdminConfig({ UCA_ADMIN_CONFIG_FILE: configPath }), null);
    fs.writeFileSync(configPath, JSON.stringify(config));
    assert.deepEqual(loadOptionalAdminConfig({ UCA_ADMIN_CONFIG_FILE: configPath }), config);
    assert.deepEqual(loadOptionalAdminConfig({
      ADMIN_USERNAME: config.username, ADMIN_PASSWORD_HASH: config.passwordHash
    }), config);
    assert.throws(() => loadOptionalAdminConfig({ ADMIN_USERNAME: config.username }), /em conjunto/);
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
});

test('credenciais duplicadas não autenticam e erros de banco são propagados', async () => {
  const password = 'senha-individual-forte';
  const hash = await hashPassword(password, 10);
  const row = { date: '01/02/2000', BRA: 'BRA 0001', linha_planilha: 3, password_hash: hash };
  assert.equal(await authenticateAssociado(poolFor([row, row]), row.date, password), null);
  assert.equal(await authenticateAssociado(poolFor([]), row.date, password), null);
  await assert.rejects(authenticateAssociado({
    async execute() { throw new Error('banco indisponível'); }
  }, row.date, password), /banco indisponível/);
  await assert.rejects(authenticateAssociado({
    async execute() { throw Object.assign(new Error('tabela ausente'), { code: 'ER_NO_SUCH_TABLE' }); }
  }, row.date, password), (error) => error.code === 'MEMBER_AUTH_UNAVAILABLE');
  await assert.rejects(authenticateAssociado(poolFor([{ ...row, linha_planilha: 'inválido' }]), row.date, password), /identificador do associado é inválido/);
});

test('mesma data não escolhe arbitrariamente membros e exige senha correspondente única', async () => {
  const first = 'primeira-senha-individual';
  const second = 'segunda-senha-individual';
  const date = '01/02/2000';
  const rows = [
    { date, BRA: 'BRA 0001', linha_planilha: 3, password_hash: await hashPassword(first, 10) },
    { date, BRA: 'BRA 0002', linha_planilha: 4, password_hash: await hashPassword(second, 10) }
  ];
  assert.equal((await authenticateAssociado(poolFor(rows), date, second)).memberId, 4);
  assert.equal(await authenticateAssociado(poolFor(rows), date, 'senha-desconhecida'), null);
  assert.equal(await authenticateAssociado(poolFor([{ ...rows[0] }, { ...rows[1], password_hash: rows[0].password_hash }]), date, first), null);
});
