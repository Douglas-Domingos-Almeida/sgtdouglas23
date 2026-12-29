const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { validateAdminConfig } = require('./admin-config');
const { verifyPassword } = require('./carteira-security');

const scrypt = promisify(crypto.scrypt);
const reservedAdminBra = 'ADMBRA 0460';
const dummyPasswordHash = `scrypt$${'0'.repeat(32)}$${'0'.repeat(128)}`;

function memberSchema(schema) {
  if (typeof schema !== 'string' || !/^[A-Za-z0-9_]+$/.test(schema)) {
    const error = new Error('Esquema de credenciais de membros inválido.');
    error.code = 'MEMBER_AUTH_UNAVAILABLE';
    throw error;
  }
  return `\`${schema}\``;
}

async function authenticateAdmin(config, username, password) {
  if (!validateAdminConfig(config) || username !== config.username || password.length > 1024) return null;
  const [, salt, hash] = config.passwordHash.split('$');
  const expected = Buffer.from(hash, 'hex');
  const actual = Buffer.from(await scrypt(password, Buffer.from(salt, 'hex'), 64, {
    N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024
  }));
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  return { username: config.username, memberId: `admin:${config.username}`, role: 'admin' };
}

async function authenticateAssociado(pool, username, password, adminConfig = null, options = {}) {
  if (!username || !password) return null;
  if (adminConfig?.username === username) {
    const admin = await authenticateAdmin(adminConfig, username, password);
    if (admin || !/^\d{2}\/\d{2}\/\d{4}$/.test(username)) return admin;
  }
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(username) || password.length < 10 || password.length > 1024) return null;
  const associates = memberSchema(options.associatesSchema || 'ABRAM_SC');
  const credentials = memberSchema(options.credentialsSchema || process.env.CARTEIRA_DATABASE || 'ABRAM_SC');
  let matches;
  try {
    [matches] = await pool.execute(
      `SELECT m.\`linha_planilha\`, m.\`BRA\`, a.password_hash FROM ${associates}.\`Associados\` m
       JOIN ${credentials}.\`carteira_accounts\` a ON a.member_id = m.\`linha_planilha\` AND a.role = 'member'
       WHERE BINARY m.\`D. NASC\` = BINARY ? AND a.password_hash IS NOT NULL LIMIT 26`,
      [username]
    );
  } catch (error) {
    if (['ER_NO_SUCH_TABLE', 'ER_TABLEACCESS_DENIED_ERROR', 'ER_DBACCESS_DENIED_ERROR'].includes(error.code)) {
      const unavailable = new Error('Acesso de membros indisponível: prepare a migração da carteira e suas permissões.');
      unavailable.code = 'MEMBER_AUTH_UNAVAILABLE';
      throw unavailable;
    }
    throw error;
  }
  if (!matches.length) {
    await verifyPassword(password, dummyPasswordHash);
    return null;
  }
  if (matches.length > 25) return null;
  const verified = [];
  for (const match of matches) {
    if (String(match.BRA || '').trim().toUpperCase() === reservedAdminBra || !await verifyPassword(password, match.password_hash)) continue;
    if (!Number.isSafeInteger(match.linha_planilha)) throw new Error('O identificador do associado é inválido.');
    verified.push(match);
  }
  if (verified.length !== 1) return null;
  return {
    username,
    memberId: verified[0].linha_planilha,
    role: 'member'
  };
}

module.exports = { authenticateAssociado };
