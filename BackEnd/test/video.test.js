const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { validateVideo } = require('../video-validation');
const { MysqlStore } = require('../mysql-store');

const origin = 'http://127.0.0.1:5173';
const valid = { title: 'Vídeo', url: 'https://youtu.be/abcdefghijk', description: '' };
let child;
let base;
let uploadDirectory;

before(async () => {
  uploadDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'uca-video-test-'));
  const listener = net.createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, [
    '--require', path.join(__dirname, '..', 'test-fixtures', 'video-server.js'),
    path.join(__dirname, '..', 'server.js')
  ], {
    env: { ...process.env, PORT: String(port), APP_ORIGIN: origin, UCA_VIDEO_STORAGE_DIR: uploadDirectory },
    stdio: ['ignore', 'ignore', 'pipe', 'ipc']
  });
  let errors = '';
  child.stderr.on('data', (data) => { errors += data; });
  await Promise.race([
    once(child, 'message'),
    once(child, 'exit').then(() => { throw new Error(`A API de teste não iniciou: ${errors}`); })
  ]);
});

after(async () => {
  if (child && child.exitCode === null) {
    child.kill();
    await once(child, 'exit');
  }
  for (const filename of await fs.readdir(uploadDirectory)) await fs.unlink(path.join(uploadDirectory, filename));
  await fs.rmdir(uploadDirectory);
});

test('valida links e dados do vídeo', () => {
  assert.equal(validateVideo({ ...valid, title: ' Vídeo ' }).title, 'Vídeo');
  assert.equal(validateVideo({ ...valid, url: 'https://cdn.example.com/a.mp4?token=1' }).url, 'https://cdn.example.com/a.mp4?token=1');
  assert.equal(validateVideo({ ...valid, url: 'https://youtube.com/shorts/abcdefghijk' }).url, 'https://youtube.com/shorts/abcdefghijk');
  for (const url of ['javascript:alert(1)', 'http://example.com/a.mp4', 'https://localhost/a.mp4',
    'https://127.0.0.1/a.mp4', 'https://youtube.com/watch?v=bad', 'https://example.com/a.html']) {
    assert.throws(() => validateVideo({ ...valid, url }));
  }
  assert.throws(() => validateVideo({ ...valid, id: 'forged' }));
  assert.throws(() => validateVideo({ ...valid, title: ' ' }));
});

test('armazena e recupera campos da coleção usando parâmetros SQL', async () => {
  const store = new MysqlStore({ host: '127.0.0.1', user: 'test', database: 'test' });
  const queries = [];
  store.pool.query = async (sql, values) => {
    queries.push({ sql, values });
    if (sql.startsWith('SELECT')) {
      return [[{ id: '1', id_type: 'string', ...valid, createdAt: '2026-01-01T00:00:00.000Z', extra_json: '{}' }]];
    }
    return [[]];
  };
  const result = await store.create('videos', { id: '1', ...valid, createdAt: '2026-01-01T00:00:00.000Z' });
  assert.equal(result.url, valid.url);
  assert.ok(queries[0].sql.includes('VALUES (?, ?, ?, ?, ?, ?, ?)'));
  assert.ok(queries[0].values.includes(valid.url));
  await store.close();
});

test('grava metadados do upload em transação e reverte falhas', async () => {
  const store = new MysqlStore({ host: '127.0.0.1', user: 'test', database: 'test' });
  const events = [];
  let fail = false;
  const connection = {
    async beginTransaction() { events.push('begin'); },
    async query() {
      events.push('insert');
      if (fail) throw new Error('Falha sintética');
    },
    async commit() { events.push('commit'); },
    async rollback() { events.push('rollback'); },
    release() { events.push('release'); }
  };
  store.pool.getConnection = async () => connection;
  const record = { id: 'test', title: 'Vídeo', url: '/video-files/test.mp4', description: '', createdAt: '2026-01-01' };
  assert.deepEqual(await store.createVideoUpload(record), record);
  assert.deepEqual(events, ['begin', 'insert', 'commit', 'release']);
  events.length = 0;
  fail = true;
  await assert.rejects(store.createVideoUpload(record), /Falha sintética/);
  assert.deepEqual(events, ['begin', 'insert', 'rollback', 'release']);
  await store.close();
});

