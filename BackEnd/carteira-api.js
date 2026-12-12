const crypto = require('node:crypto');
const zlib = require('node:zlib');
const express = require('express');
const { PNG } = require('pngjs');
const CrcCalculator = require('pngjs/lib/crc');
const { normalizeCpf, isValidCpf } = require('./carteira-cpf');
const { normalizeBra } = require('./carteira-bra');
const { parseImageDataUrl } = require('./image-storage');
const { normalizeEmail, hmac, hashToken, equalHash, hashPassword, verifyPassword } = require('./carteira-security');

const dummyPasswordHash = `scrypt$${'0'.repeat(32)}$${'0'.repeat(128)}`;

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function cardPhoto(value) {
  if (value === null || value === '' || (Buffer.isBuffer(value) && value.length === 0)) return null;
  const maximumSize = 2 * 1024 * 1024;
  const maximumEncodedSize = Math.ceil(maximumSize / 3) * 4;
  const invalidPhoto = () => new RequestError(503, 'A fotografia cadastrada não está disponível.');
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  let bytes;
  if (Buffer.isBuffer(value) && value.subarray(0, 8).equals(signature)) {
    bytes = value;
  } else {
    if (Buffer.isBuffer(value) && value.length > maximumEncodedSize + 30) throw invalidPhoto();
    const text = Buffer.isBuffer(value) ? value.toString('utf8') : value;
    if (typeof text !== 'string' || text.length > maximumEncodedSize + 30) throw invalidPhoto();
    if (/^data:image\/(?:jpeg|webp);base64,/.test(text)) {
      const parsed = parseImageDataUrl(text, ['image/jpeg', 'image/webp'], maximumSize);
      if (parsed.error) throw invalidPhoto();
      return text;
    }
    const encoded = text.startsWith('data:image/png;base64,')
      ? text.slice('data:image/png;base64,'.length) : text;
    if (encoded.length > maximumEncodedSize
      || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw invalidPhoto();
    bytes = Buffer.from(encoded, 'base64');
    const canonical = bytes.toString('base64');
    if (encoded !== canonical && encoded !== canonical.replace(/=+$/, '')) throw invalidPhoto();
  }
  if (bytes.length > maximumSize || bytes.length < 33 || !bytes.subarray(0, 8).equals(signature)
    || bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR') {
    throw invalidPhoto();
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (!width || !height || width > 4096 || height > 4096 || width * height > 4000000) {
    throw invalidPhoto();
  }
  const chunks = [];
  for (let offset = 8; offset < bytes.length;) {
    if (offset + 12 > bytes.length) throw invalidPhoto();
    const length = bytes.readUInt32BE(offset);
    if (length > bytes.length - offset - 12) throw invalidPhoto();
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    if (type === 'IHDR' && offset !== 8) throw invalidPhoto();
    const expectedCrc = bytes.readInt32BE(offset + 8 + length);
    if (CrcCalculator.crc32(bytes.subarray(offset + 4, offset + 8 + length)) !== expectedCrc) {
      throw invalidPhoto();
    }
    if (type === 'IDAT') {
      chunks.push(bytes.subarray(offset + 8, offset + 8 + length));
    }
    offset += length + 12;
  }
  try {
    zlib.inflateSync(Buffer.concat(chunks), { maxOutputLength: 36 * 1024 * 1024 });
    PNG.sync.read(bytes, { checkCRC: true });
  } catch {
    throw invalidPhoto();
  }
  return `data:image/png;base64,${bytes.toString('base64')}`;
}

function fields(body, required, optional = []) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).some((key) => !required.includes(key) && !optional.includes(key))
    || required.some((key) => !Object.hasOwn(body, key))) {
    throw new RequestError(400, 'Dados da solicitação inválidos.');
  }
}

function emailValue(value) {
  try {
    return normalizeEmail(value);
  } catch {
    throw new RequestError(400, 'E-mail inválido.');
  }
}

function cpfValue(value) {
  try {
    return normalizeCpf(value);
  } catch {
    throw new RequestError(400, 'CPF inválido.');
  }
}

function braValue(value) {
  try {
    return normalizeBra(value);
  } catch {
    throw new RequestError(400, 'BRA inválido.');
  }
}

