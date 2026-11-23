const assert = require('node:assert/strict');
const { test } = require('node:test');
const { validateAssociado, createAssociado } = require('../associados-registration');

const member = { name: ' Pessoa de teste ', birthDate: '01/02/2000', bra: 'BRA TESTE', state: 'sc' };

test('valida dados e preserva o formato usado para autenticação', () => {
  assert.deepEqual(validateAssociado(member), {
    name: 'Pessoa de teste', birthDate: '01/02/2000', bra: 'BRA TESTE', state: 'SC'
  });
  for (const invalid of [
    { ...member, birthDate: '31/02/2000' }, { ...member, birthDate: '2000-02-01' },
    { ...member, state: 'XX' }, { ...member, bra: 'ADMBRA 0460' },
    { ...member, name: ' ' }, { ...member, role: 'admin' }
  ]) assert.throws(() => validateAssociado(invalid));
});

test('insere com parâmetros e reverte BRA duplicado', async () => {
  let duplicate = false;
  const calls = [];
  const connection = {
    async beginTransaction() { calls.push('begin'); },
    async query() { return [[{ linha_planilha: 4 }]]; },
    async execute(sql, params) {
      calls.push({ sql, params });
      return sql.startsWith('SELECT') ? [duplicate ? [{}] : []] : [{}];
    },
    async commit() { calls.push('commit'); },
    async rollback() { calls.push('rollback'); },
    release() { calls.push('release'); }
  };
  const pool = { async getConnection() { return connection; } };
  const valid = validateAssociado(member);
  await createAssociado(pool, valid);
  assert.deepEqual(calls.find((call) => call.sql?.startsWith('INSERT')).params,
    [5, valid.bra, valid.name, valid.birthDate, valid.state]);
  assert.ok(calls.includes('commit'));
  duplicate = true;
  await assert.rejects(createAssociado(pool, valid), { code: 'ASSOCIADO_DUPLICATE' });
  assert.ok(calls.includes('rollback'));
});
