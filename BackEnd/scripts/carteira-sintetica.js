const crypto = require('node:crypto');
const { PNG } = require('pngjs');
const { main } = require('../carteira-server');
const { hashPassword } = require('../carteira-security');

function createSyntheticPool(records, { accounts = [], emails = [] } = {}) {
  const rates = new Map();
  const codes = new Map();
  const sessions = new Map();
  const statements = [];
  let closed = false;

  function members() {
    records.forEach((row, index) => {
      if (row.linha_planilha === undefined) row.linha_planilha = index + 1;
    });
    return records;
  }

  function accountEmails(accountId) {
    return emails
      .filter((row) => row.account_id === accountId)
      .sort((left, right) => (right.state === 'verified') - (left.state === 'verified')
        || left.email.localeCompare(right.email));
  }

  async function run(sql, params = []) {
    const query = sql.replace(/\s+/g, ' ').trim();
    statements.push({ sql: query, params });
    if (query.startsWith('INSERT INTO carteira_rate_limits')) {
      const key = params[0].toString('hex');
      const previous = rates.get(key);
      const now = Date.now();
      rates.set(key, previous && previous.expires > now
        ? { attempts: previous.attempts + 1, expires: previous.expires }
        : { attempts: 1, expires: now + 15 * 60 * 1000 });
      return [{}];
    }
    if (query.startsWith('SELECT attempts FROM carteira_rate_limits')) {
      return [[{ attempts: rates.get(params[0].toString('hex')).attempts }]];
    }
    if (/^DELETE FROM carteira_(codes|sessions|rate_limits) WHERE expires_at <=/.test(query)) {
      for (const [key, value] of rates) if (value.expires <= Date.now()) rates.delete(key);
      for (const [key, value] of codes) if (value.expires <= Date.now()) codes.delete(key);
      for (const [key, value] of sessions) if (value.expires <= Date.now()) sessions.delete(key);
      return [{}];
    }
    if (query.startsWith('SELECT `Nome`, `CPF`') && /REPLACE\(REPLACE\(`CPF`/.test(query)) {
      return [members().filter((row) => row.CPF.replace(/[.-]/g, '') === params[0])];
    }
    if (query.startsWith('SELECT `Nome`, `CPF`') && /WHERE `linha_planilha` = \?$/.test(query)) {
      return [members().filter((row) => row.linha_planilha === params[0])];
    }
    if (/^SELECT m\.`linha_planilha` AS member_id/.test(query)) {
      const found = members()
        .filter((row) => String(row.BRA ?? '').trim().toUpperCase() === params[0])
        .slice(0, 2)
        .map((row) => {
          const account = accounts.find(
            (candidate) => candidate.member_id === row.linha_planilha && candidate.role === 'member'
          );
          return {
            member_id: row.linha_planilha,
            cpf: row.CPF ?? null,
            account_id: account ? account.id : null,
            password_hash: account ? account.password_hash : null
          };
        });
      return [found];
    }
    if (query.startsWith('SELECT email, state FROM carteira_emails WHERE account_id = ?')) {
      return [accountEmails(params[0]).slice(0, 1)];
    }
    if (query.startsWith('SELECT account_id FROM carteira_emails WHERE email = ?')) {
      return [emails.filter((row) => row.email === params[0])
        .map((row) => ({ account_id: row.account_id }))];
    }
    if (query.startsWith('INSERT INTO carteira_codes')) {
      codes.set(params[0].toString('hex'), {
        code_hash: params[1],
        account_id: params[2],
        attempts: 0,
        expires: Date.now() + 10 * 60 * 1000,
        used_at: null
      });
      return [{}];
    }
    if (query.startsWith('SELECT code_hash, account_id, attempts, used_at')) {
      const record = codes.get(params[0].toString('hex'));
      return [record ? [{ ...record, active: record.expires > Date.now() ? 1 : 0 }] : []];
    }
    if (query.startsWith('UPDATE carteira_codes SET attempts = attempts + 1')) {
      const record = codes.get(params[0].toString('hex'));
      if (record) record.attempts += 1;
      return [{}];
    }
    if (query.startsWith('UPDATE carteira_codes SET used_at = UTC_TIMESTAMP(3) WHERE email_hash = ?')) {
      const record = codes.get(params[0].toString('hex'));
      if (record) record.used_at = new Date();
      return [{}];
    }
    if (query.startsWith('UPDATE carteira_codes SET used_at = UTC_TIMESTAMP(3) WHERE account_id = ?')) {
      for (const record of codes.values()) {
        if (record.account_id === params[0] && !record.used_at) record.used_at = new Date();
      }
      return [{}];
    }
    if (query.startsWith('SELECT a.id, a.role, a.password_hash, e.state')) {
      const linked = emails.find((row) => row.email === params[0] && row.account_id === params[1]);
      const account = linked && accounts.find((candidate) => candidate.id === params[1]);
      return [account
        ? [{ id: account.id, role: account.role, password_hash: account.password_hash, state: linked.state }]
        : []];
    }
    if (query.startsWith("DELETE FROM carteira_emails WHERE account_id = ? AND state = 'verified'")) {
      for (let index = emails.length - 1; index >= 0; index -= 1) {
        if (emails[index].account_id === params[0] && emails[index].state === 'verified') {
          emails.splice(index, 1);
        }
      }
      return [{}];
    }
    if (query.startsWith("UPDATE carteira_emails SET state = 'verified'")) {
      const record = emails.find((row) => row.email === params[0] && row.account_id === params[1]);
      if (record) record.state = 'verified';
      return [{}];
    }
    if (query.startsWith('UPDATE carteira_accounts SET password_hash = ? WHERE id = ?')) {
      const account = accounts.find((row) => row.id === params[1]);
      if (account) account.password_hash = params[0];
      return [{}];
    }
    if (query.startsWith('SELECT password_hash FROM carteira_accounts WHERE id = ? AND role = ?')) {
      return [accounts.filter((row) => row.id === params[0] && row.role === params[1])
        .map((row) => ({ password_hash: row.password_hash }))];
    }
    if (query.startsWith('SELECT token_hash FROM carteira_sessions WHERE token_hash = ? AND account_id = ?')) {
      const record = sessions.get(params[0].toString('hex'));
      return [record && record.account_id === params[1] && record.expires > Date.now()
        ? [{ token_hash: params[0] }] : []];
    }
    if (query.startsWith('INSERT INTO carteira_sessions')) {
      sessions.set(params[0].toString('hex'), {
        account_id: params[1],
        auth_method: /'password'/.test(query) ? 'password' : 'email_code',
        csrf: params[2],
        expires: Date.now() + 8 * 60 * 60 * 1000
      });
      return [{}];
    }
    if (query.startsWith('SELECT s.account_id, s.csrf_token, s.auth_method')) {
      const record = sessions.get(params[0].toString('hex'));
      if (!record || record.expires <= Date.now()) return [[]];
      const account = accounts.find((row) => row.id === record.account_id);
      if (!account) return [[]];
      return [[{
        account_id: record.account_id,
        csrf_token: record.csrf,
        auth_method: record.auth_method,
        role: account.role,
        member_id: account.member_id ?? null
      }]];
    }
    if (query.startsWith('DELETE FROM carteira_sessions WHERE account_id = ?')) {
      for (const [key, value] of sessions) if (value.account_id === params[0]) sessions.delete(key);
      return [{}];
    }
    if (query.startsWith('DELETE FROM carteira_sessions WHERE token_hash = ?')) {
      sessions.delete(params[0].toString('hex'));
      return [{}];
    }
    throw new Error('SQL sintético inesperado.');
  }

  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    execute: run
  };
  const pool = {
    async query(sql) {
      if (!/^SELECT .* LIMIT 0$/.test(sql)) throw new Error('Consulta sintética inesperada.');
      return [[]];
    },
    execute: run,
    async getConnection() { return connection; },
    async end() { closed = true; }
  };
  return { pool, statements, isClosed: () => closed };
}

if (require.main === module) {
  const image = new PNG({ width: 8, height: 8 });
  image.data.fill(255);
  const records = [{
    linha_planilha: 1,
    BRA: 'BRA 0001',
    CPF: '00000000191',
    Nome: 'Pessoa Sintética',
    'D. NASC': '01/01/2000',
    UF: 'SC',
    foto: null
  }, {
    linha_planilha: 2,
    BRA: 'BRA 0002',
    CPF: '00000000515',
    Nome: 'Pessoa Sintética com Foto',
    'D. NASC': '01/01/2000',
    UF: 'SC',
    foto: PNG.sync.write(image)
  }];
  const demoPassword = 'senha-sintetica-demo';
  hashPassword(demoPassword, 10).then((demoHash) => {
    const accounts = [
      { id: 1, member_id: 1, role: 'member', password_hash: null },
      { id: 2, member_id: 2, role: 'member', password_hash: demoHash }
    ];
    const emails = [
      { email: 'bra0001@example.invalid', account_id: 1, state: 'verified' },
      { email: 'bra0002@example.invalid', account_id: 2, state: 'verified' }
    ];
    const { pool } = createSyntheticPool(records, { accounts, emails });
    return main({
      environment: {
        NODE_ENV: 'test',
        CARTEIRA_APP_ORIGIN: process.env.CARTEIRA_APP_ORIGIN || 'http://127.0.0.1:5173',
        CARTEIRA_INSECURE_LOCAL: 'true',
        CARTEIRA_ALLOW_CPF_ONLY: 'true',
        CARTEIRA_PORT: '3001',
        CARTEIRA_SECRET: crypto.randomBytes(32).toString('hex'),
        CARTEIRA_SMTP_HOST: 'sintetico.invalid'
      },
      poolFactory: () => pool,
      mailerFactory: () => ({
        async sendCode(to, code) {
          console.log(`Código sintético para ${to}: ${code}`);
        },
        close() {}
      })
    }).then(() => {
      console.log('Modo sintético: nenhum banco MySQL é utilizado e nenhum e-mail é enviado.');
      console.log('Primeiro acesso: BRA "BRA 0001", CPF final "00191"; o código aparece neste terminal.');
      console.log(`Acesso recorrente: BRA "BRA 0002", senha "${demoPassword}".`);
    });
  }).catch(() => {
    console.error('Não foi possível iniciar a API sintética da carteira.');
    process.exitCode = 1;
  });
}

module.exports = { createSyntheticPool };
