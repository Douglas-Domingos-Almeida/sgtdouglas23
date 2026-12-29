const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const express = require('express');
const jsonServer = require('json-server');
const multer = require('multer');
const { isVisibleNews, publicNews } = require('./public-news');
const { MysqlStore } = require('./mysql-store');
const { loadMysqlConfig } = require('./mysql-config');
const { loadOptionalAdminConfig } = require('./admin-config');
const { authenticateAssociado } = require('./associados-auth');
const { validateAssociado, createAssociado } = require('./associados-registration');
const { validateVideo, validateVideoDetails } = require('./video-validation');
const { parseImageDataUrl } = require('./image-storage');
const { maximumVideoSize, videoTypes, getVideoStorageDirectory, getUploadedVideoName, validateVideoFile, removeVideoUploadFile } = require('./video-uploads');
const { getAllowedOrigins } = require('./origin-policy');
const { createChatRouter } = require('./assistente-api');
const { createUpstashLimiter } = require('./assistente-rate-limit');

const server = jsonServer.create();
const databasePath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, 'db.json');
const dataStore = new MysqlStore(loadMysqlConfig());
let adminConfig = null;
try {
  adminConfig = loadOptionalAdminConfig();
  if (!adminConfig) console.warn('Acesso administrativo desativado: configure uma conta administrativa individual.');
} catch {
  console.error('Acesso administrativo desativado: configuração administrativa inválida.');
}
const validCategories = new Set([
  'Notícias da UCA Master',
  'Competições',
  'Resultados e conquistas',
  'Histórias de atletas',
  'Eventos e comunicados',
  'Atletismo Master em geral'
]);
const validCompetitionCategories = new Set(['Nacional', 'Internacional']);
const validEnrollmentStatuses = new Set(['open', 'closed']);
const validCompetitionFields = new Set([
  'id', 'name', 'category', 'enrollmentStatus', 'expectedDate', 'expectedEndDate', 'description', 'image'
]);
const maximumImageSize = 2 * 1024 * 1024;
const sessionDurationMs = 8 * 60 * 60 * 1000;
const loginWindowMs = 15 * 60 * 1000;
const maximumLoginAttempts = 5;
const sessions = new Map();
const loginAttempts = new Map();
const videoStorageDirectory = getVideoStorageDirectory();
const videoUpload = multer({
  storage: multer.diskStorage({
    destination(request, file, callback) {
      fs.mkdir(videoStorageDirectory, { recursive: true }).then(() => callback(null, videoStorageDirectory), callback);
    },
    filename(request, file, callback) {
      callback(null, `${crypto.randomUUID()}.upload`);
    }
  }),
  limits: { fileSize: maximumVideoSize + 1, files: 1, fields: 2, fieldSize: 4096, parts: 3 }
}).single('file');

const allowedOrigins = getAllowedOrigins(
  process.env.APP_ORIGIN || 'http://127.0.0.1:5173',
  process.env.APP_LOCAL_ADDITIONAL_ORIGIN,
  process.env.NODE_ENV
);
const cookieSecure = process.env.AUTH_COOKIE_SECURE === 'true';

if (process.env.NODE_ENV === 'production' && !cookieSecure) {
  throw new Error('AUTH_COOKIE_SECURE=true é obrigatório em produção, com HTTPS configurado.');
}

function normalizeTitle(title) {
  return title.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
}

function isValidIsoDate(value) {
  if (value === '') return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsedDate = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value;
}

