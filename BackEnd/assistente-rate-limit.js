const crypto = require('node:crypto');

const windowMs = 60_000;
const defaultLimit = 10;
const script = `
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local globalLimit = tonumber(ARGV[3])
local ipLimit = tonumber(ARGV[4])
local member = ARGV[5]
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', now - window)
local globalCount = redis.call('ZCARD', KEYS[1])
local ipCount = redis.call('ZCARD', KEYS[2])
if globalCount >= globalLimit or ipCount >= ipLimit then
  local key = KEYS[1]
  if ipCount >= ipLimit then key = KEYS[2] end
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry = 1
  if oldest[2] then retry = math.max(1, math.ceil((tonumber(oldest[2]) + window - now) / 1000)) end
  return {0, retry}
end
redis.call('ZADD', KEYS[1], now, member)
redis.call('ZADD', KEYS[2], now, member)
redis.call('PEXPIRE', KEYS[1], window)
redis.call('PEXPIRE', KEYS[2], window)
return {1, 0}
`;

function positiveLimit(value, name) {
  if (value === undefined || value === '') return defaultLimit;
  if (!/^\d+$/.test(String(value)) || Number(value) < 1 || Number(value) > 10000) throw new Error(`${name} inválido.`);
  return Number(value);
}

function redisUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('URL Redis inválida.');
  return url.href;
}

function createUpstashLimiter(environment = process.env, { fetchImpl = fetch, now = Date.now, id = crypto.randomUUID } = {}) {
  const url = typeof environment.UPSTASH_REDIS_REST_URL === 'string' ? environment.UPSTASH_REDIS_REST_URL.trim() : '';
  const token = typeof environment.UPSTASH_REDIS_REST_TOKEN === 'string' ? environment.UPSTASH_REDIS_REST_TOKEN.trim() : '';
  const prefix = environment.UCA_CHAT_RATE_PREFIX || 'uca:assistente:v1';
  const timeout = 3000;
  if (!url || !token) return async () => { throw new Error('limiter not configured'); };
  let globalLimit;
  let ipLimit;
  let endpoint;
  try {
    globalLimit = positiveLimit(environment.UCA_CHAT_GLOBAL_LIMIT, 'UCA_CHAT_GLOBAL_LIMIT');
    ipLimit = positiveLimit(environment.UCA_CHAT_IP_LIMIT, 'UCA_CHAT_IP_LIMIT');
    if (!/^[a-zA-Z0-9:_-]{1,80}$/.test(prefix)) throw new Error('invalid prefix');
    endpoint = redisUrl(url);
  } catch {
    return async () => { throw new Error('invalid limiter configuration'); };
  }
  return async (address) => {
    const ip = crypto.createHash('sha256').update(String(address || 'unknown')).digest('hex');
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(['EVAL', script, '2', `${prefix}:global`, `${prefix}:ip:${ip}`, String(now()), String(windowMs), String(globalLimit), String(ipLimit), id()]),
      signal: AbortSignal.timeout(timeout)
    });
    if (!response.ok) throw new Error('limiter unavailable');
    const data = await response.json();
    if (data.error || !Array.isArray(data.result) || data.result.length !== 2
      || ![0, 1].includes(data.result[0]) || !Number.isInteger(data.result[1]) || data.result[1] < 0
      || data.result[0] === 0 && data.result[1] < 1) throw new Error('invalid limiter response');
    return { allowed: data.result[0] === 1, retryAfter: data.result[1] };
  };
}

module.exports = { createUpstashLimiter, script, redisUrl };
