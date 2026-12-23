import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { collectUploadedVideos, createPublicSnapshot, getPublicSnapshotDirectory, publicSnapshotFiles, readPublicSnapshot, writePublicSnapshot } from './public-snapshot.js';

const emptyDatabase = () => ({ depoimentos: [], competicoes: [], noticias: [], videos: [], fotos: [] });
const uploadName = '12345678-1234-4123-8123-123456789abc.webm';

function temporary(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'uca-public-snapshot-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function writeFixture(directory, name, content) {
  const file = path.join(directory, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

function readManifest(directory) {
  return JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8'));
}

function writeManifest(directory, manifest) {
  if (manifest.manifestHash) {
    const canonical = (value) => Array.isArray(value) ? value.map(canonical)
      : value !== null && typeof value === 'object' ? Object.fromEntries(Object.keys(value).filter((key) => key !== 'manifestHash').sort().map((key) => [key, canonical(value[key])]))
        : value;
    manifest.manifestHash = createHash('sha256').update(JSON.stringify(canonical(manifest))).digest('hex');
  }
  fs.writeFileSync(path.join(directory, 'manifest.json'), JSON.stringify(manifest));
}

function tamperCollection(directory, collection, records) {
  const relative = `dados/${collection}.json`;
  const source = Buffer.from(JSON.stringify(records));
  fs.writeFileSync(path.join(directory, relative), source);
  const manifest = readManifest(directory);
  manifest.collections[collection] = { path: relative, sha256: createHash('sha256').update(source).digest('hex'), count: records.length };
  writeManifest(directory, manifest);
}

test('exports only public collections and allowed record fields', () => {
  const result = createPublicSnapshot({
    admin: { password: 'not-public' },
    depoimentos: [{ id: '1', quote: 'Depoimento', internalNote: 'private' }],
    competicoes: [{ id: '2', image: 'data:image/png;base64,abc', secret: 'private' }],
    noticias: [{ id: '3', status: 'published', content: 'Notícia', internalNote: 'private' }],
    videos: [{ id: '4', title: 'Vídeo', url: 'https://example.com/video.mp4', secret: 'private' }],
    fotos: [{ id: '5', entity: 'UCA Master', event: 'Corrida', distance: '3.000 m', competition: 'Troféu Brasil', date: '2026', image: 'data:image/png;base64,abc', secret: 'private' }],
    Associados: [{ CPF: 'synthetic-private-cpf', foto: 'synthetic-private-photo' }]
  });
  assert.deepEqual(Object.keys(result), ['depoimentos', 'competicoes', 'noticias', 'videos', 'fotos']);
  assert.deepEqual(result.depoimentos, [{ id: '1', quote: 'Depoimento' }]);
  assert.deepEqual(result.competicoes, [{ id: '2', image: 'data:image/png;base64,abc' }]);
  assert.deepEqual(result.noticias, [{ id: '3', content: 'Notícia', status: 'published' }]);
  assert.deepEqual(result.videos, [{ id: '4', title: 'Vídeo', url: 'https://example.com/video.mp4' }]);
  assert.deepEqual(result.fotos, [{ id: '5', entity: 'UCA Master', event: 'Corrida', distance: '3.000 m', competition: 'Troféu Brasil', date: '2026', image: 'data:image/png;base64,abc' }]);
  assert.doesNotMatch(JSON.stringify(result), /synthetic-private-(cpf|photo)/);
});

test('does not export drafts, future schedules or invalid scheduled dates', () => {
  const statuses = [
    { id: 'published', status: 'published' },
    { id: 'draft', status: 'draft' },
    { id: 'due', status: 'scheduled', publishedAt: '2026-10-30' },
    { id: 'future', status: 'scheduled', publishedAt: '2026-10-31' },
    { id: 'invalid', status: 'scheduled', publishedAt: '2026-02-30' },
    { id: 'empty', status: 'scheduled', publishedAt: '' }
  ];
  const result = createPublicSnapshot({
    depoimentos: [], competicoes: [], noticias: statuses, videos: [], fotos: []
  }, '2026-10-30');
  assert.deepEqual(result.noticias.map((item) => item.id), ['published', 'due']);
});

test('fails explicitly for missing collections or malformed records', () => {
  assert.throws(() => createPublicSnapshot({}), /depoimentos/);
  assert.throws(() => createPublicSnapshot({
    depoimentos: [null], competicoes: [], noticias: []
  }), /registro inválido/);
});

test('exporta apenas vídeos locais referenciados e falha se o arquivo estiver ausente', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'uca-snapshot-test-'));
  const name = '12345678-1234-4123-8123-123456789abc.webm';
  const file = path.join(directory, name);
  try {
    fs.writeFileSync(file, 'video');
    const videos = [{ url: `/video-files/${name}` }, { url: `/video-files/${name}` }, { url: 'https://example.com/video.mp4' }];
    const assets = collectUploadedVideos(videos, directory);
    assert.equal(assets.length, 1);
    assert.equal(assets[0].fileName, `video-files/${name}`);
    assert.equal(assets[0].source.toString(), 'video');
    fs.unlinkSync(file);
    assert.throws(() => collectUploadedVideos(videos, directory), /ENOENT/);
    assert.throws(() => collectUploadedVideos([{ url: '/video-files/../../unsafe.mp4' }], directory), /inválido/);
  } finally {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    fs.rmdirSync(directory);
  }
});