test('upload valida sessão, CSRF, arquivo e publica o vídeo enviado', async () => {
  const upload = (headers = {}, bytes = Buffer.from('000000186674797069736f6d00000000', 'hex'), filename = 'video.mp4', type = 'video/mp4', title = 'Vídeo enviado') => {
    const body = new FormData();
    body.append('title', title);
    body.append('description', 'Descrição');
    body.append('file', new Blob([bytes], { type }), filename);
    return fetch(`${base}/videos/upload`, { method: 'POST', headers: { Origin: origin, ...headers }, body });
  };
  assert.equal((await upload()).status, 401);
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test', password: 'test' })
  });
  const cookie = login.headers.get('set-cookie').split(';', 1)[0];
  const csrf = (await login.json()).csrfToken;
  assert.equal((await upload({ Cookie: cookie })).status, 403);
  const headers = { Cookie: cookie, 'X-CSRF-Token': csrf };
  const mixed = new FormData();
  mixed.append('title', 'Vídeo');
  mixed.append('description', '');
  mixed.append('url', 'https://example.com/video.mp4');
  mixed.append('file', new Blob([Buffer.from('000000186674797069736f6d00000000', 'hex')], { type: 'video/mp4' }), 'video.mp4');
  assert.equal((await fetch(`${base}/videos/upload`, {
    method: 'POST', headers: { Origin: origin, ...headers }, body: mixed
  })).status, 400);
  assert.equal((await upload(headers, Buffer.from('not a video'))).status, 400);
  assert.equal((await upload(headers, Buffer.alloc(50 * 1024 * 1024 + 1))).status, 413);
  assert.equal((await upload(headers, undefined, undefined, undefined, 'Falha sintética')).status, 500);
  const maximumFile = Buffer.alloc(50 * 1024 * 1024);
  Buffer.from('000000186674797069736f6d00000000', 'hex').copy(maximumFile);
  assert.equal((await upload(headers, maximumFile)).status, 201);
  const response = await upload(headers);
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.match(result.url, /^\/video-files\/[a-f0-9-]+\.mp4$/);
  assert.equal(result.title, 'Vídeo enviado');
  const published = await (await fetch(`${base}/videos`)).json();
  assert.ok(published.some((video) => video.url === result.url && video.description === 'Descrição'));
  const file = await fetch(`${base}${result.url}`, { headers: { Range: 'bytes=0-7' } });
  assert.equal(file.status, 206);
  assert.match(file.headers.get('content-type'), /^video\/mp4/);
  assert.equal(file.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await file.arrayBuffer()).byteLength, 8);
  assert.equal((await fs.readdir(uploadDirectory)).length, 2);
  for (const [filename, mime, bytes] of [
    ['video.webm', 'video/webm', Buffer.from('1a45dfa3017765626d', 'hex')],
    ['video.mov', 'video/quicktime', Buffer.from('00000018667479707174202000000000', 'hex')]
  ]) {
    const saved = await upload(headers, bytes, filename, mime);
    assert.equal(saved.status, 201);
    const video = await saved.json();
    assert.equal((await fetch(`${base}${video.url}`)).headers.get('content-type'), mime);
  }
  assert.equal((await upload(headers, Buffer.from('not a video'), 'file.webm', 'video/webm')).status, 400);
  assert.equal((await upload(headers, Buffer.from('00000018667479707174202000000000', 'hex'), 'file.mp4', 'video/mp4')).status, 400);
  assert.equal((await fs.readdir(uploadDirectory)).length, 4);
});

test('exige sessão e CSRF para salvar e publica os vídeos criados', async () => {
  const post = (headers = {}, body = valid) => fetch(`${base}/videos`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
  assert.equal((await post()).status, 401);
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test', password: 'test' })
  });
  const csrf = (await login.json()).csrfToken;
  const cookie = login.headers.get('set-cookie').split(';', 1)[0];
  assert.equal((await post({ Cookie: cookie })).status, 403);
  const headers = { Cookie: cookie, 'X-CSRF-Token': csrf };
  assert.equal((await post(headers, { ...valid, url: 'javascript:alert(1)' })).status, 400);
  assert.equal((await post(headers)).status, 201);
  const videos = await (await fetch(`${base}/videos`)).json();
  const saved = videos.find((video) => video.url === valid.url);
  assert.equal(saved.title, valid.title);
});

