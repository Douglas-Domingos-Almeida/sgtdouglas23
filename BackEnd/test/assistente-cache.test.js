const assert = require('node:assert/strict');
const test = require('node:test');
const { createSportsCache, sportsCacheKey } = require('../assistente-cache');
const { createResultsService } = require('../assistente-resultados');

const base = 'https://atletismomasters.com.br/wp-json/atletismo-rankings/v1/';
const row = { athlete: 'João Silva', event: '100m', category: 'M35', year: 2026, mark: '10,69', position: '1-f', competition: 'Troféu Brasil', birth_date: '01/01/1985', note: 'privado' };
const response = (data, meta = {}) => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ data, meta: { contract_version: '1.1.0', ...meta } }) });

function fakeRedis(now) {
  let generation = 0;
  const revisions = new Map();
  const values = new Map();
  const calls = [];
  const fetchImpl = async (url, options) => {
    const args = JSON.parse(options.body);
    calls.push({ url, args, options });
    if (args[0] === 'INCR') return { ok: true, json: async () => ({ result: ++generation }) };
    const script = args[1];
    const key = args[5];
    const revision = revisions.get(key) || 0;
    const token = `${generation}:${revision}`;
    if (script.includes('return {g')) return { ok: true, json: async () => ({ result: [token, values.get(`${token}:${key}`) || ''] }) };
    if (script.includes("redis.call('SET'")) {
      if (args[8] && args[8] !== token) return { ok: true, json: async () => ({ result: 0 }) };
      values.set(`${token}:${key}`, args[6]);
      return { ok: true, json: async () => ({ result: 'OK' }) };
    }
    revisions.set(key, revision + 1);
    return { ok: true, json: async () => ({ result: revision + 1 }) };
  };
  return { fetchImpl, calls, values };
}

test('cache em memória diferencia filtros, normaliza a chave e expira sem servir dados vencidos', async () => {
  let current = 1000;
  const cache = createSportsCache({ environment: {}, now: () => current, ttlSeconds: 300 });
  assert.equal(cache.mode, 'memory');
  assert.equal(await cache.get('key'), null);
  await cache.set('key', { mark: '10,69' }, current);
  current += 60000;
  assert.deepEqual(await cache.get('key'), { data: { mark: '10,69' }, fetchedAt: 1000, ageSeconds: 60 });
  current += 240000;
  assert.equal(await cache.get('key'), null);
  assert.equal(sportsCacheKey('results', { ano: '2026', prova: '100m', categoria: 'm35' }), sportsCacheKey('results', { categoria: 'M35', prova: '100m', ano: '2026' }));
  assert.notEqual(sportsCacheKey('results', { ano: '2026', prova: '100m' }), sportsCacheKey('results', { ano: '2025', prova: '100m' }));
  assert.equal(sportsCacheKey('athletes', { q: 'João Silva' }), sportsCacheKey('athletes', { q: 'joao silva' }));
  assert.notEqual(sportsCacheKey('athletes/performance', { athlete: 'João Silva' }), sportsCacheKey('athletes/performance', { athlete: 'Joao Silva' }));
  const configured = createSportsCache({ environment: { UCA_RESULTS_CACHE_TTL_SECONDS: '120' }, now: () => current });
  assert.equal(configured.ttlSeconds, 120);
});

test('invalidação global e por chave impede regravação de consultas em andamento', async () => {
  let current = 1000;
  const cache = createSportsCache({ environment: {}, now: () => current });
  await cache.get('pending');
  await cache.invalidate();
  await cache.set('pending', { stale: true }, current);
  assert.equal(await cache.get('pending'), null);
  await cache.set('target', { fresh: true }, current);
  await cache.invalidate('target');
  assert.equal(await cache.get('target'), null);
});