function cpfDigitsValue(value) {
  if (typeof value !== 'string' || !/^\d{5}$/.test(value)) {
    throw new RequestError(400, 'Informe os cinco últimos dígitos do CPF.');
  }
  return value;
}

function memberId(value) {
  if (!/^[1-9]\d{0,9}$/.test(value)) throw new RequestError(400, 'Identificador inválido.');
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result > 4294967295) {
    throw new RequestError(400, 'Identificador inválido.');
  }
  return result;
}

async function transaction(pool, operation) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await operation(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function cleanupExpired(pool) {
  await pool.execute('DELETE FROM carteira_codes WHERE expires_at <= UTC_TIMESTAMP(3)');
  await pool.execute('DELETE FROM carteira_sessions WHERE expires_at <= UTC_TIMESTAMP(3)');
  await pool.execute('DELETE FROM carteira_rate_limits WHERE expires_at <= UTC_TIMESTAMP(3)');
}

function createCarteiraApp({ pool, mailer = null, origin, secret, secureCookie = true, trustLocalProxy = false, allowCpfOnly = false }) {
  if (!pool || (mailer !== null && typeof mailer.sendCode !== 'function')
    || !Buffer.isBuffer(secret) || secret.length !== 32) {
    throw new Error('Configuração da API da carteira inválida.');
  }
  let allowedOrigin;
  try {
    const parsed = new URL(origin);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== origin) throw new Error();
    allowedOrigin = parsed.origin;
  } catch {
    throw new Error('Origem da API da carteira inválida.');
  }
  if (typeof secureCookie !== 'boolean' || typeof trustLocalProxy !== 'boolean' || typeof allowCpfOnly !== 'boolean'
    || (allowedOrigin.startsWith('https:') && !secureCookie)) {
    throw new Error('Cookies seguros são obrigatórios para origens HTTPS.');
  }

  const app = express();
  app.disable('x-powered-by');
  if (trustLocalProxy) app.set('trust proxy', 'loopback');
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('Vary', 'Origin');
    if (req.headers.origin && req.headers.origin !== allowedOrigin) {
      return res.status(403).json({ message: 'Origem não autorizada.' });
    }
    if (req.headers.origin === allowedOrigin) {
      res.set('Access-Control-Allow-Origin', allowedOrigin);
      res.set('Access-Control-Allow-Credentials', 'true');
      res.set('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token');
      res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin !== allowedOrigin) {
      return res.status(403).json({ message: 'Origem não autorizada.' });
    }
    return next();
  });
  app.use(express.json({ limit: '3mb', strict: true }));

  const route = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);

  async function checkRate(req, email, action, limit, ipLimit = limit) {
    const address = req.ip || 'unknown';
    const buckets = [
      { key: hmac(secret, `rate-${action}-email`, email), limit },
      { key: hmac(secret, `rate-${action}-ip`, address), limit: ipLimit }
    ].sort((a, b) => Buffer.compare(a.key, b.key));
    const accepted = await transaction(pool, async (connection) => {
      let permitted = true;
      for (const bucket of buckets) {
        await connection.execute(
          `INSERT INTO carteira_rate_limits (bucket, attempts, expires_at)
           VALUES (?, 1, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 15 MINUTE))
           ON DUPLICATE KEY UPDATE
             attempts = IF(expires_at <= UTC_TIMESTAMP(3), 1, attempts + 1),
             expires_at = IF(expires_at <= UTC_TIMESTAMP(3),
               DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 15 MINUTE), expires_at)`,
          [bucket.key]
        );
        const [rows] = await connection.execute(
          'SELECT attempts FROM carteira_rate_limits WHERE bucket = ? FOR UPDATE', [bucket.key]
        );
        if (rows[0].attempts > bucket.limit) permitted = false;
      }
      return permitted;
    });
    if (!accepted) throw new RequestError(429, 'Muitas tentativas. Aguarde antes de tentar novamente.');
  }

  function getToken(req) {
    const match = (req.headers.cookie || '').match(/(?:^|;\s*)uca_carteira_session=([a-f0-9]{64})(?:;|$)/);
    return match ? match[1] : '';
  }

  async function requireSession(req, role) {
    const token = getToken(req);
    if (!token) throw new RequestError(401, 'Autenticação necessária.');
    const [rows] = await pool.execute(
      `SELECT s.account_id, s.csrf_token, s.auth_method, a.role, a.member_id
       FROM carteira_sessions s JOIN carteira_accounts a ON a.id = s.account_id
       WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP(3)`,
      [hashToken(token)]
    );
    if (rows.length !== 1) throw new RequestError(401, 'Sessão inválida ou expirada.');
    const session = rows[0];
    if (role && session.role !== role) throw new RequestError(403, 'Acesso não autorizado.');
    if (!['GET', 'HEAD'].includes(req.method)) {
      const actual = typeof req.headers['x-csrf-token'] === 'string'
        ? Buffer.from(req.headers['x-csrf-token']) : Buffer.alloc(0);
      if (!equalHash(actual, Buffer.from(session.csrf_token))) {
        throw new RequestError(403, 'Solicitação não autorizada.');
      }
    }
    return { ...session, token };
  }

  app.post('/auth/code', route(async (req, res) => {
    fields(req.body, ['email']);
    const email = emailValue(req.body.email);
    if (!mailer) throw new RequestError(503, 'Envio de código indisponível: SMTP não configurado.');
    await checkRate(req, email, 'request', 5);
    const code = String(crypto.randomInt(1000000)).padStart(6, '0');
    const emailHash = hmac(secret, 'email', email);
    const codeHash = hmac(secret, 'code', `${email}\0${code}`);
    await transaction(pool, async (connection) => {
      const [accounts] = await connection.execute(
        'SELECT account_id FROM carteira_emails WHERE email = ?', [email]
      );
      await connection.execute(
        `INSERT INTO carteira_codes (email_hash, code_hash, account_id, attempts, expires_at, used_at)
         VALUES (?, ?, ?, 0, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 10 MINUTE), NULL)
         ON DUPLICATE KEY UPDATE code_hash = VALUES(code_hash), account_id = VALUES(account_id),
           attempts = 0, expires_at = VALUES(expires_at), used_at = NULL`,
        [emailHash, codeHash, accounts.length === 1 ? accounts[0].account_id : null]
      );
    });
    await mailer.sendCode(email, code);
    res.status(202).json({ message: 'Se o endereço puder receber mensagens, enviaremos um código.' });
  }));

  app.post('/auth/verify', route(async (req, res) => {
    fields(req.body, ['email', 'code'], ['password']);
    const email = emailValue(req.body.email);
    if (typeof req.body.code !== 'string' || !/^\d{6}$/.test(req.body.code)
      || (Object.hasOwn(req.body, 'password') && typeof req.body.password !== 'string')) {
      throw new RequestError(400, 'Dados de acesso inválidos.');
    }
    await checkRate(req, email, 'verify', 20);
    const token = crypto.randomBytes(32).toString('hex');
    const csrf = crypto.randomBytes(32).toString('hex');
    const result = await transaction(pool, async (connection) => {
      const [codes] = await connection.execute(
        `SELECT code_hash, account_id, attempts, used_at,
           expires_at > UTC_TIMESTAMP(3) AS active
         FROM carteira_codes WHERE email_hash = ? FOR UPDATE`,
        [hmac(secret, 'email', email)]
      );
      const record = codes[0];
      if (!record || record.used_at || !record.active || record.attempts >= 5) return null;
      const [accounts] = await connection.execute(
        `SELECT a.id, a.role, a.password_hash, e.state
         FROM carteira_emails e JOIN carteira_accounts a ON a.id = e.account_id
         WHERE e.email = ? AND a.id = ? FOR UPDATE`,
        [email, record.account_id]
      );
      const account = accounts[0];
      const correct = equalHash(record.code_hash, hmac(secret, 'code', `${email}\0${req.body.code}`));
      const passwordValid = account?.role !== 'admin'
        || await verifyPassword(req.body.password, account.password_hash);
      if (!account || !correct || !passwordValid) {
        await connection.execute(
          'UPDATE carteira_codes SET attempts = attempts + 1 WHERE email_hash = ?',
          [hmac(secret, 'email', email)]
        );
        return null;
      }
      if (account.state === 'pending') {
        await connection.execute(
          "DELETE FROM carteira_emails WHERE account_id = ? AND state = 'verified'", [account.id]
        );
        await connection.execute(
          "UPDATE carteira_emails SET state = 'verified' WHERE email = ? AND account_id = ?",
          [email, account.id]
        );
        await connection.execute('DELETE FROM carteira_sessions WHERE account_id = ?', [account.id]);
      }
      await connection.execute(
        'UPDATE carteira_codes SET used_at = UTC_TIMESTAMP(3) WHERE email_hash = ?',
        [hmac(secret, 'email', email)]
      );
      await connection.execute(
        `INSERT INTO carteira_sessions (token_hash, account_id, auth_method, csrf_token, expires_at)
         VALUES (?, ?, 'email_code', ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 8 HOUR))`,
        [hashToken(token), account.id, csrf]
      );
      return account.role;
    });
    if (!result) throw new RequestError(401, 'Código ou credenciais inválidos.');
    res.cookie('uca_carteira_session', token, {
      httpOnly: true, secure: secureCookie, sameSite: 'strict', path: '/', maxAge: 8 * 60 * 60 * 1000
    });
    res.json({ authenticated: true, role: result, csrfToken: csrf });
  }));

  app.get('/auth/session', route(async (req, res) => {
    const session = await requireSession(req);
    res.json({ authenticated: true, role: session.role, csrfToken: session.csrf_token,
      authMethod: session.auth_method });
  }));

  app.post('/auth/logout', route(async (req, res) => {
    const session = await requireSession(req);
    await pool.execute('DELETE FROM carteira_sessions WHERE token_hash = ?', [hashToken(session.token)]);
    res.clearCookie('uca_carteira_session', { httpOnly: true, secure: secureCookie, sameSite: 'strict', path: '/' });
    res.status(204).end();
  }));

  async function memberByBra(connection, bra) {
    const [rows] = await connection.execute(
      `SELECT m.\`linha_planilha\` AS member_id, m.\`CPF\` AS cpf, a.id AS account_id, a.password_hash
       FROM \`Associados\` m
       LEFT JOIN carteira_accounts a ON a.member_id = m.\`linha_planilha\` AND a.role = 'member'
       WHERE UPPER(TRIM(m.\`BRA\`)) = ? LIMIT 2 FOR UPDATE`,
      [bra]
    );
    return rows.length === 1 ? rows[0] : null;
  }

  function firstAccessEligible(record, digits) {
    if (!record || !record.account_id || record.password_hash !== null) return false;
    let cpf;
    try {
      cpf = normalizeCpf(record.cpf);
    } catch {
      return false;
    }
    return cpf.slice(-5) === digits;
  }

  async function accountEmail(connection, accountId) {
    const [emails] = await connection.execute(
      `SELECT email, state FROM carteira_emails WHERE account_id = ?
       ORDER BY state = 'verified' DESC, email LIMIT 1 FOR UPDATE`,
      [accountId]
    );
    return emails.length === 1 ? emails[0] : null;
  }

  app.post('/auth/member/first-access', route(async (req, res) => {
    fields(req.body, ['bra', 'cpf']);
    const bra = braValue(req.body.bra);
    const digits = cpfDigitsValue(req.body.cpf);
    if (!mailer) throw new RequestError(503, 'Envio de código indisponível: SMTP não configurado.');
    await checkRate(req, bra, 'first-access', 5, 20);
    const code = String(crypto.randomInt(1000000)).padStart(6, '0');
    const target = await transaction(pool, async (connection) => {
      const record = await memberByBra(connection, bra);
      if (!firstAccessEligible(record, digits)) return null;
      const registered = await accountEmail(connection, record.account_id);
      if (!registered) return null;
      await connection.execute(
        `INSERT INTO carteira_codes (email_hash, code_hash, account_id, attempts, expires_at, used_at)
         VALUES (?, ?, ?, 0, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 10 MINUTE), NULL)
         ON DUPLICATE KEY UPDATE code_hash = VALUES(code_hash), account_id = VALUES(account_id),
           attempts = 0, expires_at = VALUES(expires_at), used_at = NULL`,
        [hmac(secret, 'email', registered.email), hmac(secret, 'code', `${registered.email}\0${code}`), record.account_id]
      );
      return registered.email;
    });
    if (target) await mailer.sendCode(target, code);
    res.status(202).json({ message: 'Se os dados estiverem corretos, enviaremos um código ao e-mail validado pela UCA.' });
  }));

  app.post('/auth/member/first-access/verify', route(async (req, res) => {
    fields(req.body, ['bra', 'cpf', 'code', 'password']);
    const bra = braValue(req.body.bra);
    const digits = cpfDigitsValue(req.body.cpf);
    if (typeof req.body.code !== 'string' || !/^\d{6}$/.test(req.body.code)) {
      throw new RequestError(400, 'Dados de acesso inválidos.');
    }
    if (typeof req.body.password !== 'string' || req.body.password.length < 10
      || req.body.password.length > 1024) {
      throw new RequestError(400, 'A senha deve ter entre 10 e 1024 caracteres.');
    }
    await checkRate(req, bra, 'first-verify', 20);
    const passwordHash = await hashPassword(req.body.password, 10);
    const token = crypto.randomBytes(32).toString('hex');
    const csrf = crypto.randomBytes(32).toString('hex');
    const created = await transaction(pool, async (connection) => {
      const record = await memberByBra(connection, bra);
      if (!firstAccessEligible(record, digits)) return null;
      const registered = await accountEmail(connection, record.account_id);
      if (!registered) return null;
      const emailHash = hmac(secret, 'email', registered.email);
      const [codes] = await connection.execute(
        `SELECT code_hash, account_id, attempts, used_at,
           expires_at > UTC_TIMESTAMP(3) AS active
         FROM carteira_codes WHERE email_hash = ? FOR UPDATE`,
        [emailHash]
      );
      const issued = codes[0];
      if (!issued || issued.used_at || !issued.active || issued.attempts >= 5
        || issued.account_id !== record.account_id) return null;
      if (!equalHash(issued.code_hash, hmac(secret, 'code', `${registered.email}\0${req.body.code}`))) {
        await connection.execute(
          'UPDATE carteira_codes SET attempts = attempts + 1 WHERE email_hash = ?', [emailHash]
        );
        return null;
      }
      await connection.execute(
        'UPDATE carteira_codes SET used_at = UTC_TIMESTAMP(3) WHERE email_hash = ?', [emailHash]
      );
      await connection.execute(
        'UPDATE carteira_accounts SET password_hash = ? WHERE id = ?',
        [passwordHash, record.account_id]
      );
      if (registered.state === 'pending') {
        await connection.execute(
          "DELETE FROM carteira_emails WHERE account_id = ? AND state = 'verified'", [record.account_id]
        );
        await connection.execute(
          "UPDATE carteira_emails SET state = 'verified' WHERE email = ? AND account_id = ?",
          [registered.email, record.account_id]
        );
      }
      await connection.execute('DELETE FROM carteira_sessions WHERE account_id = ?', [record.account_id]);
      await connection.execute(
        `INSERT INTO carteira_sessions (token_hash, account_id, auth_method, csrf_token, expires_at)
         VALUES (?, ?, 'password', ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 8 HOUR))`,
        [hashToken(token), record.account_id, csrf]
      );
      return true;
    });
    if (!created) throw new RequestError(401, 'Dados de primeiro acesso ou código inválidos.');
    res.cookie('uca_carteira_session', token, {
      httpOnly: true, secure: secureCookie, sameSite: 'strict', path: '/', maxAge: 8 * 60 * 60 * 1000
    });
    res.json({ authenticated: true, role: 'member', csrfToken: csrf });
  }));

  app.post('/auth/member/login', route(async (req, res) => {
    fields(req.body, ['bra', 'password']);
    const bra = braValue(req.body.bra);
    if (typeof req.body.password !== 'string' || req.body.password.length > 1024) {
      throw new RequestError(400, 'Dados de acesso inválidos.');
    }
    await checkRate(req, bra, 'member-login', 5, 50);
    const token = crypto.randomBytes(32).toString('hex');
    const csrf = crypto.randomBytes(32).toString('hex');
    const created = await transaction(pool, async (connection) => {
      const record = await memberByBra(connection, bra);
      const matches = await verifyPassword(req.body.password, record?.password_hash || dummyPasswordHash);
      if (!record?.account_id || !record.password_hash || !matches) return null;
      await connection.execute(
        `INSERT INTO carteira_sessions (token_hash, account_id, auth_method, csrf_token, expires_at)
         VALUES (?, ?, 'password', ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 8 HOUR))`,
        [hashToken(token), record.account_id, csrf]
      );
      return true;
    });
    if (!created) throw new RequestError(401, 'BRA ou senha inválidos.');
    res.cookie('uca_carteira_session', token, {
      httpOnly: true, secure: secureCookie, sameSite: 'strict', path: '/', maxAge: 8 * 60 * 60 * 1000
    });
    res.json({ authenticated: true, role: 'member', csrfToken: csrf });
  }));

  app.post('/auth/member/password', route(async (req, res) => {
    const session = await requireSession(req, 'member');
    fields(req.body, ['currentPassword', 'newPassword']);
    if (typeof req.body.currentPassword !== 'string' || req.body.currentPassword.length > 1024) {
      throw new RequestError(400, 'Senha atual inválida.');
    }
    if (typeof req.body.newPassword !== 'string' || req.body.newPassword.length < 10
      || req.body.newPassword.length > 1024) {
      throw new RequestError(400, 'A nova senha deve ter entre 10 e 1024 caracteres.');
    }
    await checkRate(req, String(session.account_id), 'password-change', 5);
    const newHash = await hashPassword(req.body.newPassword, 10);
    await transaction(pool, async (connection) => {
      const [accounts] = await connection.execute(
        'SELECT password_hash FROM carteira_accounts WHERE id = ? AND role = ? FOR UPDATE',
        [session.account_id, 'member']
      );
      const [sessions] = await connection.execute(
        'SELECT token_hash FROM carteira_sessions WHERE token_hash = ? AND account_id = ? AND expires_at > UTC_TIMESTAMP(3) FOR UPDATE',
        [hashToken(session.token), session.account_id]
      );
      if (!accounts.length || !sessions.length) throw new RequestError(401, 'Sessão inválida ou expirada.');
      if (!accounts[0].password_hash
        || !await verifyPassword(req.body.currentPassword, accounts[0].password_hash)) {
        throw new RequestError(401, 'Senha atual inválida ou expirada.');
      }
      if (await verifyPassword(req.body.newPassword, accounts[0].password_hash)) {
        throw new RequestError(400, 'Escolha uma senha diferente da anterior.');
      }
      await connection.execute(
        'UPDATE carteira_accounts SET password_hash = ? WHERE id = ?',
        [newHash, session.account_id]
      );
      await connection.execute('DELETE FROM carteira_sessions WHERE account_id = ?', [session.account_id]);
    });
    res.clearCookie('uca_carteira_session', { httpOnly: true, secure: secureCookie, sameSite: 'strict', path: '/' });
    res.json({ message: 'Senha atualizada. Entre novamente.' });
  }));

  function cardData(row, cpf) {
    return { nome: row.Nome, cpf, nascimento: row['D. NASC'], uf: row.UF, bra: row.BRA ?? null, foto: cardPhoto(row.foto) };
  }

  app.post('/consulta/cpf', route(async (req, res) => {
    if (!allowCpfOnly) throw new RequestError(503, 'Consulta somente por CPF desativada.');
    fields(req.body, ['cpf']);
    const cpf = cpfValue(req.body.cpf);
    if (!isValidCpf(cpf)) throw new RequestError(400, 'CPF inválido.');
    await checkRate(req, cpf, 'cpf-lookup', 5, 50);
    const [rows] = await pool.execute(
      "SELECT `Nome`, `CPF`, `D. NASC`, `UF`, `foto`, `BRA` FROM `Associados` WHERE REPLACE(REPLACE(`CPF`, '.', ''), '-', '') = ? LIMIT 2",
      [cpf]
    );
    if (rows.length === 0) throw new RequestError(404, 'CPF não encontrado.');
    if (rows.length !== 1) throw new RequestError(409, 'Não foi possível identificar um cadastro único.');
    res.json(cardData(rows[0], cpf));
  }));

  app.get('/carteira', route(async (req, res) => {
    const session = await requireSession(req, 'member');
    if (session.auth_method !== 'password') {
      throw new RequestError(403, 'Entre com BRA e senha individual para consultar a carteira.');
    }
    const [rows] = await pool.execute(
      'SELECT `Nome`, `CPF`, `D. NASC`, `UF`, `foto`, `BRA` FROM `Associados` WHERE `linha_planilha` = ?',
      [session.member_id]
    );
    if (rows.length !== 1) throw new RequestError(404, 'Cadastro não encontrado.');
    let storedCpf;
    try {
      storedCpf = normalizeCpf(rows[0].CPF);
    } catch {
      storedCpf = null;
    }
    res.json(cardData(rows[0], storedCpf));
  }));

  app.post('/admin/associados/:id/email', route(async (req, res) => {
    const session = await requireSession(req, 'admin');
    fields(req.body, ['email']);
    const id = memberId(req.params.id);
    const email = emailValue(req.body.email);
    await transaction(pool, async (connection) => {
      const [members] = await connection.execute(
        'SELECT `linha_planilha` FROM `Associados` WHERE `linha_planilha` = ? FOR UPDATE', [id]
      );
      if (!members.length) throw new RequestError(404, 'Associado não encontrado.');
      const [existing] = await connection.execute(
        "SELECT id FROM carteira_accounts WHERE member_id = ? AND role = 'member' FOR UPDATE", [id]
      );
      let accountId = existing[0]?.id;
      if (!accountId) {
        const [inserted] = await connection.execute(
          "INSERT INTO carteira_accounts (member_id, role, password_hash) VALUES (?, 'member', NULL)", [id]
        );
        accountId = inserted.insertId;
      }
      const [emails] = await connection.execute(
        'SELECT account_id, state FROM carteira_emails WHERE email = ? FOR UPDATE', [email]
      );
      if (emails.length && emails[0].account_id !== accountId) {
        throw new RequestError(409, 'E-mail já vinculado a outra conta.');
      }
      if (emails.length && emails[0].state === 'verified') {
        throw new RequestError(409, 'E-mail já confirmado para esta conta.');
      }
      await connection.execute(
        "DELETE FROM carteira_emails WHERE account_id = ? AND state = 'pending'", [accountId]
      );
      await connection.execute(
        "INSERT INTO carteira_emails (email, account_id, state) VALUES (?, ?, 'pending')", [email, accountId]
      );
      await connection.execute(
        "INSERT INTO carteira_audit (actor_id, member_id, action, occurred_at) VALUES (?, ?, 'EMAIL_PENDING', UTC_TIMESTAMP(3))",
        [session.account_id, id]
      );
    });
    res.status(202).json({ message: 'E-mail pendente de confirmação pelo associado.' });
  }));

  app.post('/admin/associados/:id/reset-acesso', route(async (req, res) => {
    const session = await requireSession(req, 'admin');
    fields(req.body, []);
    const id = memberId(req.params.id);
    await transaction(pool, async (connection) => {
      const [members] = await connection.execute(
        'SELECT `linha_planilha` FROM `Associados` WHERE `linha_planilha` = ? FOR UPDATE', [id]
      );
      if (!members.length) throw new RequestError(404, 'Associado não encontrado.');
      const [accounts] = await connection.execute(
        "SELECT id FROM carteira_accounts WHERE member_id = ? AND role = 'member' FOR UPDATE", [id]
      );
      if (!accounts.length) {
        throw new RequestError(409, 'Cadastre o e-mail do associado antes de redefinir o acesso.');
      }
      const accountId = accounts[0].id;
      await connection.execute(
        'UPDATE carteira_accounts SET password_hash = NULL WHERE id = ?', [accountId]
      );
      await connection.execute('DELETE FROM carteira_sessions WHERE account_id = ?', [accountId]);
      await connection.execute(
        'UPDATE carteira_codes SET used_at = UTC_TIMESTAMP(3) WHERE account_id = ? AND used_at IS NULL',
        [accountId]
      );
      await connection.execute(
        "INSERT INTO carteira_audit (actor_id, member_id, action, occurred_at) VALUES (?, ?, 'PASSWORD_RESET', UTC_TIMESTAMP(3))",
        [session.account_id, id]
      );
    });
    res.json({ message: 'Acesso redefinido. O associado deve refazer o primeiro acesso com BRA, CPF e código por e-mail.' });
  }));

  app.put('/admin/associados/:id/cpf', route(async (req, res) => {
    const session = await requireSession(req, 'admin');
    fields(req.body, ['cpf']);
    const id = memberId(req.params.id);
    const cpf = cpfValue(req.body.cpf);
    const connection = await pool.getConnection();
    let locked = false;
    try {
      const [locks] = await connection.execute(
        "SELECT GET_LOCK(CONCAT('uca_cpf:', LEFT(SHA2(DATABASE(), 256), 48)), 5) AS acquired"
      );
      if (locks[0].acquired !== 1) throw new RequestError(503, 'Não foi possível atualizar o cadastro.');
      locked = true;
      await connection.beginTransaction();
      try {
        const [members] = await connection.execute(
          'SELECT `linha_planilha` FROM `Associados` WHERE `linha_planilha` = ? FOR UPDATE', [id]
        );
        if (!members.length) throw new RequestError(404, 'Associado não encontrado.');
        const [duplicates] = await connection.execute(
          "SELECT `linha_planilha` FROM `Associados` WHERE REPLACE(REPLACE(`CPF`, '.', ''), '-', '') = ? AND `linha_planilha` <> ? LIMIT 1 FOR UPDATE",
          [cpf, id]
        );
        if (duplicates.length) throw new RequestError(409, 'CPF já vinculado a outro associado.');
        await connection.execute('UPDATE `Associados` SET `CPF` = ? WHERE `linha_planilha` = ?', [cpf, id]);
        await connection.execute(
          "INSERT INTO carteira_audit (actor_id, member_id, action, occurred_at) VALUES (?, ?, 'CPF_UPDATE', UTC_TIMESTAMP(3))",
          [session.account_id, id]
        );
        await connection.commit();
      } catch (error) {
        await connection.rollback();
        throw error;
      }
    } finally {
      try {
        if (locked) {
          await connection.execute(
            "SELECT RELEASE_LOCK(CONCAT('uca_cpf:', LEFT(SHA2(DATABASE(), 256), 48)))"
          );
        }
      } finally {
        connection.release();
      }
    }
    res.json({ message: 'CPF atualizado.' });
  }));

  app.put('/admin/associados/:id/foto', route(async (req, res) => {
    const session = await requireSession(req, 'admin');
    fields(req.body, ['foto']);
    const id = memberId(req.params.id);
    const foto = req.body.foto;
    if (foto !== null) {
      const parsed = parseImageDataUrl(foto, ['image/jpeg', 'image/png', 'image/webp'], 2 * 1024 * 1024);
      if (parsed.error) throw new RequestError(400, parsed.error);
    }
    await transaction(pool, async (connection) => {
      const [members] = await connection.execute(
        'SELECT `linha_planilha` FROM `Associados` WHERE `linha_planilha` = ? FOR UPDATE', [id]
      );
      if (!members.length) throw new RequestError(404, 'Associado não encontrado.');
      await connection.execute('UPDATE `Associados` SET `foto` = ? WHERE `linha_planilha` = ?', [foto, id]);
      await connection.execute(
        "INSERT INTO carteira_audit (actor_id, member_id, action, occurred_at) VALUES (?, ?, 'PHOTO_UPDATE', UTC_TIMESTAMP(3))",
        [session.account_id, id]
      );
    });
    res.json({ message: 'Fotografia atualizada.' });
  }));

  app.use((req, res) => res.status(404).json({ message: 'Recurso não encontrado.' }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof RequestError) return res.status(error.status).json({ message: error.message });
    if (error.type === 'entity.too.large') return res.status(413).json({ message: 'Dados excedem o limite permitido.' });
    if (error instanceof SyntaxError && error.status === 400) {
      return res.status(400).json({ message: 'Dados da solicitação inválidos.' });
    }
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'Cadastro duplicado.' });
    console.error('Falha ao processar solicitação da API da carteira.');
    return res.status(503).json({ message: 'Não foi possível processar a solicitação.' });
  });
  return app;
}

module.exports = { createCarteiraApp, cleanupExpired };
