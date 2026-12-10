const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { isEmail } = require('./carteira-mail');

const scrypt = promisify(crypto.scrypt);
const scryptOptions = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function normalizeEmail(value) {
  if (typeof value !== 'string') throw new Error('E-mail inválido.');
  const email = value.trim().toLowerCase();
  if (!isEmail(email)) throw new Error('E-mail inválido.');
  return email;
}

function parseSecret(value) {
  if (typeof value !== 'string' || !/^[a-fA-F0-9]{64}$/.test(value)) {
    throw new Error('CARTEIRA_SECRET deve conter 32 bytes em hexadecimal.');
  }
  return Buffer.from(value, 'hex');
}

function hmac(secret, purpose, value) {
  return crypto.createHmac('sha256', secret).update(purpose).update('\0').update(value).digest();
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest();
}

function equalHash(left, right) {
  return Buffer.isBuffer(left) && Buffer.isBuffer(right)
    && left.length === right.length && crypto.timingSafeEqual(left, right);
}

async function hashPassword(password, minimumLength = 16) {
  if (!Number.isInteger(minimumLength) || minimumLength < 10 || minimumLength > 1024) {
    throw new Error('Tamanho mínimo de senha inválido.');
  }
  if (typeof password !== 'string' || password.length < minimumLength || password.length > 1024) {
    throw new Error(`A senha deve ter entre ${minimumLength} e 1024 caracteres.`);
  }
  const salt = crypto.randomBytes(16);
  const result = await scrypt(password, salt, 64, scryptOptions);
  return `scrypt$${salt.toString('hex')}$${Buffer.from(result).toString('hex')}`;
}

async function verifyPassword(password, encoded) {
  if (typeof password !== 'string' || password.length > 1024 || typeof encoded !== 'string') return false;
  const match = /^scrypt\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(encoded);
  if (!match) return false;
  const result = Buffer.from(await scrypt(password, Buffer.from(match[1], 'hex'), 64, scryptOptions));
  return equalHash(result, Buffer.from(match[2], 'hex'));
}

module.exports = { normalizeEmail, parseSecret, hmac, hashToken, equalHash, hashPassword, verifyPassword };
