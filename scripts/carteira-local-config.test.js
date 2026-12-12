import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import config from '../vite.config.js';

const require = createRequire(import.meta.url);

test('API local da carteira só é inserida no servidor de desenvolvimento quando autorizada', () => {
  const previous = process.env.UCA_CARTEIRA_LOCAL_API;
  const previousCpfOnly = process.env.UCA_CARTEIRA_LOCAL_CPF_ONLY;
  const html = '<meta name="uca-carteira-api-base" content="">';
  try {
    delete process.env.UCA_CARTEIRA_LOCAL_API;
    delete process.env.UCA_CARTEIRA_LOCAL_CPF_ONLY;
    let plugin = config({ command: 'serve', mode: 'development' }).plugins[0];
    assert.equal(plugin.transformIndexHtml(html), html);

    process.env.UCA_CARTEIRA_LOCAL_API = 'true';
    plugin = config({ command: 'serve', mode: 'development' }).plugins[0];
    assert.match(plugin.transformIndexHtml(html), /http:\/\/127\.0\.0\.1:3001/);
    assert.doesNotMatch(plugin.transformIndexHtml(html), /uca-carteira-local-cpf-only/);
    process.env.UCA_CARTEIRA_LOCAL_CPF_ONLY = 'true';
    plugin = config({ command: 'serve', mode: 'development' }).plugins[0];
    assert.match(plugin.transformIndexHtml(html), /name="uca-carteira-local-cpf-only" content="true"/);
    assert.throws(() => plugin.transformIndexHtml('<html></html>'), /Meta da API da carteira/);
    assert.equal(plugin.transformIndexHtml('<html></html>', { filename: path.resolve('other.html') }), '<html></html>');
    assert.equal(config({ command: 'build', mode: 'public-snapshot' }).plugins[0].apply, 'serve');

    process.env.UCA_CARTEIRA_LOCAL_API = 'invalid';
    assert.throws(() => config({ command: 'serve', mode: 'development' }), /UCA_CARTEIRA_LOCAL_API/);
    process.env.UCA_CARTEIRA_LOCAL_API = 'false';
    assert.throws(() => config({ command: 'serve', mode: 'development' }), /exige UCA_CARTEIRA_LOCAL_API/);
    process.env.UCA_CARTEIRA_LOCAL_CPF_ONLY = 'invalid';
    assert.throws(() => config({ command: 'serve', mode: 'development' }), /UCA_CARTEIRA_LOCAL_CPF_ONLY/);
  } finally {
    if (previous === undefined) delete process.env.UCA_CARTEIRA_LOCAL_API;
    else process.env.UCA_CARTEIRA_LOCAL_API = previous;
    if (previousCpfOnly === undefined) delete process.env.UCA_CARTEIRA_LOCAL_CPF_ONLY;
    else process.env.UCA_CARTEIRA_LOCAL_CPF_ONLY = previousCpfOnly;
  }
});

test('build público usa apenas coleções sintéticas permitidas e preserva a galeria', async () => {
  const storePath = require.resolve('../BackEnd/mysql-store.js');
  const configPath = require.resolve('../BackEnd/mysql-config.js');
  const previousStore = require.cache[storePath];
  const previousConfig = require.cache[configPath];
  const requested = [];
  let closed = false;
  const gallery = [{ id: 'publica', event: 'Evento', date: '2026', image: 'data:image/png;base64,cHVibGlj' }];
  const data = { depoimentos: [], competicoes: [], noticias: [], videos: [], fotos: gallery };
  class SyntheticStore {
    async initialize() {}
    async list(collection) {
      requested.push(collection);
      assert.ok(Object.hasOwn(data, collection), `Coleção não autorizada: ${collection}`);
      return data[collection];
    }
    async close() { closed = true; }
  }
  require.cache[storePath] = { id: storePath, filename: storePath, loaded: true, exports: { MysqlStore: SyntheticStore } };
  require.cache[configPath] = { id: configPath, filename: configPath, loaded: true, exports: { loadMysqlConfig: () => ({}) } };
  const outputs = new Map();
  try {
    const plugin = config({ command: 'build', mode: 'public-snapshot' }).plugins[1];
    await plugin.generateBundle.call({
      emitFile(asset) {
        if (asset.fileName.startsWith('dados/')) outputs.set(asset.fileName, JSON.parse(asset.source));
      }
    });
    assert.deepEqual(requested, ['depoimentos', 'noticias', 'competicoes', 'videos', 'fotos']);
    assert.deepEqual(outputs.get('dados/fotos.json'), gallery);
    assert.equal(outputs.has('dados/Associados.json'), false);
    assert.equal(closed, true);
  } finally {
    if (previousStore) require.cache[storePath] = previousStore;
    else delete require.cache[storePath];
    if (previousConfig) require.cache[configPath] = previousConfig;
    else delete require.cache[configPath];
  }
});