function getCompetitionValidationError(competition) {
  if (!competition || typeof competition !== 'object' || Array.isArray(competition)) {
    return 'Os dados da competição são inválidos.';
  }
  if (Object.keys(competition).some((field) => !validCompetitionFields.has(field))) {
    return 'Os dados da competição contêm campos não permitidos.';
  }
  if (typeof competition.id !== 'string' || !competition.id.trim()) {
    return 'O identificador da competição é obrigatório.';
  }
  if (typeof competition.name !== 'string' || !competition.name.trim() || competition.name.length > 100) {
    return 'Informe um nome de competição com até 100 caracteres.';
  }
  if (!validCompetitionCategories.has(competition.category)) {
    return 'A categoria da competição deve ser Nacional ou Internacional.';
  }
  if (!validEnrollmentStatuses.has(competition.enrollmentStatus)) {
    return 'O status das inscrições não é válido.';
  }
  if (typeof competition.description !== 'string' || competition.description.length > 500) {
    return 'A descrição deve ter no máximo 500 caracteres.';
  }
  if (!isValidIsoDate(competition.expectedDate)) {
    return 'Informe uma data prevista válida.';
  }
  if (Object.hasOwn(competition, 'expectedEndDate')) {
    if (!isValidIsoDate(competition.expectedEndDate)) {
      return 'Informe uma data final prevista válida.';
    }
    if (Boolean(competition.expectedDate) !== Boolean(competition.expectedEndDate)) {
      return 'Informe as datas inicial e final previstas da competição.';
    }
    if (competition.expectedDate && competition.expectedEndDate < competition.expectedDate) {
      return 'A data final não pode ser anterior à data inicial.';
    }
  }
  const imageMatch = typeof competition.image === 'string'
    ? competition.image.match(/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]*={0,2})$/)
    : null;
  if (!imageMatch) return 'A imagem deve ser JPG ou PNG válida.';
  const imageBytes = Buffer.from(imageMatch[2], 'base64');
  if (imageBytes.length > maximumImageSize) {
    return 'A imagem deve ter no máximo 2 MB.';
  }
  const isPng = imageMatch[1] === 'png'
    && imageBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isJpeg = imageMatch[1] === 'jpeg'
    && imageBytes[0] === 255 && imageBytes[1] === 216 && imageBytes[2] === 255;
  if (!isPng && !isJpeg) return 'O conteúdo do arquivo não corresponde a uma imagem JPG ou PNG válida.';
  return '';
}

function getSessionToken(request) {
  const cookie = request.headers.cookie || '';
  const match = cookie.match(/(?:^|;\s*)uca_admin_session=([a-f0-9]{64})(?:;|$)/);
  return match?.[1] || '';
}

function getSession(request) {
  const token = getSessionToken(request);
  if (!token) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const session = sessions.get(tokenHash);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(tokenHash);
    return null;
  }
  return { ...session, tokenHash };
}