test('cache Redis reutiliza credenciais, separa prefixo e invalida atomicamente', async () => {
  let current = 1000;
  const fake = fakeRedis(() => current);
  const environment = { UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'private-token', UCA_RESULTS_CACHE_PREFIX: 'uca:test:resultados' };
  const cache = createSportsCache({ environment, fetchImpl: fake.fetchImpl, now: () => current });
  assert.equal(cache.mode, 'redis');
  assert.equal(await cache.get('key'), null);
  await cache.set('key', { mark: '10,69' }, current);
  current += 30000;
  assert.equal((await cache.get('key')).ageSeconds, 30);
  assert.equal(await cache.invalidate('key'), 1);
  assert.equal(await cache.get('key'), null);
  assert.equal(await cache.invalidate(), 1);
  assert.equal(await cache.get('key'), null);
  assert.ok(fake.calls.every(({ url, options }) => url === 'https://redis.example.test/' && options.headers.Authorization === 'Bearer private-token'));
  assert.ok(fake.calls.some(({ args }) => args[0] === 'EVAL' && args[3] === 'uca:test:resultados:generation'));
  assert.ok(fake.calls.some(({ args }) => args[0] === 'EVAL' && args[7] === '300'));
  assert.ok(fake.calls.some(({ args }) => args[0] === 'INCR'));
});

test('TTL configurável e envelope expirado do Redis nunca servem dados vencidos', async () => {
  let current = 1000;
  const warnings = [];
  const configured = createSportsCache({ environment: { UCA_RESULTS_CACHE_TTL_SECONDS: 'invalid' }, logger: { warn: (message) => warnings.push(message) } });
  assert.equal(configured.ttlSeconds, 300);
  assert.equal(warnings.length, 1);
  const environment = { UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'private-token' };
  const cache = createSportsCache({ environment, now: () => current, fetchImpl: async () => ({
    ok: true, json: async () => ({ result: ['0:0', JSON.stringify({ version: 1, fetchedAt: 1000, expiresAt: 2000, data: { stale: true } })] })
  }) });
  current = 2000;
  assert.equal(await cache.get('key'), null);
});

test('cache hit evita API, cache miss e TTL expirado consultam novamente sem stale fallback', async () => {
  let current = 1000;
  let calls = 0;
  const cache = createSportsCache({ environment: {}, now: () => current, ttlSeconds: 300 });
  const service = createResultsService({ cache, now: () => current, fetchImpl: async () => { calls++; return response([row]); } });
  const query = { event: '100m', category: 'M35', year: '2026' };
  const cold = await service(query);
  assert.equal(cold.cache.hit, false);
  current += 60000;
  const warm = await service(query);
  assert.equal(warm.cache.hit, true);
  assert.equal(warm.cache.idadeSegundos, 60);
  assert.equal(warm.consultadoEm, cold.consultadoEm);
  assert.equal(calls, 1);
  await service({ ...query, year: '2025' });
  assert.equal(calls, 2);
  current += 240000;
  await service(query);
  assert.equal(calls, 3);
  const key = sportsCacheKey('results', { filter: 'brasil', type: 'geral', ano: '2026', prova: '100m', categoria: 'M35', melhor_marca: '0', per_page: '1000' });
  assert.ok(await cache.get(key));
  await cache.invalidate(key);
  assert.equal(await cache.get(key), null);
});

test('cache não armazena nascimento ou notas privadas e falhas Redis não impedem consulta direta', async () => {
  let current = 1000;
  let calls = 0;
  const cache = createSportsCache({ environment: {}, now: () => current });
  const service = createResultsService({ cache, now: () => current, logger: { warn() {} }, fetchImpl: async () => { calls++; return response([row]); } });
  await service({ event: '100m', year: '2026' });
  const key = sportsCacheKey('results', { filter: 'brasil', type: 'geral', ano: '2026', prova: '100m', melhor_marca: '0', per_page: '1000' });
  const stored = await cache.get(key);
  assert.equal(stored.data.data[0].birth_date, undefined);
  assert.equal(stored.data.data[0].note, undefined);
  assert.equal(calls, 1);
  let sets = 0;
  const failing = { get: async () => { throw new Error('Redis down'); }, set: async () => { sets++; throw new Error('Redis down'); } };
  const direct = createResultsService({ cache: failing, logger: { warn() {} }, fetchImpl: async () => { calls++; return response([row]); } });
  assert.equal((await direct({ event: '100m', year: '2026' })).status, 'found');
  assert.equal(calls, 2);
  assert.equal(sets, 0);
});

