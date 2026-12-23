import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkGemini, main } from './gemini-setup.js';
import { readLocalCredentials } from './upstash-setup.js';

test('cliente Gemini usa generateContent sem realizar chamadas de rede', () => {
  assert.deepEqual(checkGemini('synthetic-key', 'gemini-2.5-flash'), { model: 'gemini-2.5-flash' });
  assert.throws(() => checkGemini(''), /obrigatória/);
  assert.throws(() => checkGemini('not a key'), /espaços/);
  assert.throws(() => checkGemini('synthetic-key', ''), /modelo/);
  assert.throws(() => checkGemini('synthetic-key', 'paid-model'), /unsupported/);
});

test('setup salva chave e modelo sem alterar Redis ou outras variáveis', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'uca-gemini-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const previous = 'UPSTASH_REDIS_REST_URL=https://mock.upstash.io\nUPSTASH_REDIS_REST_TOKEN=mock-redis\nOTHER=keep\n';
  await fs.writeFile(path.join(root, '.env.local'), previous);
  let output = '';
  await main([], root, { environment: {}, askImpl: async () => 'synthetic-key', output: { write(value) { output += value; } } });
  const values = readLocalCredentials(root).values;
  assert.equal(values.GEMINI_API_KEY, 'synthetic-key');
  assert.equal(values.GEMINI_MODEL, 'gemini-3.5-flash-lite');
  assert.equal(values.UPSTASH_REDIS_REST_URL, 'https://mock.upstash.io');
  assert.equal(values.UPSTASH_REDIS_REST_TOKEN, 'mock-redis');
  assert.equal(values.OTHER, 'keep');
  assert.doesNotMatch(output, /synthetic-key|mock-redis/);
});

test('check não escreve nem chama rede e chave existente só muda com replace', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'uca-gemini-existing-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, '.env.local'), 'GEMINI_API_KEY=old-synthetic\nGEMINI_MODEL=gemini-2.5-flash\n');
  const before = await fs.readFile(path.join(root, '.env.local'), 'utf8');
  let output = '';
  const logger = { write(value) { output += value; } };
  await main(['--check'], root, { environment: {}, output: logger });
  assert.equal(await fs.readFile(path.join(root, '.env.local'), 'utf8'), before);
  await main([], root, { environment: {}, output: logger, askImpl: async () => { throw new Error('must not prompt'); } });
  assert.equal(await fs.readFile(path.join(root, '.env.local'), 'utf8'), before);
  await main(['--replace'], root, { environment: {}, output: logger, askImpl: async () => 'new-synthetic' });
  assert.equal(readLocalCredentials(root).values.GEMINI_API_KEY, 'new-synthetic');
  assert.doesNotMatch(output, /old-synthetic|new-synthetic/);
});

test('chave fornecida no ambiente pode ser salva localmente sem prompt nem chamada paga', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'uca-gemini-env-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await main([], root, {
    environment: { GEMINI_API_KEY: 'environment-synthetic', GEMINI_MODEL: '   ' },
    askImpl: async () => { throw new Error('must not prompt'); }
  });
  assert.equal(readLocalCredentials(root).values.GEMINI_API_KEY, 'environment-synthetic');
  assert.equal(readLocalCredentials(root).values.GEMINI_MODEL, 'gemini-3.5-flash-lite');
});

test('model-only configura o modelo validado sem exigir ou alterar a chave', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'uca-gemini-model-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, '.env.local'), 'UPSTASH_REDIS_REST_TOKEN=keep\n');
  let output = '';
  await main(['--model-only'], root, { environment: {}, output: { write(value) { output += value; } } });
  assert.equal(readLocalCredentials(root).values.GEMINI_MODEL, 'gemini-3.5-flash-lite');
  assert.equal(readLocalCredentials(root).values.GEMINI_API_KEY, undefined);
  assert.equal(readLocalCredentials(root).values.UPSTASH_REDIS_REST_TOKEN, 'keep');
  assert.doesNotMatch(output, /keep/);
});
