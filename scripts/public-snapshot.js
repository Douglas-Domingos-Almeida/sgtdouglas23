import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { isVisibleNews, publicNews } from '../BackEnd/public-news.js';

const require = createRequire(import.meta.url);
const { getUploadedVideoName } = require('../BackEnd/video-uploads.js');
const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const collectionNames = ['depoimentos', 'competicoes', 'noticias', 'videos', 'fotos'];
const mediaFields = { noticias: ['coverImage'], competicoes: ['image'], videos: ['url'], fotos: ['image'] };
const staticRoots = ['imagens', 'Videos', 'examples/assets'];
const defaultMaxAgeHours = 24;
const fields = {
  depoimentos: ['id', 'source', 'subject', 'quote', 'publicationDate'],
  competicoes: [
    'id', 'name', 'category', 'enrollmentStatus', 'expectedDate',
    'expectedEndDate', 'description', 'image'
  ],
  videos: ['id', 'title', 'url', 'description', 'createdAt'],
  fotos: ['id', 'entity', 'event', 'distance', 'competition', 'date', 'image', 'createdAt']
};

export function getPublicSnapshotDirectory(environment = process.env) {
  return environment.UCA_PUBLIC_SNAPSHOT_DIR
    ? path.resolve(environment.UCA_PUBLIC_SNAPSHOT_DIR)
    : path.join(projectRoot, 'public-snapshot');
}

export function createPublicSnapshot(database, today = new Date().toISOString().slice(0, 10)) {
  const result = {};
  for (const collection of collectionNames) {
    if (!Array.isArray(database?.[collection])) {
      throw new Error(`A coleção ${collection} deve ser uma lista no banco de dados.`);
    }

    if (database[collection].some((item) => !item || typeof item !== 'object' || Array.isArray(item))) {
      throw new Error(`A coleção ${collection} contém um registro inválido.`);
    }
    result[collection] = collection === 'noticias'
      ? database[collection].filter((item) => isVisibleNews(item, today)).map(publicNews)
      : database[collection].map((item) => Object.fromEntries(
        fields[collection].filter((field) => Object.hasOwn(item, field))
          .map((field) => [field, item[field]])
      ));
  }
  return result;
}

export function collectUploadedVideos(videos, directory) {
  const assets = [];
  const seen = new Set();
  for (const video of videos) {
    if (typeof video.url !== 'string' || !video.url.startsWith('/video-files/')) continue;
    const name = getUploadedVideoName(video.url);
    if (!name) throw new Error('O caminho de um vídeo enviado é inválido.');
    if (seen.has(name)) continue;
    seen.add(name);
    try {
      assets.push({ fileName: `video-files/${name}`, source: fs.readFileSync(path.join(directory, name)) });
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error(`Vídeo enviado referenciado no snapshot não foi encontrado (ENOENT): ${name}`);
      throw error;
    }
  }
  return assets;
}

function digest(source) {
  return createHash('sha256').update(source).digest('hex');
}

function manifestDigest(manifest) {
  const canonical = (value) => Array.isArray(value) ? value.map(canonical)
    : isObject(value) ? Object.fromEntries(Object.keys(value).filter((key) => key !== 'manifestHash').sort().map((key) => [key, canonical(value[key])]))
      : value;
  return digest(JSON.stringify(canonical(manifest)));
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assertDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    || Number.isNaN(Date.parse(value)) || new Date(value).toISOString() !== value) {
    throw new Error('O snapshot deve informar generatedAt em formato ISO UTC válido.');
  }
}