test('consulta de atleta reutiliza sugestões e desempenho e preserva a data original', async () => {
  let current = 1000;
  let calls = 0;
  const cache = createSportsCache({ environment: {}, now: () => current });
  const service = createResultsService({ cache, now: () => current, fetchImpl: async (url) => {
    calls++;
    return url.includes('/athletes/performance') ? response([row]) : response(['João Silva']);
  } });
  const cold = await service({ athlete: 'João Silva' });
  current += 45000;
  const warm = await service({ athlete: 'João Silva' });
  assert.equal(calls, 2);
  assert.equal(warm.cache.hit, true);
  assert.equal(warm.cache.idadeSegundos, 45);
  assert.equal(warm.consultadoEm, cold.consultadoEm);
});

test('Vercel reutiliza o cache esportivo sem ler snapshot e informa a idade no chat', async () => {
  const { createVercelHandler } = await import('../../api/assistente/chat.js');
  let current = 1000;
  let calls = 0;
  let publicCalls = 0;
  const cache = createSportsCache({ environment: {}, now: () => current });
  const retrieve = createResultsService({ cache, now: () => current, fetchImpl: async () => { calls++; return response([row]); } });
  const handler = createVercelHandler({
    apiKey: 'test', allowedOrigin: () => true, retrieveResults: retrieve,
    getPublicData: async () => { publicCalls++; throw new Error('snapshot não deve ser lido'); },
    client: { models: { generateContent: async () => ({ text: '{"explicacao":"Confira os registros oficiais."}' }) } }
  });
  const send = async () => {
    const headers = new Map();
    const output = { setHeader: (key, value) => headers.set(key, value), getHeader: (key) => headers.get(key),
      status(code) { this.code = code; return this; }, json(body) { return { code: this.code, body }; } };
    return handler({ method: 'POST', headers: { origin: 'https://uca.test', host: 'uca.test', 'content-type': 'application/json' },
      body: { message: 'Ranking 100m M35 2026' }, socket: {} }, output);
  };
  assert.equal((await send()).code, 200);
  current += 60000;
  const warm = await send();
  assert.equal(warm.code, 200);
  assert.match(warm.body.message, /cache: 60s/);
  assert.equal(calls, 1);
  assert.equal(publicCalls, 0);
});

test('falha do limitador global não impede consulta esportiva direta, mas mantém Gemini bloqueado', async () => {
  const { createChatService } = require('../assistente-service');
  let retrievals = 0;
  let models = 0;
  let publicCalls = 0;
  const service = createChatService({
    apiKey: 'test', allowedOrigin: () => true, logger: { error() {} },
    sharedLimiter: async () => { throw new Error('Redis indisponível'); },
    getPublicData: async () => { publicCalls++; return { news: [], competitions: [] }; },
    retrieveResults: async () => { retrievals++; return { status: 'found', fonte: base, consultadoEm: '2026-12-23T12:00:00Z', resultados: [{ atleta: 'João Silva', marca: '10,69' }] }; },
    client: { models: { generateContent: async () => { models++; return { text: 'não deve chamar' }; } } }
  });
  const send = async (message) => {
    let status; let body;
    await service({ origin: 'https://uca.test', address: 'test', body: { message } }, (code, value) => { status = code; body = value; });
    return { status, body };
  };
  const sports = await send('Ranking 100m M35 2026');
  assert.equal(sports.status, 200);
  assert.match(sports.body.message, /Marca: 10,69/);
  assert.equal(retrievals, 1);
  assert.equal(models, 0);
  assert.equal(publicCalls, 0);
  assert.equal((await send('Olá')).status, 503);
  assert.equal(models, 0);
});

