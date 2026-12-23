import assert from 'node:assert/strict';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  createUpstashClient, databaseName, main, options, readLocalCredentials, redisCredentials,
  regionConfig, restUrl, saveLocalCredentials, selectDatabase, updateEnvFile, verifyRedis
} from './upstash-setup.js';

test('regiões e opções seguem a API oficial e preservam o padrão gratuito', () => {
  assert.deepEqual(regionConfig(), { platform: 'aws', primary_region: 'sa-east-1' });
  assert.deepEqual(regionConfig('us-central1'), { platform: 'gcp', primary_region: 'us-central1' });
  assert.throws(() => regionConfig('invalid'), /Região inválida/);
  assert.deepEqual(options(['--create', '--region', 'eu-west-1', '--yes']), { create: true, region: 'eu-west-1', yes: true });
  assert.throws(() => options(['--unknown']), /desconhecida/);
});

test('cliente usa somente a API oficial, autenticação Basic e plano free explícito', async () => {
  const calls = [];
  const client = createUpstashClient({ email: 'user@example.test', key: 'mock-api-key', fetchImpl: async (url, request) => {
    calls.push({ url, request });
    return { ok: true, json: async () => ({ database_name: databaseName, type: 'free' }) };
  } });
  await client.create('sa-east-1');
  assert.equal(calls[0].url, 'https://api.upstash.com/v2/redis/database');
  assert.equal(calls[0].request.method, 'POST');
  assert.equal(calls[0].request.headers.Authorization, `Basic ${Buffer.from('user@example.test:mock-api-key').toString('base64')}`);
  assert.deepEqual(JSON.parse(calls[0].request.body), { database_name: databaseName, platform: 'aws', primary_region: 'sa-east-1', plan: 'free', eviction: false, tls: true });
  await client.list();
  assert.equal(calls[1].url, 'https://api.upstash.com/v2/redis/databases');
  await client.get('mock-id');
  assert.equal(calls[2].url, 'https://api.upstash.com/v2/redis/database/mock-id');
});

test('reutiliza banco exato e nunca escolhe plano pago ou região diferente', async () => {
  const base = { database_id: 'mock-id', database_name: databaseName, primary_region: 'sa-east-1', type: 'free' };
  let gets = 0;
  const client = { list: async () => [base], get: async () => { gets++; return base; } };
  assert.equal(await selectDatabase(client, 'sa-east-1'), base);
  assert.equal(gets, 1);
  await assert.rejects(selectDatabase(client, 'us-east-1'), /outra região/);
  await assert.rejects(selectDatabase({ list: async () => [base, base] }, 'sa-east-1'), /vários bancos/);
  await assert.rejects(selectDatabase({ list: async () => [{ ...base, type: 'payg' }] }, 'sa-east-1'), /não está no plano gratuito/);
});

test('normaliza somente URLs REST Upstash e não revela erros da API', async () => {
  assert.equal(restUrl('mock-db'), 'https://mock-db.upstash.io/');
  assert.equal(restUrl('mock-db.upstash.io'), 'https://mock-db.upstash.io/');
  assert.throws(() => restUrl('https://other.example'), /domínio Upstash/);
  assert.throws(() => restUrl('http://mock.upstash.io'), /domínio Upstash/);
  assert.throws(() => restUrl('https://mock.upstash.io/path'), /domínio Upstash/);
  const client = createUpstashClient({ email: 'user@example.test', key: 'mock-api-key', fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({ secret: 'mock-api-key' }) }) });
  await assert.rejects(client.list(), (error) => !error.message.includes('mock-api-key') && /permissão/.test(error.message));
  const malformed = createUpstashClient({ email: 'user@example.test', key: 'mock-api-key', fetchImpl: async () => ({ ok: true, json: async () => { throw new Error('mock-api-key'); } }) });
  await assert.rejects(malformed.list(), (error) => !error.message.includes('mock-api-key') && /JSON inválido/.test(error.message));
});

test('salva somente credenciais REST em .env.local e preserva as demais variáveis', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'uca-upstash-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, '.env.local'), 'OTHER_MODEL=keep\r\nUPSTASH_REDIS_REST_URL=old\r\n# preserve\r\n', { mode: 0o600 });
  saveLocalCredentials(root, { UPSTASH_REDIS_REST_URL: 'https://mock.upstash.io', UPSTASH_REDIS_REST_TOKEN: 'mock-rest-token' });
  const { source, values } = readLocalCredentials(root);
  assert.equal(values.OTHER_MODEL, 'keep');
  assert.equal(values.UPSTASH_REDIS_REST_URL, 'https://mock.upstash.io/');
  assert.equal(values.UPSTASH_REDIS_REST_TOKEN, 'mock-rest-token');
  assert.match(source, /# preserve\r\n/);
  if (process.platform !== 'win32') assert.equal((await fs.stat(path.join(root, '.env.local'))).mode & 0o777, 0o600);
  assert.throws(() => updateEnvFile('', { UPSTASH_REDIS_REST_URL: 'url', UPSTASH_REDIS_REST_TOKEN: 'bad\nvalue' }), /inválidas/);
  assert.throws(() => saveLocalCredentials(root, { UPSTASH_REDIS_REST_URL: 'https://other.example', UPSTASH_REDIS_REST_TOKEN: 'mock-rest-token' }), /domínio Upstash/);
  assert.equal(readLocalCredentials(root).values.UPSTASH_REDIS_REST_TOKEN, 'mock-rest-token');
});