function safeAssetPath(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.includes('\0')) {
    throw new Error(`Caminho de mídia inválido no snapshot: ${String(value)}`);
  }
  let decoded;
  try { decoded = decodeURIComponent(value.split(/[?#]/, 1)[0]); } catch { throw new Error(`Caminho de mídia inválido no snapshot: ${value}`); }
  const normalized = decoded.replace(/^\/+/, '');
  if (normalized.split('/').some((part) => !part || part === '.' || part === '..') || normalized.includes('\\') || normalized.includes(':')) {
    throw new Error(`Caminho de mídia inválido no snapshot: ${value}`);
  }
  return normalized;
}

function mediaPath(value) {
  if (value === null || value === undefined || value === '' || value === 'PENDENTE_CONFIRMAR') return null;
  if (typeof value !== 'string') throw new Error('Uma referência de mídia no snapshot não é texto.');
  if (/^(?:https?:|\/\/)/i.test(value)) return null;
  if (/^data:/i.test(value)) {
    if (!/^data:(?:image|video)\//i.test(value)) throw new Error('Tipo de mídia embutida inválido no snapshot.');
    return null;
  }
  const normalized = safeAssetPath(value);
  if (normalized.startsWith('video-files/')) {
    const name = getUploadedVideoName(`/${normalized}`);
    if (!name) throw new Error(`O caminho de vídeo enviado é inválido: ${value}`);
    return { path: `video-files/${name}`, kind: 'upload' };
  }
  if (staticRoots.some((root) => normalized.startsWith(`${root}/`))) return { path: normalized, kind: 'static' };
  throw new Error(`Mídia local fora dos diretórios públicos permitidos: ${value}`);
}

function referencedMedia(database) {
  const media = new Map();
  for (const [collection, names] of Object.entries(mediaFields)) {
    for (const record of database[collection]) {
      for (const field of names) {
        const reference = mediaPath(record[field]);
        if (reference) media.set(reference.path, reference);
      }
    }
  }
  return [...media.values()].sort((left, right) => left.path.localeCompare(right.path));
}

function regularFile(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`A mídia do snapshot deve ser um arquivo regular: ${file}`);
  return fs.readFileSync(file);
}

function pathInside(directory, relative) {
  const target = path.resolve(directory, ...relative.split('/'));
  if (!target.startsWith(`${path.resolve(directory)}${path.sep}`)) throw new Error(`Caminho fora do snapshot: ${relative}`);
  return target;
}

function collectionPath(collection) {
  return `dados/${collection}.json`;
}

function validateCollection(collection, records, today) {
  if (!Array.isArray(records)) throw new Error(`A coleção ${collection} do snapshot deve ser uma lista.`);
  const allowed = collection === 'noticias' ? ['id', 'slug', 'title', 'content', 'category', 'publishedAt', 'status', 'excerpt', 'author', 'coverImage', 'imageAlt', 'imageCaption', 'imageCredit'] : fields[collection];
  for (const [index, record] of records.entries()) {
    if (!isObject(record) || !Object.hasOwn(record, 'id') || !['string', 'number'].includes(typeof record.id) || record.id === '') {
      throw new Error(`Registro inválido na coleção ${collection}, índice ${index}: identificador ausente ou inválido.`);
    }
    const unexpected = Object.keys(record).filter((field) => !allowed.includes(field));
    if (unexpected.length) throw new Error(`Campos não públicos na coleção ${collection}, índice ${index}: ${unexpected.join(', ')}.`);
    if (collection === 'noticias' && !isVisibleNews(record, today)) {
      throw new Error(`Notícia não pública no snapshot: ${record.id}.`);
    }
  }
}

function validateManifest(manifest) {
  if (!isObject(manifest) || manifest.schemaVersion !== 1 || manifest.source !== 'mysql') {
    throw new Error('Manifesto de snapshot ausente, inválido ou de origem diferente de MySQL.');
  }
  assertDate(manifest.generatedAt);
  if (!isObject(manifest.collections) || Object.keys(manifest.collections).length !== collectionNames.length
    || collectionNames.some((name) => !Object.hasOwn(manifest.collections, name))) {
    throw new Error('O manifesto deve declarar exatamente as cinco coleções públicas.');
  }
  for (const name of collectionNames) {
    const entry = manifest.collections[name];
    if (!isObject(entry) || entry.path !== collectionPath(name) || !Number.isInteger(entry.count) || entry.count < 0
      || typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(entry.sha256)) {
      throw new Error(`Entrada inválida no manifesto para a coleção ${name}.`);
    }
  }
  if (!Array.isArray(manifest.media)) throw new Error('O manifesto deve declarar a lista de mídias.');
  const paths = new Set();
  for (const media of manifest.media) {
    if (!isObject(media) || !['upload', 'static'].includes(media.kind) || typeof media.sha256 !== 'string'
      || !/^[a-f0-9]{64}$/.test(media.sha256) || !Number.isInteger(media.bytes) || media.bytes < 1) {
      throw new Error('Entrada de mídia inválida no manifesto.');
    }
    const reference = mediaPath(media.path);
    if (!reference || reference.kind !== media.kind || reference.path !== media.path || paths.has(media.path)) {
      throw new Error(`Mídia inválida ou duplicada no manifesto: ${media.path}`);
    }
    paths.add(media.path);
  }
  if (typeof manifest.manifestHash !== 'string' || !/^[a-f0-9]{64}$/.test(manifest.manifestHash)
    || manifest.manifestHash !== manifestDigest(manifest)) {
    throw new Error('Integridade inválida no manifesto do snapshot público.');
  }
  return paths;
}

function readSnapshotFile(directory, relative) {
  try { return regularFile(pathInside(directory, relative)); } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`Arquivo ausente no snapshot público: ${relative}.`);
    throw error;
  }
}

function validateFile(source, expected, relative) {
  if (digest(source) !== expected.sha256 || (expected.bytes !== undefined && source.length !== expected.bytes)) {
    throw new Error(`Integridade inválida no snapshot público: ${relative}.`);
  }
}

function readSnapshotManifest(directory, maxAgeHours, now, checkAge = true) {
  let manifest;
  try {
    manifest = JSON.parse(readSnapshotFile(directory, 'manifest.json').toString('utf8'));
  } catch (error) {
    if (error.code === 'ENOENT' || error.message.includes('Arquivo ausente no snapshot público: manifest.json')) {
      throw new Error(`Snapshot público ausente em ${directory}. Execute npm run snapshot:export ou configure UCA_PUBLIC_SNAPSHOT_DIR.`);
    }
    if (error instanceof SyntaxError) throw new Error('O manifesto do snapshot público não é JSON válido.');
    throw error;
  }
  validateManifest(manifest);
  if (!checkAge) return manifest;
  if (!Number.isFinite(maxAgeHours) || maxAgeHours <= 0) throw new Error('A idade máxima do snapshot deve ser um número positivo de horas.');
  if (maxAgeHours > defaultMaxAgeHours) throw new Error('A validade máxima permitida é de 24 horas.');
  if (Date.parse(manifest.generatedAt) - now.getTime() > 5 * 60 * 1000) {
    throw new Error(`Data de exportação no futuro: ${manifest.generatedAt}.`);
  }
  if (now.getTime() - Date.parse(manifest.generatedAt) > maxAgeHours * 60 * 60 * 1000) {
    throw new Error(`Snapshot público expirado: gerado em ${manifest.generatedAt}; limite de ${maxAgeHours} horas.`);
  }
  return manifest;
}

function readCollection(directory, manifest, collection) {
  const entry = manifest.collections[collection];
  const source = readSnapshotFile(directory, entry.path);
  validateFile(source, entry, entry.path);
  let records;
  try { records = JSON.parse(source.toString('utf8')); } catch {
    throw new Error(`A coleção ${collection} do snapshot não é JSON válido.`);
  }
  validateCollection(collection, records, manifest.generatedAt.slice(0, 10));
  if (records.length !== entry.count) throw new Error(`Quantidade inválida na coleção ${collection} do snapshot.`);
  return records;
}

export function readPublicSnapshotCollections(directory = getPublicSnapshotDirectory(), collections, options = {}) {
  if (!Array.isArray(collections) || !collections.length || new Set(collections).size !== collections.length
    || collections.some((collection) => !collectionNames.includes(collection))) {
    throw new Error('As coleções solicitadas do snapshot são inválidas.');
  }
  const manifest = readSnapshotManifest(directory, options.maxAgeHours ?? defaultMaxAgeHours, options.now ?? new Date(), options.checkAge !== false);
  return Object.fromEntries(collections.map((collection) => [collection, readCollection(directory, manifest, collection)]));
}

export function readPublicSnapshot(directory = getPublicSnapshotDirectory(), { maxAgeHours = defaultMaxAgeHours, now = new Date() } = {}) {
  const manifest = readSnapshotManifest(directory, maxAgeHours, now);
  const mediaPaths = validateManifest(manifest);
  const database = {};
  const assets = [];
  for (const collection of collectionNames) {
    database[collection] = readCollection(directory, manifest, collection);
  }
  for (const reference of referencedMedia(database)) {
    if (!mediaPaths.has(reference.path)) throw new Error(`Mídia referenciada ausente no manifesto: ${reference.path}.`);
  }
  const referencedPaths = new Set(referencedMedia(database).map((reference) => reference.path));
  for (const media of manifest.media) {
    if (!referencedPaths.has(media.path)) throw new Error(`Mídia não referenciada no manifesto: ${media.path}.`);
  }
  for (const media of manifest.media) {
    const source = readSnapshotFile(directory, media.path);
    validateFile(source, media, media.path);
    assets.push({ fileName: media.path, source });
  }
  return { manifest, database, assets };
}

export function publicSnapshotFiles(manifest) {
  validateManifest(manifest);
  return ['manifest.json', ...collectionNames.map(collectionPath), ...manifest.media.map((media) => media.path)];
}

function writeFile(directory, relative, source) {
  const target = pathInside(directory, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, source);
}

function sourceMedia(reference, videoDirectory, staticDirectory) {
  const base = reference.kind === 'upload' ? videoDirectory : staticDirectory;
  const relative = reference.kind === 'upload' ? path.basename(reference.path) : reference.path;
  if (!base) throw new Error(`Diretório de origem não informado para a mídia ${reference.path}.`);
  try { return regularFile(pathInside(base, relative)); } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`Mídia referenciada não encontrada (${reference.path}).`);
    throw error;
  }
}