test('consultas concorrentes iguais compartilham uma chamada e resultados expirados não são fallback', async () => {
  let calls = 0;
  let current = 1000;
  const cache = createSportsCache({ environment: {}, now: () => current, ttlSeconds: 2 });
  const service = createResultsService({ cache, now: () => current, fetchImpl: async () => {
    calls++;
    if (calls > 1) return { ok: false, status: 503 };
    return response([row]);
  } });
  const query = { event: '100m', year: '2026' };
  const first = await Promise.all([service(query), service(query)]);
  assert.equal(first[0].status, 'found');
  assert.equal(first[1].status, 'found');
  assert.equal(calls, 1);
  current += 3000;
  await assert.rejects(service(query), (error) => error.status === 503);
  assert.equal(calls, 3);
});

test('homônimos são esclarecidos ou desambiguados somente por filtros efetivamente retornados', async () => {
  let calls = 0;
  const fetchImpl = async (url) => {
    calls++;
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/athletes')) return response(['João Silva A', 'João Silva B']);
    const name = parsed.searchParams.get('athlete');
    return response(name === 'João Silva A' ? [{ ...row, athlete: name }] : [{ ...row, athlete: name, year: 2025 }]);
  };
  const service = createResultsService({ cache: null, fetchImpl });
  assert.equal((await service({ athlete: 'João Silva' })).status, 'ambiguous');
  const resolved = await service({ athlete: 'João Silva', year: '2026' });
  assert.equal(resolved.status, 'found');
  assert.equal(resolved.filtros.athlete, 'João Silva A');
  assert.equal(resolved.resultados[0].atleta, 'João Silva A');
  assert.equal((await service({ athlete: 'João Silva', year: '2024' })).status, 'ambiguous');
  assert.ok(calls >= 5);
});

test('mais de três homônimos pedem esclarecimento sem ampliar consultas externas', async () => {
  let calls = 0;
  const service = createResultsService({ cache: null, fetchImpl: async () => {
    calls++;
    return response(['João Silva A', 'João Silva B', 'João Silva C', 'João Silva D']);
  } });
  const result = await service({ athlete: 'João Silva', year: '2026' });
  assert.equal(result.status, 'ambiguous');
  assert.equal(calls, 1);
});

test('falhas transitórias 5xx e 429 com espera curta são repetidas uma vez', async () => {
  for (const code of [503, 429]) {
    let calls = 0;
    const service = createResultsService({ cache: null, fetchImpl: async () => {
      calls++;
      return calls === 1 ? { ok: false, status: code, headers: { get: () => code === 429 ? '0' : null } } : response([row]);
    } });
    assert.equal((await service({ event: '100m', year: '2026' })).status, 'found');
    assert.equal(calls, 2);
  }
});

test('ranking brasileiro: cache diferencia modo, endpoint, filtros e página sem perder normalização', () => {
  const params = { filter: 'brasil', type: 'geral', prova: 'Salto em Distância', categoria: 'm55', genero: 'w' };
  assert.equal(sportsCacheKey('results', params), sportsCacheKey('results', { ...params, categoria: 'M55', genero: 'W' }));
  assert.notEqual(sportsCacheKey('results', { ...params, melhor_marca: '1' }), sportsCacheKey('results', { ...params, melhor_marca: '0' }));
  assert.notEqual(sportsCacheKey('results', { ...params, page: 1 }), sportsCacheKey('results', { ...params, page: 2 }));
  assert.notEqual(sportsCacheKey('results', params), sportsCacheKey('athletes/performance', params));
  assert.equal(sportsCacheKey('results', { ...params, ano: undefined }), sportsCacheKey('results', params));
  assert.equal(sportsCacheKey('results', { ...params, ano: 'todos', genero: 'F' }), sportsCacheKey('results', { ...params, genero: 'W' }));
  assert.equal(sportsCacheKey('filters', { field: 'PROVA' }), sportsCacheKey('filters', { field: 'prova' }));
});