test('o diretório padrão é estável e o override de snapshot é explícito', () => {
  assert.equal(getPublicSnapshotDirectory({}), path.resolve('public-snapshot'));
  assert.equal(getPublicSnapshotDirectory({ UCA_PUBLIC_SNAPSHOT_DIR: 'snapshot-test' }), path.resolve('snapshot-test'));
});

test('Vercel usa instalação da raiz, build público e validade de 24 horas', () => {
  const config = JSON.parse(fs.readFileSync(path.resolve('vercel.json'), 'utf8'));
  assert.equal(config.installCommand, 'npm ci');
  assert.equal(config.buildCommand, 'npm run build:public');
  assert.equal(config.env.UCA_PUBLIC_SNAPSHOT_MAX_AGE_HOURS, '24');
});

test('exporta cinco coleções e mídias com manifesto íntegro e sem credenciais', (t) => {
  const temporaryDirectory = temporary(t);
  const directory = path.join(temporaryDirectory, 'snapshot');
  const uploads = path.join(temporaryDirectory, 'uploads');
  const staticFiles = path.join(temporaryDirectory, 'static');
  writeFixture(uploads, uploadName, 'video');
  writeFixture(staticFiles, 'imagens/noticias/foto.jpg', 'image');
  const database = {
    ...emptyDatabase(),
    noticias: [{ id: '1', status: 'published', coverImage: '/imagens/noticias/foto.jpg?versao=1', internalNote: 'private' }],
    videos: [{ id: '2', url: `/video-files/${uploadName}`, secret: 'private' }]
  };
  const manifest = writePublicSnapshot(database, { directory, videoDirectory: uploads, staticDirectory: staticFiles, generatedAt: '2026-12-21T12:00:00.000Z' });
  assert.equal(manifest.source, 'mysql');
  assert.deepEqual(Object.keys(manifest.collections), ['depoimentos', 'competicoes', 'noticias', 'videos', 'fotos']);
  assert.deepEqual(manifest.media.map((media) => media.path), ['imagens/noticias/foto.jpg', `video-files/${uploadName}`]);
  const result = readPublicSnapshot(directory, { now: new Date('2026-12-21T13:00:00.000Z') });
  assert.equal(result.database.noticias[0].coverImage, '/imagens/noticias/foto.jpg?versao=1');
  assert.equal(Object.hasOwn(result.database.noticias[0], 'internalNote'), false);
  assert.equal(Object.hasOwn(result.database.videos[0], 'secret'), false);
  assert.deepEqual(result.assets.map((asset) => asset.source.toString()), ['image', 'video']);
  assert.doesNotMatch(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8'), /password|secret|internalNote|MYSQL/);
});

test('rejeita snapshot ausente, coleção inválida, hash alterado e mídia ausente', (t) => {
  const temporaryDirectory = temporary(t);
  const directory = path.join(temporaryDirectory, 'snapshot');
  assert.throws(() => readPublicSnapshot(directory), /Snapshot público ausente/);
  writePublicSnapshot(emptyDatabase(), { directory });
  const file = path.join(directory, 'dados', 'fotos.json');
  fs.writeFileSync(file, '{}');
  assert.throws(() => readPublicSnapshot(directory), /Integridade inválida.*fotos/);
  fs.unlinkSync(file);
  assert.throws(() => readPublicSnapshot(directory), /Arquivo ausente.*fotos/);

  const other = path.join(temporaryDirectory, 'other');
  const uploads = path.join(temporaryDirectory, 'uploads');
  writeFixture(uploads, uploadName, 'video');
  writePublicSnapshot({ ...emptyDatabase(), videos: [{ id: '1', url: `/video-files/${uploadName}` }] }, { directory: other, videoDirectory: uploads });
  fs.unlinkSync(path.join(other, 'video-files', uploadName));
  assert.throws(() => readPublicSnapshot(other), /Arquivo ausente.*video-files/);
});

test('rejeita manifesto inválido, campos privados, notícia não pública e mídia não referenciada', (t) => {
  const temporaryDirectory = temporary(t);
  const directory = path.join(temporaryDirectory, 'snapshot');
  writePublicSnapshot(emptyDatabase(), { directory });
  fs.writeFileSync(path.join(directory, 'manifest.json'), '{');
  assert.throws(() => readPublicSnapshot(directory), /manifesto.*JSON válido/);

  const invalid = path.join(temporaryDirectory, 'invalid');
  writePublicSnapshot(emptyDatabase(), { directory: invalid });
  const manifest = readManifest(invalid);
  delete manifest.collections.fotos;
  writeManifest(invalid, manifest);
  assert.throws(() => readPublicSnapshot(invalid), /exatamente as cinco coleções/);

  const privateSnapshot = path.join(temporaryDirectory, 'private');
  writePublicSnapshot({ ...emptyDatabase(), fotos: [{ id: '1', secret: 'private' }] }, { directory: privateSnapshot });
  assert.equal(Object.hasOwn(readPublicSnapshot(privateSnapshot).database.fotos[0], 'secret'), false);
  tamperCollection(privateSnapshot, 'fotos', [{ id: '1', secret: 'private' }]);
  assert.throws(() => readPublicSnapshot(privateSnapshot), /Campos não públicos.*secret/);

  const draft = path.join(temporaryDirectory, 'draft');
  writePublicSnapshot({ ...emptyDatabase(), noticias: [{ id: '1', status: 'draft' }] }, { directory: draft });
  assert.deepEqual(readPublicSnapshot(draft).database.noticias, []);
  tamperCollection(draft, 'noticias', [{ id: '1', status: 'draft' }]);
  assert.throws(() => readPublicSnapshot(draft), /Notícia não pública/);

  const extra = path.join(temporaryDirectory, 'extra');
  writePublicSnapshot(emptyDatabase(), { directory: extra });
  const extraManifest = readManifest(extra);
  extraManifest.media.push({ kind: 'upload', path: `video-files/${uploadName}`, sha256: 'a'.repeat(64), bytes: 1 });
  writeManifest(extra, extraManifest);
  assert.throws(() => readPublicSnapshot(extra), /Mídia não referenciada/);
});

test('rejeita caminhos de mídia perigosos e mantém o snapshot anterior se a exportação falhar', (t) => {
  const temporaryDirectory = temporary(t);
  const directory = path.join(temporaryDirectory, 'snapshot');
  writePublicSnapshot(emptyDatabase(), { directory });
  const previous = fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8');
  assert.throws(() => writePublicSnapshot({ ...emptyDatabase(), videos: [{ id: '1', url: '/video-files/../../outside.mp4' }] }, { directory }), /inválido/);
  assert.throws(() => writePublicSnapshot({ ...emptyDatabase(), fotos: [{ id: '1', image: 'imagens/../../outside.jpg' }] }, { directory }), /inválido/);
  assert.throws(() => writePublicSnapshot({ ...emptyDatabase(), fotos: [{ id: '1', image: 'private/secret.jpg' }] }, { directory }), /fora dos diretórios/);
  assert.throws(() => writePublicSnapshot({ ...emptyDatabase(), videos: [{ id: '1', url: `/video-files/${uploadName}` }] }, { directory, videoDirectory: path.join(temporaryDirectory, 'missing') }), /Mídia referenciada não encontrada/);
  assert.equal(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8'), previous);
});

test('não sobrescreve arquivos estranhos no diretório do snapshot', (t) => {
  const directory = path.join(temporary(t), 'snapshot');
  writePublicSnapshot(emptyDatabase(), { directory });
  writeFixture(directory, 'notas-do-usuario.txt', 'preservar');
  assert.throws(() => writePublicSnapshot(emptyDatabase(), { directory }), /arquivo fora do snapshot gerenciado/);
  assert.equal(fs.readFileSync(path.join(directory, 'notas-do-usuario.txt'), 'utf8'), 'preservar');
});

test('a validade padrão é 24 horas e rejeita snapshot expirado', (t) => {
  const directory = path.join(temporary(t), 'snapshot');
  writePublicSnapshot(emptyDatabase(), { directory, generatedAt: '2026-12-21T12:00:00.000Z' });
  assert.doesNotThrow(() => readPublicSnapshot(directory, { now: new Date('2026-12-22T12:00:00.000Z') }));
  assert.throws(() => readPublicSnapshot(directory, { now: new Date('2026-12-22T12:00:00.001Z') }), /limite de 24 horas/);
  assert.throws(() => readPublicSnapshot(directory, { maxAgeHours: 24, now: new Date('2026-12-22T12:00:00.001Z') }), /expirado/);
  assert.throws(() => readPublicSnapshot(directory, { maxAgeHours: 1, now: new Date('2026-12-22T12:00:00.000Z') }), /expirado/);
  assert.throws(() => readPublicSnapshot(directory, { maxAgeHours: 0 }), /número positivo/);
  assert.throws(() => readPublicSnapshot(directory, { maxAgeHours: Number.NaN }), /número positivo/);
  assert.throws(() => readPublicSnapshot(directory, { maxAgeHours: 48 }), /máxima permitida é de 24/);
  assert.throws(() => readPublicSnapshot(directory, { now: new Date('2026-12-21T11:00:00.000Z') }), /Data de exportação no futuro/);
});

test('data de exportação inválida e manifesto adulterado falham explicitamente', (t) => {
  const directory = path.join(temporary(t), 'snapshot');
  assert.throws(() => writePublicSnapshot(emptyDatabase(), { directory, generatedAt: 'invalid' }), /generatedAt/);
  writePublicSnapshot(emptyDatabase(), { directory });
  const manifest = readManifest(directory);
  manifest.generatedAt = '2026-99-99T99:99:99.000Z';
  writeManifest(directory, manifest);
  assert.throws(() => readPublicSnapshot(directory), /generatedAt/);
  const valid = readManifest(directory);
  valid.generatedAt = '2026-12-21T12:00:00.000Z';
  fs.writeFileSync(path.join(directory, 'manifest.json'), JSON.stringify(valid));
  assert.throws(() => readPublicSnapshot(directory), /Integridade inválida no manifesto/);
});

test('snapshot copiado mantém hashes e lista exata de arquivos versionáveis', (t) => {
  const temporaryDirectory = temporary(t);
  const original = path.join(temporaryDirectory, 'snapshot');
  const copied = path.join(temporaryDirectory, 'checkout');
  const uploads = path.join(temporaryDirectory, 'uploads');
  writeFixture(uploads, uploadName, 'video');
  const manifest = writePublicSnapshot({ ...emptyDatabase(), videos: [{ id: '1', url: `/video-files/${uploadName}` }] }, { directory: original, videoDirectory: uploads });
  fs.cpSync(original, copied, { recursive: true });
  assert.deepEqual(readPublicSnapshot(copied).manifest, manifest);
  assert.deepEqual(publicSnapshotFiles(manifest), [
    'manifest.json', 'dados/depoimentos.json', 'dados/competicoes.json', 'dados/noticias.json',
    'dados/videos.json', 'dados/fotos.json', `video-files/${uploadName}`
  ]);
  const check = spawnSync(process.execPath, [path.resolve('scripts/check-public-snapshot.js')], {
    cwd: process.cwd(), env: { ...process.env, UCA_PUBLIC_SNAPSHOT_DIR: copied }, encoding: 'utf8'
  });
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /Snapshot público íntegro/);
  assert.match(check.stdout, /manifest\.json/);
  assert.match(check.stdout, /video-files/);
});

test('build público usa somente snapshot e funciona sem configuração MySQL', (t) => {
  const temporaryDirectory = temporary(t);
  const snapshot = path.join(temporaryDirectory, 'snapshot');
  const output = path.join(temporaryDirectory, 'dist');
  const uploads = path.join(temporaryDirectory, 'uploads');
  writeFixture(uploads, uploadName, 'video');
  writePublicSnapshot({ ...emptyDatabase(), videos: [{ id: '1', url: `/video-files/${uploadName}` }] }, { directory: snapshot, videoDirectory: uploads });
  const vite = path.resolve('node_modules/vite/bin/vite.js');
  const environment = { ...process.env, UCA_PUBLIC_SNAPSHOT_DIR: snapshot, MYSQL_PASSWORD: '', MYSQL_HOST: 'invalid.invalid', UCA_MYSQL_CONFIG_FILE: path.join(temporaryDirectory, 'missing-mysql.json') };
  const build = spawnSync(process.execPath, [vite, 'build', '--mode', 'public-snapshot', '--outDir', output, '--emptyOutDir'], { cwd: process.cwd(), env: environment, encoding: 'utf8' });
  assert.equal(build.status, 0, build.stderr || build.stdout);
  assert.match(fs.readFileSync(path.join(output, 'index.html'), 'utf8'), /uca-public-data/);
  for (const collection of ['depoimentos', 'competicoes', 'noticias', 'videos', 'fotos']) {
    assert.equal(Array.isArray(JSON.parse(fs.readFileSync(path.join(output, 'dados', `${collection}.json`), 'utf8'))), true);
  }
  assert.equal(fs.readFileSync(path.join(output, 'video-files', uploadName), 'utf8'), 'video');

  const missing = spawnSync(process.execPath, [vite, 'build', '--mode', 'public-snapshot', '--outDir', output, '--emptyOutDir'], { cwd: process.cwd(), env: { ...environment, UCA_PUBLIC_SNAPSHOT_DIR: path.join(temporaryDirectory, 'missing') }, encoding: 'utf8' });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr + missing.stdout, /Snapshot público ausente/);

  const invalidAge = spawnSync(process.execPath, [vite, 'build', '--mode', 'public-snapshot', '--outDir', output, '--emptyOutDir'], { cwd: process.cwd(), env: { ...environment, UCA_PUBLIC_SNAPSHOT_MAX_AGE_HOURS: '' }, encoding: 'utf8' });
  assert.notEqual(invalidAge.status, 0);
  assert.match(invalidAge.stderr + invalidAge.stdout, /número positivo/);

  const expired = path.join(temporaryDirectory, 'expired');
  writePublicSnapshot(emptyDatabase(), { directory: expired, generatedAt: '2020-01-01T00:00:00.000Z' });
  const expiredBuild = spawnSync(process.execPath, [vite, 'build', '--mode', 'public-snapshot', '--outDir', output, '--emptyOutDir'], { cwd: process.cwd(), env: { ...environment, UCA_PUBLIC_SNAPSHOT_DIR: expired }, encoding: 'utf8' });
  assert.notEqual(expiredBuild.status, 0);
  assert.match(expiredBuild.stderr + expiredBuild.stdout, /Snapshot público expirado/);
});
