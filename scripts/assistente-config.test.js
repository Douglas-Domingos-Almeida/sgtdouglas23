import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import config from '../vite.config.js';
import { readPublicSnapshot, readPublicSnapshotCollections, writePublicSnapshot } from './public-snapshot.js';
import { loadDevEnvironment } from './dev-environment.js';

test('o build público só configura a origem explícita do assistente, sem chave', () => {
  const previous = process.env.UCA_ASSISTENTE_API_BASE;
  const html = '<html><head></head></html>';
  try {
    delete process.env.UCA_ASSISTENTE_API_BASE;
    const plugin = config({ command: 'build', mode: 'public-snapshot' }).plugins[1];
    assert.doesNotMatch(plugin.transformIndexHtml.handler(html), /uca-assistente-api-base/);
    process.env.UCA_ASSISTENTE_API_BASE = 'https://api.example.org';
    const configured = config({ command: 'build', mode: 'public-snapshot' }).plugins[1];
    assert.match(configured.transformIndexHtml.handler(html), /name="uca-assistente-api-base" content="https:\/\/api.example.org"/);
    process.env.UCA_ASSISTENTE_API_BASE = 'https://api.example.org/path';
    assert.throws(() => config({ command: 'build', mode: 'public-snapshot' }), /sem caminho/);
  } finally {
    if (previous === undefined) delete process.env.UCA_ASSISTENTE_API_BASE;
    else process.env.UCA_ASSISTENTE_API_BASE = previous;
  }
});

test('função Vercel lê somente os dois JSONs públicos com manifesto íntegro', async (t) => {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'uca-chat-snapshot-'));
  const directory = path.join(temporary, 'snapshot');
  t.after(() => fs.rm(temporary, { recursive: true, force: true }));
  const data = { depoimentos: [], competicoes: [{ id: 'c', name: 'Pública', description: 'Evento' }], noticias: [{ id: 'n', title: 'Pública', status: 'published' }], videos: [], fotos: [] };
  writePublicSnapshot(data, { directory, generatedAt: '2026-01-01T00:00:00.000Z' });
  for (const name of ['depoimentos', 'videos', 'fotos']) await fs.rm(path.join(directory, 'dados', `${name}.json`));
  const { readAssistantPublicData } = await import('../api/assistente/chat.js');
  assert.deepEqual(readAssistantPublicData(directory), { news: data.noticias, competitions: data.competicoes });
  assert.throws(() => readPublicSnapshot(directory, { now: new Date('2026-01-02T01:00:00.000Z') }), /expirado/);
  const source = path.join(directory, 'dados', 'competicoes.json');
  await fs.writeFile(source, JSON.stringify([{ id: 'c', name: 'Alterada' }]));
  assert.throws(() => readAssistantPublicData(directory), /Integridade inválida/);
  assert.throws(() => readPublicSnapshotCollections(directory, ['depoimentos'], { checkAge: false }), /ausente/);
  const vercel = JSON.parse(await fs.readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.equal(vercel.functions['api/assistente/chat.js'].includeFiles, '{public-snapshot/{manifest.json,dados/noticias.json,dados/competicoes.json},docs/assistente/index.json}');
});

test('ambiente local carrega .env.local sem sobrescrever variáveis existentes', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'uca-chat-env-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const environment = { UCA_TEST_EXISTING: 'terminal' };
  assert.equal(loadDevEnvironment(directory, environment), environment);
  await fs.writeFile(path.join(directory, '.env'), 'UCA_TEST_OTHER=ignored\n');
  await fs.writeFile(path.join(directory, '.env.local'), 'UCA_TEST_EXISTING=file\nUCA_TEST_NEW="local value"\n');
  assert.deepEqual(loadDevEnvironment(directory, environment), { UCA_TEST_EXISTING: 'terminal', UCA_TEST_NEW: 'local value' });
  assert.equal(environment.UCA_TEST_OTHER, undefined);
});

test('exemplo conserva variáveis Upstash vazias e Git ignora arquivos locais', async () => {
  const example = await fs.readFile(new URL('../.env.example', import.meta.url), 'utf8');
  assert.match(example, /^UPSTASH_REDIS_REST_URL=$/m);
  assert.match(example, /^UPSTASH_REDIS_REST_TOKEN=$/m);
  assert.match(example, /^GEMINI_API_KEY=$/m);
  assert.match(example, /^GEMINI_MODEL=gemini-3.5-flash-lite$/m);
  const ignore = await fs.readFile(new URL('../.gitignore', import.meta.url), 'utf8');
  assert.match(ignore, /^\.env$/m);
  assert.match(ignore, /^\.env\.\*$/m);
  assert.match(ignore, /^!\.env\.example$/m);
});