function setSessionCookie(response, token, maxAgeSeconds) {
  const attributes = [
    `uca_admin_session=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (cookieSecure) attributes.push('Secure');
  response.setHeader('Set-Cookie', attributes.join('; '));
}

function clearSessionCookie(response) {
  setSessionCookie(response, '', 0);
}

function safeEqual(left, right) {
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function isValidCsrfRequest(request, session) {
  return isAdminOrigin(request)
    && safeEqual(Buffer.from(request.headers['x-csrf-token'] || ''), Buffer.from(session.csrfToken));
}

function isAdminOrigin(request) {
  return allowedOrigins.has(request.headers.origin);
}

function setCorsHeaders(request, response) {
  response.setHeader('Vary', 'Origin');
  if (isAdminOrigin(request)) {
    response.setHeader('Access-Control-Allow-Origin', request.headers.origin);
    response.setHeader('Access-Control-Allow-Credentials', 'true');
    response.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, X-CSRF-Token');
  }
}

function getLoginThrottle(request) {
  const now = Date.now();
  for (const [address, limit] of loginAttempts) {
    if (limit.resetAt <= now) loginAttempts.delete(address);
  }
  const address = request.socket.remoteAddress || 'unknown';
  let limit = loginAttempts.get(address);
  if (!limit || limit.resetAt <= now) {
    limit = { count: 0, resetAt: now + loginWindowMs };
    loginAttempts.set(address, limit);
  }
  if (loginAttempts.size > 10000) {
    const oldestAddress = loginAttempts.keys().next().value;
    if (oldestAddress !== undefined) loginAttempts.delete(oldestAddress);
  }
  return limit;
}

server.use((request, response, next) => {
  setCorsHeaders(request, response);
  if (request.method === 'OPTIONS') {
    if (request.headers.origin && !isAdminOrigin(request)) {
      response.status(403).json({ message: 'Origem não autorizada.' });
      return;
    }
    response.status(204).end();
    return;
  }
  next();
});
server.use((request, response, next) => {
  if (request.method === 'GET' && request.path === '/') {
    response.status(404).json({ message: 'Recurso não encontrado.' });
    return;
  }
  next();
});
server.use(jsonServer.defaults({ noCors: true, bodyParser: false }));
server.use(createChatRouter({
  apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY,
  model: process.env.GEMINI_MODEL,
  allowedOrigin: (origin) => allowedOrigins.has(origin),
  sharedLimiter: process.env.NODE_ENV === 'production' ? createUpstashLimiter(process.env) : undefined,
  getPublicData: async () => {
    const [news, competitions] = await Promise.all([dataStore.list('noticias'), dataStore.list('competicoes')]);
    return { news: news.filter(isVisibleNews).map(publicNews), competitions };
  }
}));
server.use(express.json({ limit: '3mb', strict: true }));

server.use(async (request, response, next) => {
  if (request.path === '/auth/session' && request.method === 'GET') {
    const session = getSession(request);
    if (!session && getSessionToken(request)) clearSessionCookie(response);
    response.setHeader('Cache-Control', 'no-store');
    response.json(session
      ? {
        authenticated: true,
        username: session.username,
        role: session.role,
        csrfToken: session.csrfToken
      }
      : { authenticated: false });
    return;
  }
  if (request.path === '/auth/login' && request.method === 'POST') {
    if (!isAdminOrigin(request)) {
      response.status(403).json({ message: 'Origem não autorizada.' });
      return;
    }
    const throttle = getLoginThrottle(request);
    if (throttle.count >= maximumLoginAttempts) {
      response.setHeader('Retry-After', String(Math.ceil((throttle.resetAt - Date.now()) / 1000)));
      response.status(429).json({ message: 'Muitas tentativas de acesso. Aguarde antes de tentar novamente.' });
      return;
    }
    const username = typeof request.body?.username === 'string' ? request.body.username : '';
    const password = typeof request.body?.password === 'string' ? request.body.password : '';
    if (username.length > 100 || password.length > 1024) {
      throttle.count += 1;
      response.status(401).json({ message: 'Usuário ou senha incorretos.' });
      return;
    }

    const initialSession = getSession(request);
    if (!initialSession && getSessionToken(request)) {
      response.status(401).json({ message: 'A sessão foi encerrada ou expirou. Atualize a página e entre novamente.' });
      return;
    }
    let user;
    try {
      user = await authenticateAssociado(dataStore.pool, username, password, adminConfig);
      if (!user) {
        throttle.count += 1;
        response.status(401).json({ message: 'Usuário ou senha incorretos.' });
        return;
      }
    } catch (error) {
      if (error.code === 'MEMBER_AUTH_UNAVAILABLE') {
        response.status(503).json({ message: 'Acesso de membros indisponível. Procure a administração da UCA para concluir a ativação da carteira.' });
        return;
      }
      next(error);
      return;
    }

    loginAttempts.delete(request.socket.remoteAddress || 'unknown');
    const currentSession = getSession(request);
    if (initialSession && !currentSession) {
      response.status(401).json({ message: 'A sessão foi encerrada ou expirou. Entre novamente.' });
      return;
    }
    if (currentSession?.validatedMemberIds.has(user.memberId)) {
      response.setHeader('Cache-Control', 'no-store');
      response.status(409).json({ message: 'Membro já registrado! Acesse Cadastro para inserir ou noticia ou depoimento ou video.' });
      return;
    }
    for (const [tokenHash, activeSession] of sessions) {
      if (activeSession.expiresAt <= Date.now()) sessions.delete(tokenHash);
    }
    if (!currentSession && sessions.size >= 10000) {
      response.status(503).json({ message: 'O serviço administrativo atingiu o limite de sessões. Tente novamente mais tarde.' });
      return;
    }
    const token = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = currentSession ? currentSession.expiresAt : Date.now() + sessionDurationMs;
    const validatedMemberIds = new Set(currentSession ? currentSession.validatedMemberIds : []);
    validatedMemberIds.add(user.memberId);
    sessions.set(crypto.createHash('sha256').update(token).digest('hex'), {
      username: user.username,
      role: user.role,
      csrfToken,
      expiresAt,
      validatedMemberIds
    });
    if (currentSession) sessions.delete(currentSession.tokenHash);
    setSessionCookie(response, token, Math.ceil((expiresAt - Date.now()) / 1000));
    response.setHeader('Cache-Control', 'no-store');
    response.json({ authenticated: true, username: user.username, role: user.role, csrfToken });
    return;
  }
  if (request.path === '/auth/logout' && request.method === 'POST') {
    const session = getSession(request);
    if (!session || !isValidCsrfRequest(request, session)) {
      response.status(403).json({ message: 'Sessão inválida ou solicitação não autorizada.' });
      return;
    }
    sessions.delete(session.tokenHash);
    clearSessionCookie(response);
    response.setHeader('Cache-Control', 'no-store');
    response.status(204).end();
    return;
  }
  if (request.path === '/auth/password' || request.path === '/auth/users'
    || /^\/auth\/users\/[^/]+$/.test(request.path)) {
    response.status(410).json({ message: 'As contas são administradas pela planilha de associados.' });
    return;
  }
  next();
});

server.use((request, response, next) => {
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method);
  if (!isMutation || ['/auth/login', '/auth/logout'].includes(request.path)) {
    next();
    return;
  }
  const session = getSession(request);
  if (!session || !['admin', 'member'].includes(session.role)) {
    response.status(401).json({ message: 'Autenticação necessária.' });
    return;
  }
  if (!isValidCsrfRequest(request, session)) {
    response.status(403).json({ message: 'Solicitação não autorizada.' });
    return;
  }
  next();
});

server.use(async (request, response, next) => {
  if (request.path !== '/associados' || request.method !== 'POST') {
    next();
    return;
  }
  const session = getSession(request);
  if (!session || session.role !== 'admin') {
    response.status(403).json({ message: 'Somente administradores podem cadastrar membros.' });
    return;
  }
  let associado;
  try {
    associado = validateAssociado(request.body);
  } catch (error) {
    response.status(400).json({ message: error.message });
    return;
  }
  try {
    await createAssociado(dataStore.pool, associado);
    response.status(201).json({ message: 'Membro cadastrado com sucesso.' });
  } catch (error) {
    if (error.code === 'ASSOCIADO_DUPLICATE') {
      response.status(409).json({ message: error.message });
      return;
    }
    next(error);
  }
});

server.use(async (request, response, next) => {
  const uploadName = getUploadedVideoName(request.path);
  if (request.method !== 'GET' && request.method !== 'HEAD' || !uploadName) {
    next();
    return;
  }
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  response.type(videoTypes[path.extname(uploadName)]);
  response.sendFile(path.join(videoStorageDirectory, uploadName), (error) => {
    if (error?.status === 404 && !response.headersSent) {
      response.status(404).json({ message: 'Vídeo não encontrado.' });
    } else if (error) next(error);
  });
});

async function processVideoUpload(request) {
  let filePath = request.file?.path;
  let failure;
  try {
    if (!request.file || Object.keys(request.body).some((key) => !['title', 'description'].includes(key))) {
      return { status: 400, body: { message: 'Selecione um arquivo e informe apenas título e descrição.' } };
    }
    if (request.file.size > maximumVideoSize) {
      return { status: 413, body: { message: 'O vídeo deve ter no máximo 50 MB.' } };
    }
    let details;
    let type;
    try {
      details = validateVideoDetails(request.body);
      type = await validateVideoFile(request.file);
    } catch (validationError) {
      if (validationError.code) throw validationError;
      return { status: 400, body: { message: validationError.message } };
    }
    const filename = `${crypto.randomUUID()}${type.extension}`;
    const finalPath = path.join(videoStorageDirectory, filename);
    await fs.rename(filePath, finalPath);
    filePath = finalPath;
    const created = await dataStore.createVideoUpload({
      ...details, id: crypto.randomUUID(), url: `/video-files/${filename}`, createdAt: new Date().toISOString()
    });
    filePath = null;
    return { status: 201, body: created };
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    if (filePath) {
      try {
        await removeVideoUploadFile(filePath);
      } catch (cleanupError) {
        if (failure) throw new AggregateError([failure, cleanupError], 'Falha no upload e na limpeza do arquivo temporário.');
        throw cleanupError;
      }
    }
  }
}

server.post('/videos/upload', (request, response, next) => {
  videoUpload(request, response, async (error) => {
    if (error) {
      try {
        await removeVideoUploadFile(request.file?.path);
      } catch (cleanupError) {
        next(cleanupError);
        return;
      }
      if (error instanceof multer.MulterError) {
        response.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({
          message: error.code === 'LIMIT_FILE_SIZE' ? 'O vídeo deve ter no máximo 50 MB.' : 'Os dados do upload são inválidos.'
        });
      } else next(error);
      return;
    }
    try {
      const result = await processVideoUpload(request);
      response.status(result.status).json(result.body);
    } catch (uploadError) {
      next(uploadError);
    }
  });
});

server.use(async (request, response, next) => {
  const match = request.path.match(/^\/fotos(?:\/([^/]+))?\/?$/);
  if (!match) {
    next();
    return;
  }
  let id;
  if (match[1] !== undefined) {
    try {
      id = decodeURIComponent(match[1]);
    } catch {
      response.status(400).json({ message: 'O identificador informado não é válido.' });
      return;
    }
    if (!id || id.length > 191) {
      response.status(400).json({ message: 'O identificador informado não é válido.' });
      return;
    }
  }
  response.setHeader('Cache-Control', 'no-store');
  try {
    if (request.method === 'GET' && id === undefined) {
      const photos = await dataStore.list('fotos');
      photos.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      response.json(photos.map(({ id, entity, event, distance, competition, date, image, createdAt }) => ({
        id, entity, event, distance, competition, date, image, createdAt
      })));
      return;
    }
    if ((request.method === 'POST' && id === undefined) || (request.method === 'PUT' && id !== undefined)) {
      const body = request.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)
        || Object.keys(body).some((field) => !['entity', 'event', 'distance', 'competition', 'date', 'image'].includes(field))
        || typeof body.entity !== 'string' || !body.entity.trim() || body.entity.length > 200
        || typeof body.event !== 'string' || !body.event.trim() || body.event.length > 200
        || ['distance', 'competition'].some((field) => Object.hasOwn(body, field)
          && (typeof body[field] !== 'string' || !body[field].trim() || body[field].length > 200))
        || Object.hasOwn(body, 'distance') !== Object.hasOwn(body, 'competition')
        || typeof body.date !== 'string' || !/^(?!0000)\d{4}$/.test(body.date)) {
        response.status(400).json({ message: 'Informe a entidade, o título, a prova e a competição válidos e um ano de quatro dígitos.' });
        return;
      }
      if (request.method === 'POST' || Object.hasOwn(body, 'image')) {
        const parsed = parseImageDataUrl(body.image, ['image/jpeg', 'image/png', 'image/webp'], maximumImageSize);
        if (parsed.error) {
          response.status(parsed.error.includes('2 MB') ? 413 : 400).json({ message: parsed.error });
          return;
        }
      }
      if (request.method === 'POST') {
        const photo = await dataStore.create('fotos', {
          entity: body.entity.trim(), event: body.event.trim(), date: body.date,
          ...(Object.hasOwn(body, 'distance') ? { distance: body.distance.trim(), competition: body.competition.trim() } : {}),
          image: body.image, createdAt: new Date().toISOString()
        });
        response.status(201).json(photo);
        return;
      }
      const existing = await dataStore.get('fotos', id);
      if (!existing) {
        response.status(404).json({ message: 'Fotografia não encontrada.' });
        return;
      }
      const updated = await dataStore.update('fotos', id, {
        ...existing, entity: body.entity.trim(), event: body.event.trim(), date: body.date,
        ...(Object.hasOwn(body, 'distance') ? { distance: body.distance.trim(), competition: body.competition.trim() } : {}),
        image: Object.hasOwn(body, 'image') ? body.image : existing.image
      });
      if (!updated) {
        response.status(404).json({ message: 'Fotografia não encontrada.' });
        return;
      }
      response.json(updated);
      return;
    }
    if (request.method === 'DELETE' && id !== undefined) {
      if (!await dataStore.delete('fotos', id)) {
        response.status(404).json({ message: 'Fotografia não encontrada.' });
        return;
      }
      response.json({});
      return;
    }
    response.status(405).json({ message: 'Método não permitido.' });
  } catch (error) {
    next(error);
  }
});

server.use(async (request, response, next) => {
  if (!/^\/videos\/?$/.test(request.path)) {
    next();
    return;
  }
  response.setHeader('Cache-Control', 'no-store');
  try {
    if (request.method === 'GET') {
      const videos = await dataStore.list('videos');
      videos.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      response.json(videos.map(({ id, title, url, description, createdAt }) => ({
        id, title, url, description, createdAt
      })));
      return;
    }
    if (request.method === 'POST') {
      let video;
      try {
        video = validateVideo(request.body);
      } catch (error) {
        response.status(400).json({ message: error.message });
        return;
      }
      const created = await dataStore.create('videos', { ...video, createdAt: new Date().toISOString() });
      response.status(201).json(created);
      return;
    }
    response.status(405).json({ message: 'Método não permitido.' });
  } catch (error) {
    next(error);
  }
});

server.use(async (request, response, next) => {
  if (request.method === 'GET' && request.path === '/admin/noticias') {
    const session = getSession(request);
    if (!session || !['admin', 'member'].includes(session.role)) {
      response.status(401).json({ message: 'Autenticação necessária.' });
      return;
    }
    try {
      const items = await dataStore.list('noticias');
      response.setHeader('Cache-Control', 'no-store');
      response.json(items.filter((item) => ['published', 'scheduled'].includes(item.status)).map(publicNews));
    } catch (error) {
      next(error);
    }
    return;
  }
  if (request.method === 'GET' && /^\/noticias\/?$/.test(request.path)) {
    try {
      const items = await dataStore.list('noticias');
      response.setHeader('Cache-Control', 'no-store');
      response.json(items.filter((item) => isVisibleNews(item)).map(publicNews));
    } catch (error) {
      next(error);
    }
    return;
  }
  const newsId = request.method === 'GET' ? request.path.match(/^\/noticias\/([^/]+)\/?$/) : null;
  if (newsId) {
    try {
      const item = (await dataStore.list('noticias'))
        .find((article) => String(article.id) === decodeURIComponent(newsId[1]));
      if (!item || !isVisibleNews(item)) {
        response.status(404).json({ message: 'Notícia não encontrada.' });
        return;
      }
      response.setHeader('Cache-Control', 'no-store');
      response.json(publicNews(item));
    } catch (error) {
      next(error);
    }
    return;
  }
  next();
});

server.use(async (request, response, next) => {
  const match = request.method === 'PATCH' && request.path.match(/^\/noticias\/([^/]+)\/?$/);
  if (!match) {
    next();
    return;
  }
  let id;
  try {
    id = decodeURIComponent(match[1]);
  } catch {
    response.status(400).json({ message: 'O identificador informado não é válido.' });
    return;
  }
  const allowedFields = new Set([
    'title', 'content', 'category', 'publishedAt', 'status', 'excerpt',
    'coverImage', 'imageAlt', 'imageCaption'
  ]);
  if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)
    || Object.keys(request.body).some((field) => !allowedFields.has(field))) {
    response.status(400).json({ message: 'Os dados da notícia contêm campos não permitidos.' });
    return;
  }
  try {
    const articles = await dataStore.list('noticias');
    const existing = articles.find((item) => String(item.id) === id);
    if (!existing) {
      response.status(404).json({ message: 'Notícia não encontrada.' });
      return;
    }
    const article = { ...existing, ...request.body };
    if (typeof article.title !== 'string' || !article.title.trim() || article.title.length > 180
      || typeof article.content !== 'string' || !article.content.trim() || article.content.length > 20000
      || !validCategories.has(article.category) || !article.publishedAt || !isValidIsoDate(article.publishedAt)
      || !['published', 'scheduled'].includes(article.status)
      || ['excerpt', 'imageAlt', 'imageCaption'].some((field) => (
        article[field] !== undefined && typeof article[field] !== 'string'
      )) || (article.imageCaption || '').length > 240) {
      response.status(400).json({ message: 'Confira o título, conteúdo, categoria, data e demais dados da notícia.' });
      return;
    }
    if (articles.some((item) => String(item.id) !== id && typeof item.title === 'string'
      && normalizeTitle(item.title) === normalizeTitle(article.title)
      && item.publishedAt === article.publishedAt)) {
      response.status(409).json({ message: 'Já existe uma notícia com este título e data de publicação.' });
      return;
    }
    if (Object.hasOwn(request.body, 'coverImage') && article.coverImage !== existing.coverImage && article.coverImage !== '') {
      const imageMatch = typeof article.coverImage === 'string'
        ? article.coverImage.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]*={0,2})$/)
        : null;
      if (!imageMatch) {
        response.status(400).json({ message: 'A imagem deve ser JPG, PNG ou WEBP válida.' });
        return;
      }
      if (Buffer.from(imageMatch[2], 'base64').length > maximumImageSize) {
        response.status(413).json({ message: 'A imagem deve ter no máximo 2 MB.' });
        return;
      }
    }
    next();
  } catch (error) {
    next(error);
  }
});

server.use(async (request, response, next) => {
  if (request.method !== 'POST' || request.path !== '/noticias') {
    next();
    return;
  }

  const article = request.body;
  const requiredFields = ['id', 'slug', 'title', 'content', 'category', 'publishedAt', 'status'];
  if (!article || requiredFields.some((field) => typeof article[field] !== 'string' || !article[field].trim())) {
    response.status(400).json({ message: 'Preencha o título, o conteúdo, a categoria e a data da notícia.' });
    return;
  }
  if (!validCategories.has(article.category)) {
    response.status(400).json({ message: 'A categoria informada não é válida.' });
    return;
  }
  if (!['published', 'scheduled'].includes(article.status)) {
    response.status(400).json({ message: 'O status da notícia não é válido.' });
    return;
  }

  const parsedDate = new Date(`${article.publishedAt}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(article.publishedAt) || Number.isNaN(parsedDate.getTime())
    || parsedDate.toISOString().slice(0, 10) !== article.publishedAt) {
    response.status(400).json({ message: 'Informe uma data de publicação válida.' });
    return;
  }

  let existingArticles;
  try {
    existingArticles = await dataStore.list('noticias');
  } catch (error) {
    next(error);
    return;
  }
  if (existingArticles.some((existing) => existing.id === article.id)) {
    response.status(409).json({ message: 'Esta notícia já foi cadastrada.' });
    return;
  }
  if (existingArticles.some((existing) => (
    normalizeTitle(existing.title) === normalizeTitle(article.title)
    && existing.publishedAt === article.publishedAt
  ))) {
    response.status(409).json({ message: 'Já existe uma notícia com este título e data de publicação.' });
    return;
  }

  if (article.coverImage) {
    const imageMatch = typeof article.coverImage === 'string'
      ? article.coverImage.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]*={0,2})$/)
      : null;
    if (!imageMatch) {
      response.status(400).json({ message: 'A imagem deve ser JPG, PNG ou WEBP válida.' });
      return;
    }
    if (Buffer.from(imageMatch[2], 'base64').length > maximumImageSize) {
      response.status(413).json({ message: 'A imagem deve ter no máximo 2 MB.' });
      return;
    }
  }

  next();
});
server.use(async (request, response, next) => {
  const competitionRequest = request.method === 'POST' && request.path === '/competicoes'
    || ['PUT', 'PATCH'].includes(request.method) && /^\/competicoes\/[^/]+$/.test(request.path);
  if (!competitionRequest) {
    next();
    return;
  }

  let competitions;
  try {
    competitions = await dataStore.list('competicoes');
  } catch (error) {
    next(error);
    return;
  }
  const isCreate = request.method === 'POST';
  const existingId = isCreate ? null : decodeURIComponent(request.path.split('/').pop());
  let competition = request.body;
  if (isCreate && competitions.some((item) => item.id === request.body?.id)) {
    response.status(409).json({ message: 'Esta competição já foi cadastrada.' });
    return;
  }
  if (!isCreate) {
    const existing = competitions.find((item) => String(item.id) === existingId);
    if (!existing) {
      response.status(404).json({ message: 'A competição não foi encontrada.' });
      return;
    }
    if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) {
      response.status(400).json({ message: 'Os dados da competição são inválidos.' });
      return;
    }
    if (Object.hasOwn(request.body, 'id') && String(request.body.id) !== String(existing.id)) {
      response.status(400).json({ message: 'O identificador da competição não pode ser alterado.' });
      return;
    }
    competition = request.method === 'PATCH'
      ? { ...existing, ...request.body, id: existing.id }
      : request.body;
  }
  const error = getCompetitionValidationError(competition);
  if (error) {
    response.status(error === 'A imagem deve ter no máximo 2 MB.' ? 413 : 400).json({ message: error });
    return;
  }
  const duplicate = competitions.some((item) => (
    String(item.id) !== String(existingId || '')
    && normalizeTitle(item.name) === normalizeTitle(competition.name)
    && item.category === competition.category
  ));
  if (duplicate) {
    response.status(409).json({ message: 'Já existe uma competição com esse nome nesta categoria.' });
    return;
  }

  next();
});