function validateTarget(directory) {
  if (!fs.existsSync(directory)) return;
  if (!fs.statSync(directory).isDirectory() || !fs.existsSync(path.join(directory, 'manifest.json'))) {
    throw new Error(`O destino do snapshot já existe e não contém um manifesto: ${directory}.`);
  }
  let media = [];
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8'));
    if (isObject(manifest) && Array.isArray(manifest.media)) {
      media = manifest.media.filter((entry) => isObject(entry) && typeof entry.path === 'string').map((entry) => entry.path);
    }
  } catch {
    // Arquivos gerenciados conhecidos ainda podem ser substituídos para recuperar um manifesto inválido.
  }
  const allowed = new Set(['manifest.json', '.gitignore', ...collectionNames.map(collectionPath), ...media]);
  const visit = (relative = '') => {
    for (const entry of fs.readdirSync(path.join(directory, relative), { withFileTypes: true })) {
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) visit(name);
      else if (!allowed.has(name)) throw new Error(`O destino contém arquivo fora do snapshot gerenciado: ${name}.`);
    }
  };
  visit();
}

function installSnapshot(temporary, target, backup) {
  const restore = () => {
    if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
    try { fs.renameSync(backup, target); } catch (error) {
      if (!['EPERM', 'EACCES', 'EXDEV'].includes(error.code)) throw error;
      fs.mkdirSync(target);
      fs.cpSync(backup, target, { recursive: true, force: true });
      fs.rmSync(backup, { recursive: true, force: true });
    }
  };
  if (!fs.existsSync(target)) {
    try { fs.renameSync(temporary, target); } catch (error) {
      if (!['EPERM', 'EACCES', 'EXDEV'].includes(error.code)) throw error;
      fs.mkdirSync(target);
      try { fs.cpSync(temporary, target, { recursive: true, force: true }); } catch (copyError) {
        fs.rmSync(target, { recursive: true, force: true });
        throw copyError;
      }
    }
    return;
  }
  try {
    fs.renameSync(target, backup);
  } catch (error) {
    if (!['EPERM', 'EACCES', 'EXDEV'].includes(error.code)) throw error;
    fs.cpSync(target, backup, { recursive: true, force: true });
    fs.rmSync(target, { recursive: true, force: true });
  }
  try {
    fs.renameSync(temporary, target);
  } catch (error) {
    if (!['EPERM', 'EACCES', 'EXDEV'].includes(error.code)) {
      restore();
      throw error;
    }
    fs.mkdirSync(target);
    try { fs.cpSync(temporary, target, { recursive: true, force: true }); } catch (copyError) {
      restore();
      throw copyError;
    }
  }
  fs.rmSync(backup, { recursive: true, force: true });
}