test('verifica PING com mock e não envia o token para outro domínio', async () => {
  let called = 0;
  const credentials = redisCredentials({ endpoint: 'mock-db', rest_token: 'mock-rest-token' });
  await verifyRedis(credentials, async (url, request) => {
    called++;
    assert.equal(url, 'https://mock-db.upstash.io/');
    assert.equal(request.headers.Authorization, 'Bearer mock-rest-token');
    assert.deepEqual(JSON.parse(request.body), ['PING']);
    return { ok: true, json: async () => ({ result: 'PONG' }) };
  });
  assert.equal(called, 1);
  await assert.rejects(verifyRedis({ ...credentials, UPSTASH_REDIS_REST_URL: 'https://other.example' }, async () => { throw new Error('must not run'); }), /domínio Upstash/);
  await assert.rejects(verifyRedis(credentials, async () => ({ ok: true, json: async () => ({ result: 'wrong' }) })), /PONG/);
});

test('ajuda e regiões não fazem chamadas externas', async () => {
  const original = process.stdout.write;
  let output = '';
  process.stdout.write = (value) => { output += value; return true; };
  try {
    await main(['--help']);
    assert.match(output, /--create/);
    output = '';
    await main(['--regions']);
    assert.match(output, /sa-east-1/);
  } finally { process.stdout.write = original; }
});

test('configure --verify preserva credenciais anteriores quando PING falha e salva somente após sucesso', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'uca-upstash-verify-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const previous = 'OTHER_MODEL=keep\nUPSTASH_REDIS_REST_URL=https://old.upstash.io\nUPSTASH_REDIS_REST_TOKEN=old-mock\n';
  await fs.writeFile(path.join(root, '.env.local'), previous);
  const credentials = { UPSTASH_REDIS_REST_URL: 'https://new.upstash.io', UPSTASH_REDIS_REST_TOKEN: 'new-mock' };
  const originalUrl = process.env.UPSTASH_REDIS_REST_URL;
  const originalToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  try {
    const askImpl = async (prompt) => prompt.includes('URL') ? credentials.UPSTASH_REDIS_REST_URL : credentials.UPSTASH_REDIS_REST_TOKEN;
    await assert.rejects(main(['--configure', '--verify', '--replace'], root, {
      askImpl, verifyImpl: async () => { throw new Error('PING falhou'); }
    }), /PING falhou/);
    assert.equal(await fs.readFile(path.join(root, '.env.local'), 'utf8'), previous);
    await main(['--configure', '--verify', '--replace'], root, {
      askImpl, verifyImpl: async (value) => {
        assert.equal(value.UPSTASH_REDIS_REST_TOKEN, credentials.UPSTASH_REDIS_REST_TOKEN);
        assert.equal(await fs.readFile(path.join(root, '.env.local'), 'utf8'), previous);
      }
    });
    assert.equal(readLocalCredentials(root).values.UPSTASH_REDIS_REST_TOKEN, credentials.UPSTASH_REDIS_REST_TOKEN);
    assert.equal(readLocalCredentials(root).values.OTHER_MODEL, 'keep');
  } finally {
    if (originalUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL; else process.env.UPSTASH_REDIS_REST_URL = originalUrl;
    if (originalToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN; else process.env.UPSTASH_REDIS_REST_TOKEN = originalToken;
  }
});

test('URL manual exige HTTPS explícito e token inválido ou conexão falha não expõem segredos', async () => {
  for (const invalid of ['mock-db', 'mock-db.upstash.io', 'http://mock.upstash.io', 'https://other.example', 'not a url']) {
    assert.throws(() => restUrl(invalid, { allowSlug: false }), /HTTPS|domínio Upstash/);
  }
  const credentials = { UPSTASH_REDIS_REST_URL: 'https://mock.upstash.io', UPSTASH_REDIS_REST_TOKEN: 'synthetic-never-print' };
  for (const status of [401, 403]) {
    await assert.rejects(verifyRedis(credentials, async () => ({ ok: false, status, json: async () => ({ error: credentials.UPSTASH_REDIS_REST_TOKEN }) })), (error) => {
      assert.match(error.message, /inválido|permissão/);
      assert.doesNotMatch(error.message, /synthetic-never-print/);
      return true;
    });
  }
  await assert.rejects(verifyRedis(credentials, async () => { throw new Error(credentials.UPSTASH_REDIS_REST_TOKEN); }), (error) => {
    assert.match(error.message, /Não foi possível conectar/);
    assert.doesNotMatch(error.message, /synthetic-never-print/);
    return true;
  });
});

test('falha ao renomear preserva o arquivo original e remove somente o temporário criado', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'uca-upstash-atomic-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const file = path.join(root, '.env.local');
  const previous = 'OTHER_MODEL=keep\n';
  await fs.writeFile(file, previous);
  const original = fsSync.renameSync;
  fsSync.renameSync = () => { throw new Error('simulated rename failure'); };
  try {
    assert.throws(() => saveLocalCredentials(root, { UPSTASH_REDIS_REST_URL: 'https://mock.upstash.io', UPSTASH_REDIS_REST_TOKEN: 'synthetic-token' }), /Não foi possível salvar/);
  } finally { fsSync.renameSync = original; }
  assert.equal(await fs.readFile(file, 'utf8'), previous);
  assert.deepEqual(await fs.readdir(root), ['.env.local']);
});

test('CLI retorna código diferente de zero sem mostrar token ou modificar o arquivo em URL inválida', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'uca-upstash-cli-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const script = fileURLToPath(new URL('./upstash-setup.js', import.meta.url));
  const result = spawnSync(process.execPath, [script, '--configure', '--verify'], {
    cwd: root,
    env: { ...process.env, UPSTASH_REDIS_REST_URL: 'https://other.example', UPSTASH_REDIS_REST_TOKEN: 'synthetic-never-print' },
    encoding: 'utf8'
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /domínio Upstash/);
  assert.doesNotMatch(`${result.stdout}${result.stderr}`, /synthetic-never-print/);
  assert.deepEqual(await fs.readdir(root), []);
});