const collectionRoute = /^\/(noticias|competicoes|depoimentos)(?:\/([^/]+))?\/?$/;
server.use(async (request, response, next) => {
  const match = request.path.match(collectionRoute);
  if (!match) {
    next();
    return;
  }
  const collection = match[1];
  let id;
  if (match[2] !== undefined) {
    try {
      id = decodeURIComponent(match[2]);
    } catch {
      response.status(400).json({ message: 'O identificador informado não é válido.' });
      return;
    }
  }
  response.setHeader('Cache-Control', 'no-store');
  try {
    if (request.method === 'GET' && id === undefined) {
      response.json(await dataStore.list(collection));
      return;
    }
    if (request.method === 'GET') {
      const item = await dataStore.get(collection, id);
      if (!item) {
        response.status(404).json({ message: 'Recurso não encontrado.' });
        return;
      }
      response.json(item);
      return;
    }
    if (request.method === 'POST' && id === undefined) {
      if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) {
        response.status(400).json({ message: 'Os dados enviados são inválidos.' });
        return;
      }
      const created = await dataStore.create(collection, request.body);
      response.status(201).json(created);
      return;
    }
    if (['PUT', 'PATCH'].includes(request.method) && id !== undefined) {
      if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) {
        response.status(400).json({ message: 'Os dados enviados são inválidos.' });
        return;
      }
      const existing = await dataStore.get(collection, id);
      if (!existing) {
        response.status(404).json({ message: 'Recurso não encontrado.' });
        return;
      }
      const record = request.method === 'PATCH'
        ? { ...existing, ...request.body, id: existing.id }
        : { ...request.body, id: existing.id };
      response.json(await dataStore.update(collection, id, record));
      return;
    }
    if (request.method === 'DELETE' && id !== undefined) {
      const deleted = await dataStore.delete(collection, id);
      if (!deleted) {
        response.status(404).json({ message: 'Recurso não encontrado.' });
        return;
      }
      response.json({});
      return;
    }
    response.status(405).json({ message: 'Método não permitido.' });
  } catch (error) {
    if (error && error.code === 'ER_DUP_ENTRY') {
      response.status(409).json({ message: 'Já existe um registro com esse identificador.' });
      return;
    }
    next(error);
  }
});
server.use((error, request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  const status = error.status === 413 ? 413 : error.status === 400 ? 400 : 500;
  if (status === 500) console.error('Falha ao processar uma solicitação da API.', error);
  response.status(status).json({
    message: status === 413
      ? 'O corpo da solicitação excede o limite permitido.'
      : status === 400
        ? 'O corpo JSON da solicitação é inválido.'
        : 'Não foi possível processar a solicitação.'
  });
});

const port = Number(process.env.PORT || 3000);
dataStore.initialize(databasePath).then(() => {
  server.listen(port, '127.0.0.1', () => {
    console.log(`API de cadastro UCA disponível em http://127.0.0.1:${port}`);
    if (process.send) process.send('ready');
  });
}).catch((error) => {
  console.error('Não foi possível inicializar o banco de dados MySQL.', error);
  process.exit(1);
});