test('cadastro de fotos exige sessão, CSRF, entidade, conquista, ano e imagem válidos', async () => {
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0u0AAAAASUVORK5CYII=';
  const validPhoto = { entity: ' UCA Master ', event: ' Corrida UCA ', date: '2026', image };
  const post = (body, headers = {}) => fetch(`${base}/fotos`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
  assert.equal((await post(validPhoto)).status, 401);
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test', password: 'test' })
  });
  const cookie = login.headers.get('set-cookie').split(';', 1)[0];
  const csrf = (await login.json()).csrfToken;
  assert.equal((await post(validPhoto, { Cookie: cookie })).status, 403);
  const headers = { Cookie: cookie, 'X-CSRF-Token': csrf };
  assert.equal((await post({ ...validPhoto, date: '2026-11-28' }, headers)).status, 400);
  assert.equal((await post({ ...validPhoto, date: '0000' }, headers)).status, 400);
  assert.equal((await post({ ...validPhoto, date: '26' }, headers)).status, 400);
  assert.equal((await post({ ...validPhoto, entity: ' ' }, headers)).status, 400);
  assert.equal((await post({ ...validPhoto, entity: 'x'.repeat(201) }, headers)).status, 400);
  assert.equal((await post({ ...validPhoto, event: ' ' }, headers)).status, 400);
  assert.equal((await post({ ...validPhoto, id: 'forged' }, headers)).status, 400);
  assert.equal((await post({ ...validPhoto, image: 'data:image/png;base64,YWJj' }, headers)).status, 400);
  const tooLarge = Buffer.alloc(2 * 1024 * 1024 + 1);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(tooLarge);
  assert.equal((await post({ ...validPhoto, image: `data:image/png;base64,${tooLarge.toString('base64')}` }, headers)).status, 413);
  const response = await post(validPhoto, headers);
  assert.equal(response.status, 201);
  const saved = await response.json();
  assert.equal(saved.entity, 'UCA Master');
  assert.equal(saved.event, 'Corrida UCA');
  assert.equal(saved.date, validPhoto.date);
  assert.equal(saved.image, image);
  const photos = await (await fetch(`${base}/fotos`)).json();
  assert.ok(photos.some((photo) => photo.id === saved.id && photo.entity === saved.entity && photo.date === '2026'));
});

test('edição e exclusão de fotografias exigem autorização e alteram apenas o registro escolhido', async () => {
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0u0AAAAASUVORK5CYII=';
  const replacement = `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]).toString('base64')}`;
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test', password: 'test' })
  });
  const cookie = login.headers.get('set-cookie').split(';', 1)[0];
  const csrf = (await login.json()).csrfToken;
  const headers = { Cookie: cookie, 'X-CSRF-Token': csrf };
  const request = (method, url, body, auth = headers) => fetch(`${base}${url}`, {
    method, headers: { Origin: origin, 'Content-Type': 'application/json', ...auth },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const original = { entity: 'Atleta de teste', event: 'Primeira conquista', date: '2026', image };
  const first = await (await request('POST', '/fotos', original)).json();
  const second = await (await request('POST', '/fotos', { ...original, event: 'Outra conquista' })).json();
  const url = `/fotos/${encodeURIComponent(first.id)}`;
  const changes = { entity: 'Atleta atualizado', event: 'Conquista atualizada', date: '2027' };
  assert.equal((await request('PUT', url, changes, {})).status, 401);
  assert.equal((await request('DELETE', url, undefined, {})).status, 401);
  assert.equal((await request('PUT', url, changes, { Cookie: cookie })).status, 403);
  assert.equal((await request('DELETE', url, undefined, { Cookie: cookie })).status, 403);
  assert.equal((await request('PUT', url, changes, { ...headers, Origin: 'http://example.test' })).status, 403);
  assert.equal((await request('DELETE', url, undefined, { ...headers, Origin: 'http://example.test' })).status, 403);
  assert.equal((await request('PUT', url, { ...changes, id: second.id })).status, 400);
  assert.equal((await request('PUT', url, { ...changes, image: 'data:image/png;base64,YWJj' })).status, 400);
  assert.equal((await request('PUT', '/fotos/inexistente', changes)).status, 404);
  assert.equal((await request('DELETE', '/fotos/inexistente')).status, 404);

  const edited = await (await request('PUT', url, changes)).json();
  assert.equal(edited.id, first.id);
  assert.equal(edited.createdAt, first.createdAt);
  assert.equal(edited.image, image);
  assert.equal(edited.entity, changes.entity);
  assert.equal(edited.event, changes.event);
  assert.equal(edited.date, changes.date);
  const replaced = await (await request('PUT', url, { ...changes, image: replacement })).json();
  assert.equal(replaced.image, replacement);
  const beforeDelete = await (await fetch(`${base}/fotos`)).json();
  assert.equal(beforeDelete.filter((photo) => photo.id === first.id).length, 1);
  assert.equal(beforeDelete.find((photo) => photo.id === second.id).image, image);
  assert.equal((await request('DELETE', url)).status, 200);
  const afterDelete = await (await fetch(`${base}/fotos`)).json();
  assert.ok(!afterDelete.some((photo) => photo.id === first.id));
  assert.deepEqual(afterDelete.find((photo) => photo.id === second.id), second);
  assert.equal((await request('DELETE', url)).status, 404);
});