export function writePublicSnapshot(database, { directory = getPublicSnapshotDirectory(), videoDirectory, staticDirectory = projectRoot, generatedAt = new Date().toISOString() } = {}) {
  assertDate(generatedAt);
  const snapshot = createPublicSnapshot(database, generatedAt.slice(0, 10));
  for (const collection of collectionNames) validateCollection(collection, snapshot[collection], generatedAt.slice(0, 10));
  const target = path.resolve(directory);
  const parent = path.dirname(target);
  fs.mkdirSync(parent, { recursive: true });
  validateTarget(target);
  const temporary = fs.mkdtempSync(path.join(parent, '.uca-public-snapshot-'));
  const backup = path.join(parent, `.uca-public-snapshot-backup-${path.basename(temporary)}`);
  try {
    const ignore = path.join(target, '.gitignore');
    if (fs.existsSync(ignore)) writeFile(temporary, '.gitignore', fs.readFileSync(ignore));
    const manifest = { schemaVersion: 1, source: 'mysql', generatedAt, collections: {}, media: [] };
    for (const collection of collectionNames) {
      const relative = collectionPath(collection);
      const source = Buffer.from(`${JSON.stringify(snapshot[collection])}\n`);
      writeFile(temporary, relative, source);
      manifest.collections[collection] = { path: relative, sha256: digest(source), count: snapshot[collection].length };
    }
    for (const reference of referencedMedia(snapshot)) {
      const source = sourceMedia(reference, videoDirectory, staticDirectory);
      if (!source.length) throw new Error(`Mídia vazia no snapshot: ${reference.path}.`);
      writeFile(temporary, reference.path, source);
      manifest.media.push({ ...reference, sha256: digest(source), bytes: source.length });
    }
    manifest.manifestHash = manifestDigest(manifest);
    writeFile(temporary, 'manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);
    readPublicSnapshot(temporary, { now: new Date(generatedAt) });
    installSnapshot(temporary, target, backup);
    return manifest;
  } finally {
    if (fs.existsSync(temporary)) fs.rmSync(temporary, { recursive: true, force: true });
  }
}
