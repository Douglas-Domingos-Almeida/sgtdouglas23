import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { collectUploadedVideos, createPublicSnapshot } from './public-snapshot.js';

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