test('gerenciamento de notícias preserva dados, valida alterações e protege agendamentos', async () => {
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0u0AAAAASUVORK5CYII=';
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test', password: 'test' })
  });
  const cookie = login.headers.get('set-cookie').split(';', 1)[0];
  const headers = { Cookie: cookie, 'X-CSRF-Token': (await login.json()).csrfToken };
  const request = (method, url, body, auth = headers) => fetch(`${base}${url}`, {
    method, headers: { Origin: origin, 'Content-Type': 'application/json', ...auth },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const article = {
    id: 'news-test', slug: 'url-original', title: 'Notícia de teste', content: 'Conteúdo original',
    category: 'Competições', publishedAt: '2020-01-01', status: 'published',
    coverImage: image, imageCaption: 'Legenda', author: 'Autoria original', imageCredit: 'Crédito'
  };
  assert.equal((await request('GET', '/admin/noticias', undefined, {})).status, 401);
  assert.equal((await request('POST', '/noticias', article)).status, 201);
  const other = { ...article, id: 'news-test-other', slug: 'outra-url', title: 'Outra notícia' };
  assert.equal((await request('POST', '/noticias', other)).status, 201);
  assert.equal((await request('PATCH', '/noticias/news-test', { title: 'Novo' }, {})).status, 401);
  assert.equal((await request('PATCH', '/noticias/news-test', { title: 'Novo' }, { Cookie: cookie })).status, 403);
  assert.equal((await request('DELETE', '/noticias/news-test', undefined, { Cookie: cookie })).status, 403);
  for (const invalid of [{ id: 'outra' }, { title: '' }, { category: 'Inválida' },
    { publishedAt: '2026-02-31' }, { status: 'draft' }, { coverImage: 'https://example.test/image.png' }]) {
    assert.equal((await request('PATCH', '/noticias/news-test', invalid)).status, 400);
  }
  assert.equal((await request('PATCH', '/noticias/news-test', { title: other.title })).status, 409);
  const editedResponse = await request('PATCH', '/noticias/news-test', {
    title: 'Notícia editada', content: 'Conteúdo atualizado', category: 'Eventos e comunicados',
    publishedAt: '2020-02-01', excerpt: 'Conteúdo atualizado', imageCaption: 'Nova legenda'
  });
  assert.equal(editedResponse.status, 200);
  const edited = await editedResponse.json();
  assert.equal(edited.id, article.id);
  assert.equal(edited.slug, article.slug);
  assert.equal(edited.coverImage, image);
  assert.equal(edited.author, article.author);
  assert.equal(edited.imageCredit, article.imageCredit);
  let visible = await (await request('GET', '/noticias', undefined, {})).json();
  assert.equal(visible.filter((item) => item.id === article.id).length, 1);
  assert.equal(visible.find((item) => item.id === article.id).title, 'Notícia editada');
  assert.equal((await request('PATCH', '/noticias/news-test', {
    publishedAt: '2999-01-01', status: 'scheduled', coverImage: ''
  })).status, 200);
  visible = await (await request('GET', '/noticias', undefined, {})).json();
  assert.ok(!visible.some((item) => item.id === article.id));
  const managed = await (await request('GET', '/admin/noticias')).json();
  assert.equal(managed.find((item) => item.id === article.id).status, 'scheduled');
  assert.equal((await request('DELETE', '/noticias/news-test')).status, 200);
  assert.equal((await request('DELETE', '/noticias/news-test')).status, 404);
  const remaining = await (await request('GET', '/admin/noticias')).json();
  assert.ok(!remaining.some((item) => item.id === article.id));
  assert.equal(remaining.find((item) => item.id === other.id).title, other.title);
  assert.equal((await request('DELETE', '/noticias/news-test-other')).status, 200);
});

