const crypto = require('node:crypto');
const { redisUrl } = require('./assistente-rate-limit');
const { normalize } = require('./assistente-roteador');

const defaultTtl = 300;
const defaultPrefix = 'uca:assistente:resultados:v1';
const getScript = `local g=redis.call('GET',KEYS[1]) or '0'; local r=redis.call('GET',KEYS[2]..':revision:'..ARGV[1]) or '0'; local k=KEYS[2]..':'..g..':'..r..':'..ARGV[1]; return {g..':'..r,redis.call('GET',k) or ''}`;
const setScript = `local g=redis.call('GET',KEYS[1]) or '0'; local r=redis.call('GET',KEYS[2]..':revision:'..ARGV[1]) or '0'; if ARGV[4] ~= '' and ARGV[4] ~= g..':'..r then return 0 end; local k=KEYS[2]..':'..g..':'..r..':'..ARGV[1]; return redis.call('SET',k,ARGV[2],'EX',ARGV[3])`;
const deleteScript = `return redis.call('INCR',KEYS[2]..':revision:'..ARGV[1])`;

function ttlValue(value) {
  if (value === undefined || value === '') return defaultTtl;
  if (!/^\d+$/.test(String(value)) || Number(value) < 1 || Number(value) > 3600) throw new Error('invalid sports cache TTL');
  return Number(value);
}

function sportsCacheKey(path, params = {}) {
  const normalized = Object.entries(params).filter(([key, entry]) => entry !== undefined && entry !== ''
    && !(key === 'ano' && String(entry).toLowerCase() === 'todos'))
    .map(([key, entry]) => {
      let text = String(entry).trim().replace(/\s+/g, ' ');
      if (['filter', 'type', 'q', 'prova', 'competicao', 'field'].includes(key)) text = normalize(text);
      if (['categoria', 'genero'].includes(key)) text = text.toUpperCase();
      if (key === 'genero' && text === 'F') text = 'W';
      if (key === 'categoria') text = text.replace(/^F/, 'W');
      return [key, text];
    })
    .sort(([left], [right]) => left.localeCompare(right));
  return crypto.createHash('sha256').update(JSON.stringify([path, normalized])).digest('hex');
}

function createSportsCache({ environment = process.env, fetchImpl = fetch, now = Date.now, ttlSeconds, logger = console } = {}) {
  let ttl;
  try { ttl = ttlValue(ttlSeconds ?? environment.UCA_RESULTS_CACHE_TTL_SECONDS); }
  catch (error) { logger?.warn?.('Assistente UCA: TTL do cache inválido; usando 300 segundos.'); ttl = defaultTtl; }
  let prefix = environment.UCA_RESULTS_CACHE_PREFIX || defaultPrefix;
  if (!/^[a-zA-Z0-9:_-]{1,80}$/.test(prefix)) {
    logger?.warn?.('Assistente UCA: prefixo do cache inválido; usando o padrão.');
    prefix = defaultPrefix;
  }
  const url = typeof environment.UPSTASH_REDIS_REST_URL === 'string' ? environment.UPSTASH_REDIS_REST_URL.trim() : '';
  const token = typeof environment.UPSTASH_REDIS_REST_TOKEN === 'string' ? environment.UPSTASH_REDIS_REST_TOKEN.trim() : '';
  const memory = new Map();
  const tokens = new Map();
  const revisions = new Map();
  let generation = 0;
  let endpoint;
  if (url && token) {
    try { endpoint = redisUrl(url); } catch { logger?.warn?.('Assistente UCA: URL Redis do cache inválida; consultando a API diretamente.'); }
  } else if (url || token) {
    logger?.warn?.('Assistente UCA: cache Redis incompleto; consultando a API diretamente.');
  }
  const configured = Boolean(url || token);

  async function command(args) {
    const response = await fetchImpl(endpoint, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args), signal: AbortSignal.timeout(800)
    });
    if (!response.ok) throw new Error('sports cache unavailable');
    const body = await response.json();
    if (body.error || !Object.hasOwn(body, 'result')) throw new Error('invalid sports cache response');
    return body.result;
  }

  function decode(raw) {
    if (raw === null || raw === undefined) return null;
    const item = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!item || item.version !== 1 || !Number.isFinite(item.fetchedAt) || !Number.isFinite(item.expiresAt)
      || item.expiresAt <= item.fetchedAt || !Object.hasOwn(item, 'data')) throw new Error('invalid sports cache entry');
    const current = Number(now());
    if (item.expiresAt <= current || item.fetchedAt > current + 60000) return null;
    return { data: item.data, fetchedAt: item.fetchedAt, ageSeconds: Math.max(0, Math.floor((current - item.fetchedAt) / 1000)) };
  }

  async function get(key) {
    if (configured && !endpoint) return null;
    if (endpoint) {
      try {
        const result = await command(['EVAL', getScript, '2', `${prefix}:generation`, prefix, key]);
        if (!Array.isArray(result) || result.length !== 2) throw new Error('invalid sports cache response');
        tokens.set(key, String(result[0]));
        if (tokens.size > 500) tokens.delete(tokens.keys().next().value);
        if (result[1]) { const value = decode(result[1]); tokens.delete(key); return value; }
        return null;
      } catch (error) { tokens.delete(key); throw error; }
    }
    tokens.set(key, `${generation}:${revisions.get(key) || 0}`);
    if (tokens.size > 500) tokens.delete(tokens.keys().next().value);
    const entry = memory.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Number(now())) { memory.delete(key); return null; }
    const value = decode(entry);
    tokens.delete(key);
    return value;
  }

  async function set(key, data, fetchedAt = Number(now())) {
    if (configured && !endpoint) return;
    const entry = { version: 1, data, fetchedAt, expiresAt: fetchedAt + ttl * 1000 };
    const token = tokens.get(key) || '';
    if (endpoint) {
      try { await command(['EVAL', setScript, '2', `${prefix}:generation`, prefix, key, JSON.stringify(entry), String(ttl), token]); }
      finally { tokens.delete(key); }
      return;
    }
    if (token && token !== `${generation}:${revisions.get(key) || 0}`) { tokens.delete(key); return; }
    memory.set(key, entry);
    tokens.delete(key);
    if (memory.size > 200) {
      for (const [itemKey, item] of memory) if (item.expiresAt <= Number(now())) memory.delete(itemKey);
      if (memory.size > 200) memory.delete(memory.keys().next().value);
    }
  }

  async function invalidate(key) {
    if (configured && !endpoint) return 0;
    if (endpoint) {
      if (key) return command(['EVAL', deleteScript, '2', `${prefix}:generation`, prefix, key]);
      return command(['INCR', `${prefix}:generation`]);
    }
    if (key) { revisions.set(key, (revisions.get(key) || 0) + 1); return Number(memory.delete(key)); }
    generation += 1;
    memory.clear();
    return generation;
  }

  return { get, set, invalidate, ttlSeconds: ttl, mode: endpoint ? 'redis' : configured ? 'disabled' : 'memory' };
}

module.exports = { createSportsCache, sportsCacheKey, defaultTtl };