test('salva prova e competição e mantém compatibilidade com fotos antigas', async () => {
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0u0AAAAASUVORK5CYII=';
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test', password: 'test' })
  });
  const headers = {
    Origin: origin, 'Content-Type': 'application/json',
    Cookie: login.headers.get('set-cookie').split(';', 1)[0],
    'X-CSRF-Token': (await login.json()).csrfToken
  };
  const request = (method, url, body) => fetch(`${base}${url}`, {
    method, headers, body: JSON.stringify(body)
  });
  const legacy = { entity: 'Atleta', event: 'Conquista antiga', date: '2026', image };
  const photo = { ...legacy, distance: ' 3.000 m ', competition: ' Troféu Brasil ' };
  assert.equal((await request('POST', '/fotos', { ...photo, competition: ' ' })).status, 400);
  assert.equal((await request('POST', '/fotos', { ...photo, competition: undefined })).status, 400);
  assert.equal((await request('POST', '/fotos', { ...photo, distance: 'x'.repeat(201) })).status, 400);
  const response = await request('POST', '/fotos', photo);
  assert.equal(response.status, 201);
  const created = await response.json();
  assert.equal(created.distance, '3.000 m');
  assert.equal(created.competition, 'Troféu Brasil');
  const saved = (await (await fetch(`${base}/fotos`)).json()).find((item) => item.id === created.id);
  assert.equal(saved.distance, created.distance);
  assert.equal(saved.competition, created.competition);
  const edited = await (await request('PUT', `/fotos/${created.id}`, legacy)).json();
  assert.equal(edited.distance, created.distance);
  assert.equal(edited.competition, created.competition);
  const old = await (await request('POST', '/fotos', legacy)).json();
  const oldEdited = await (await request('PUT', `/fotos/${old.id}`, legacy)).json();
  assert.equal(oldEdited.event, legacy.event);
  assert.equal(oldEdited.distance, undefined);
});

test('os dados das fotos são gravados usando parâmetros SQL', async () => {
  const store = new MysqlStore({ host: '127.0.0.1', user: 'test', database: 'test' });
  const queries = [];
  store.pool.query = async (sql, values) => {
    queries.push({ sql, values });
    if (sql.startsWith('SELECT')) {
      return [[{ id: 'photo', id_type: 'string', event: "Corrida ' UCA", date: '2026',
        image: 'data:image/png;base64,abc', createdAt: '2026-11-28T00:00:00.000Z', extra_json: '{"entity":"UCA Master"}' }]];
    }
    return [[]];
  };
  const photo = await store.create('fotos', { id: 'photo', entity: 'UCA Master', event: "Corrida ' UCA", date: '2026',
    image: 'data:image/png;base64,abc', createdAt: '2026-11-28T00:00:00.000Z' });
  assert.equal(photo.event, "Corrida ' UCA");
  assert.equal(photo.entity, 'UCA Master');
  assert.match(queries[0].sql, /VALUES \(\?, \?, \?, \?, \?, \?, \?\)/);
  assert.ok(queries[0].values.includes("Corrida ' UCA"));
  assert.ok(queries[0].values.includes('{"entity":"UCA Master"}'));
  const record = { id: 'photo', entity: 'Atleta', event: 'Título', distance: '3.000 m',
    competition: 'Troféu Brasil', date: '2026', image: 'data:image/png;base64,abc', createdAt: '2026-01-01' };
  const values = store.getRecordValues('fotos', record);
  assert.deepEqual(store.decodeRow('fotos', values), record);
  await store.close();
});

test('cadastro de membros exige administrador, CSRF e dados válidos', async () => {
  const member = { name: 'Pessoa de teste', birthDate: '01/02/2000', bra: 'BRA TESTE', state: 'SC' };
  const login = async (username) => {
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: 'test' })
    });
    const body = await response.json();
    return { Cookie: response.headers.get('set-cookie').split(';', 1)[0], 'X-CSRF-Token': body.csrfToken };
  };
  const post = (headers = {}, data = member) => fetch(`${base}/associados`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data)
  });
  assert.equal((await post()).status, 401);
  const memberHeaders = await login('test');
  assert.equal((await post(memberHeaders)).status, 403);
  const adminHeaders = await login('admin');
  assert.equal((await post({ Cookie: adminHeaders.Cookie })).status, 403);
  assert.equal((await post(adminHeaders, { ...member, birthDate: '31/02/2000' })).status, 400);
  assert.equal((await post(adminHeaders)).status, 201);
});

test('impede repetir o mesmo membro na sessão e libera após encerrá-la', async () => {
  const login = (username, password, cookie = '') => fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify({ username, password })
  });
  const first = await login('shared', 'first');
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  const cookie = first.headers.get('set-cookie').split(';', 1)[0];
  assert.equal(Object.hasOwn(firstBody, 'memberId'), false);
  const firstDuplicate = await login('shared', 'first', cookie);
  assert.equal(firstDuplicate.status, 409);
  assert.deepEqual(await firstDuplicate.json(), { message: 'Membro já registrado! Acesse Cadastro para inserir ou noticia ou depoimento ou video.' });
  assert.equal((await login('shared', 'first')).status, 200);

  const wrong = await login('shared', 'wrong', cookie);
  assert.equal(wrong.status, 401);
  const second = await login('shared', 'second', cookie);
  assert.equal(second.status, 200);
  const secondBody = await second.json();
  const secondCookie = second.headers.get('set-cookie').split(';', 1)[0];
  assert.notEqual(secondCookie, cookie);
  assert.notEqual(secondBody.csrfToken, firstBody.csrfToken);
  const previousSession = await fetch(`${base}/auth/session`, { headers: { Cookie: cookie } });
  assert.equal((await previousSession.json()).authenticated, false);
  assert.equal((await login('shared', 'first', cookie)).status, 401);

  const duplicate = await login('shared', 'first', secondCookie);
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), { message: 'Membro já registrado! Acesse Cadastro para inserir ou noticia ou depoimento ou video.' });
  const session = await fetch(`${base}/auth/session`, { headers: { Cookie: secondCookie } });
  assert.equal((await session.json()).authenticated, true);

  const logout = await fetch(`${base}/auth/logout`, {
    method: 'POST',
    headers: { Origin: origin, Cookie: secondCookie, 'X-CSRF-Token': secondBody.csrfToken }
  });
  assert.equal(logout.status, 204);
  assert.equal((await login('shared', 'first')).status, 200);
});

test('duas validações simultâneas do mesmo membro não geram duplicidade', async () => {
  const login = (username, password, cookie = '') => fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify({ username, password })
  });
  const first = await login('test', 'test');
  assert.equal(first.status, 200);
  const cookie = first.headers.get('set-cookie').split(';', 1)[0];
  const responses = await Promise.all([
    login('shared', 'first', cookie),
    login('shared', 'first', cookie)
  ]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 401]);
});

test('trocar de membro revoga a sessão anterior e preserva as permissões do novo membro', async () => {
  const login = (username, cookie = '') => fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify({ username, password: 'test' })
  });
  const admin = await login('admin');
  const oldCookie = admin.headers.get('set-cookie').split(';', 1)[0];
  const adminCsrf = (await admin.json()).csrfToken;
  const member = await login('test', oldCookie);
  assert.equal(member.status, 200);
  const newCookie = member.headers.get('set-cookie').split(';', 1)[0];
  const memberCsrf = (await member.json()).csrfToken;
  const memberData = { name: 'Pessoa de teste', birthDate: '01/02/2000', bra: 'BRA TESTE', state: 'SC' };
  const register = (cookie, csrf) => fetch(`${base}/associados`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
    body: JSON.stringify(memberData)
  });
  assert.equal((await register(oldCookie, adminCsrf)).status, 401);
  assert.equal((await register(newCookie, memberCsrf)).status, 403);
});
