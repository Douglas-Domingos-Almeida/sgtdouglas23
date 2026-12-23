const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createEmbedding, terms } = require('./assistente-embeddings');

const categories = ['institutional', 'technical'];
const docsDirectory = path.join(__dirname, '..', 'docs', 'assistente');
const defaultManifest = path.join(docsDirectory, 'sources.json');
const defaultIndex = path.join(docsDirectory, 'index.json');
const stop = new Set(['a','as','ao','aos','com','da','das','de','do','dos','e','em','na','nas','no','nos','o','os','ou','para','por','qual','quais','que','se','um','uma','como','sobre','sao','ser','pode','posso','onde','quando','existe','informacoes','informacao','uca','atletismo','master','quero','saber','me','tenho','tem']);
const aliases = { regra: 'regulamento', regras: 'regulamento', regulamentos: 'regulamento', normativa: 'regulamento', normas: 'regulamento', norma: 'regulamento',
  categoria: 'categoria', categorias: 'categoria', modalidade: 'modalidade', modalidades: 'modalidade', prova: 'prova', provas: 'prova',
  idade: 'idade', idades: 'idade', historia: 'historia', historico: 'historia', objetivos: 'objetivo', atividades: 'atividade',
  lancamento: 'lancamento', lancamentos: 'lancamento', saltos: 'salto', corridas: 'corrida', barreiras: 'barreira' };
const maxFileBytes = 10 * 1024 * 1024;
const maxPages = 500;

function digest(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function safeText(value, limit = 400) { return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]/g, ' ').trim().slice(0, limit) : ''; }
function sourceUrl(value) {
  if (!value) return '';
  if (typeof value !== 'string' || value.length > 500) return '';
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; }
  catch { return ''; }
}

function validRelativeFile(file) {
  return typeof file === 'string' && file.length > 0 && !/[\u0000-\u001f\u007f\\]/.test(file) && !path.posix.isAbsolute(file)
    && file.split('/').every((part) => part && part !== '.' && part !== '..') && /\.(txt|pdf)$/i.test(file);
}

function documentPath(file, root = docsDirectory) {
  if (!validRelativeFile(file)) throw new Error('Caminho documental inválido.');
  const base = fs.realpathSync(root);
  const target = path.resolve(base, ...file.split('/'));
  if (path.relative(base, target).startsWith(`..${path.sep}`) || path.isAbsolute(path.relative(base, target))) throw new Error('Documento fora da pasta permitida.');
  const real = fs.realpathSync(target);
  if (path.relative(base, real).startsWith(`..${path.sep}`) || path.isAbsolute(path.relative(base, real))) throw new Error('Documento fora da pasta permitida.');
  if (!fs.statSync(real).isFile()) throw new Error('Documento não é um arquivo.');
  return real;
}

function readManifest(file = defaultManifest) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) {
    if (error.code === 'ENOENT') return { version: 1, sources: [] };
    throw error;
  }
  if (!data || data.version !== 1 || !Array.isArray(data.sources)) throw new Error('Manifesto documental inválido.');
  const ids = new Set(); const files = new Set();
  for (const source of data.sources) {
    if (!source || typeof source.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(source.id) || ids.has(source.id)
      || !safeText(source.title, 180) || !categories.includes(source.category)
      || !['official', 'pending'].includes(source.status) || !safeText(source.origin, 300)
      || !validRelativeFile(source.file) || files.has(source.file) || source.url && !sourceUrl(source.url)) throw new Error('Fonte documental inválida.');
    if (source.version !== undefined && !safeText(source.version, 80)) throw new Error('Versão documental inválida.');
    if (source.date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(source.date)) throw new Error('Data documental inválida.');
    ids.add(source.id); files.add(source.file);
  }
  return data;
}

function validateIndex(index) {
  if (!index || index.version !== 1 || !Array.isArray(index.documents) || !Array.isArray(index.chunks)
    || !index.embedding || !['local', 'gemini'].includes(index.embedding.provider) || !safeText(index.embedding.model)
    || !Number.isInteger(index.embedding.dimensions) || index.embedding.dimensions < 1 || index.embedding.dimensions > 4096
    || index.embedding.provider === 'local' && (index.embedding.model !== 'local-hash-v1' || index.embedding.dimensions !== 256)
    || typeof index.indexVersion !== 'string') throw new Error('Índice documental inválido.');
  const documents = new Map(); const ids = new Set();
  for (const document of index.documents) {
    if (!document || typeof document.id !== 'string' || documents.has(document.id) || document.status !== 'official'
      || !categories.includes(document.category) || !safeText(document.title) || !safeText(document.origin)
      || typeof document.file !== 'string' || !/^[a-f0-9]{64}$/.test(document.hash || '') || document.url && !sourceUrl(document.url)) throw new Error('Documento indexado inválido.');
    documents.set(document.id, document);
  }
  for (const chunk of index.chunks) {
    if (!chunk || typeof chunk.id !== 'string' || ids.has(chunk.id) || typeof chunk.text !== 'string' || !chunk.text.trim()
      || chunk.text.length > 1600 || !categories.includes(chunk.category) || !Array.isArray(chunk.vector) || chunk.vector.length !== index.embedding.dimensions
      || chunk.vector.some((value) => typeof value !== 'number' || !Number.isFinite(value)) || !documents.has(chunk.documentId)
      || chunk.page !== undefined && (!Number.isInteger(chunk.page) || chunk.page < 1)
      || chunk.section !== undefined && typeof chunk.section !== 'string') throw new Error('Fragmento documental inválido.');
    const document = documents.get(chunk.documentId);
    if (chunk.category !== document.category || chunk.title !== document.title || chunk.file !== document.file || chunk.hash !== document.hash
      || chunk.origin !== document.origin || chunk.url !== document.url || chunk.version !== document.version || chunk.date !== document.date) throw new Error('Fragmento sem documento correspondente.');
    ids.add(chunk.id);
  }
  for (const document of documents.values()) if (!index.chunks.some((chunk) => chunk.documentId === document.id)) throw new Error('Documento sem fragmentos.');
  return index;
}

function emptyIndex() {
  return { version: 1, documents: [], chunks: [], embedding: { provider: 'local', model: 'local-hash-v1', dimensions: 256 }, indexVersion: 'empty' };
}

function loadIndex(file = defaultIndex) {
  try { return validateIndex(JSON.parse(fs.readFileSync(file, 'utf8'))); }
  catch (error) { if (error.code === 'ENOENT') return emptyIndex(); throw error; }
}

function searchTerms(value) { return terms(value).map((term) => aliases[term] || term); }
function lexicalScore(query, chunk) {
  const queryTerms = [...new Set(searchTerms(query).filter((term) => !stop.has(term)))];
  if (!queryTerms.length) return 0;
  const text = new Set(searchTerms(`${chunk.title} ${chunk.section || ''} ${chunk.text}`).filter((term) => !stop.has(term)));
  return queryTerms.filter((term) => text.has(term)).length / queryTerms.length;
}

function cosine(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return 0;
  let dot = 0; let a = 0; let b = 0;
  for (let index = 0; index < left.length; index++) { dot += left[index] * right[index]; a += left[index] ** 2; b += right[index] ** 2; }
  return a && b ? dot / Math.sqrt(a * b) : 0;
}

function citation(chunk) {
  const details = [safeText(chunk.title, 180), safeText(chunk.file, 200), chunk.page ? `p. ${chunk.page}` : '',
    chunk.section ? `seção: ${safeText(chunk.section, 120)}` : '', safeText(chunk.version, 80), safeText(chunk.date, 10),
    sourceUrl(chunk.url)].filter(Boolean);
  return details.join(' — ').slice(0, 800);
}

function createDocumentService({ indexPath = defaultIndex, index, embed, apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY, logger = console } = {}) {
  let loaded;
  const getIndex = () => loaded || (loaded = index ? validateIndex(index) : loadIndex(indexPath));
  return {
    hasDocuments(category) { return getIndex().chunks.some((chunk) => chunk.category === category); },
    async retrieve({ category, message }) {
      const current = getIndex();
      if (!categories.includes(category) || !current.chunks.length) return { status: 'empty', chunks: [], indexVersion: current.indexVersion };
      let vector;
      try {
        if (embed) vector = await embed(message);
        else if (current.embedding.provider === 'local') vector = await createEmbedding({ provider: 'local' }).embed(message);
        else if (apiKey) vector = await createEmbedding({ provider: 'gemini', model: current.embedding.model, apiKey }).embed(message);
      } catch { logger?.warn?.('Assistente UCA: embeddings documentais indisponíveis; usando recuperação lexical.'); }
      const chunks = current.chunks.filter((chunk) => chunk.category === category).map((chunk) => {
        const lexical = lexicalScore(message, chunk);
        const semantic = vector ? cosine(vector, chunk.vector) : 0;
        return { chunk, score: lexical * 0.75 + Math.max(0, semantic) * 0.25, lexical, semantic };
      }).filter((item) => item.lexical >= 0.3 || item.semantic >= 0.65 && item.lexical >= 0.15)
        .sort((left, right) => right.score - left.score).slice(0, 4).map((item) => item.chunk);
      return { status: chunks.length ? 'found' : 'empty', chunks, indexVersion: current.indexVersion };
    },
    citation
  };
}

function cleanText(text) {
  return String(text || '').replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function splitText(text, maximum = 1100) {
  const parts = [];
  for (const paragraph of cleanText(text).split(/\n\s*\n/)) {
    let remaining = paragraph.trim();
    while (remaining.length > maximum) {
      let end = remaining.lastIndexOf(' ', maximum);
      if (end < maximum * 0.6) end = maximum;
      parts.push(remaining.slice(0, end).trim());
      remaining = remaining.slice(end).trim();
    }
    if (remaining) parts.push(remaining);
  }
  return parts;
}

function chunksFor(text, page) {
  let section = ''; let buffer = '';
  const chunks = [];
  const flush = () => { if (buffer.trim()) chunks.push({ text: buffer.trim(), ...(section ? { section } : {}), ...(page ? { page } : {}) }); buffer = ''; };
  for (const part of splitText(text)) {
    const lines = part.split('\n');
    for (const line of lines) {
      const heading = line.trim();
      if (heading.length >= 4 && heading.length <= 120 && (/^(?:#{1,6}\s+|(?:art(?:igo)?\.?\s+)?\d+(?:\.\d+)*[.)]?\s+[-–:]?\s+[A-ZÁÉÍÓÚÃÕÂÊÔÇ])/.test(heading)
        || /^[A-ZÁÉÍÓÚÃÕÂÊÔÇ][A-ZÁÉÍÓÚÃÕÂÊÔÇ0-9\s:–-]{3,}$/.test(heading))) {
        flush();
        section = heading.replace(/^#{1,6}\s+/, '');
        continue;
      }
      if (buffer && buffer.length + heading.length + 1 > 1100) flush();
      if (heading) buffer += `${buffer ? '\n' : ''}${heading}`;
    }
    if (buffer.length >= 850) flush();
  }
  flush();
  return chunks;
}

async function readDocument(file, { root = docsDirectory, pdfParser } = {}) {
  const target = documentPath(file, root);
  if (fs.statSync(target).size > maxFileBytes) throw new Error('Tamanho documental inválido.');
  const buffer = fs.readFileSync(target);
  if (!buffer.length || buffer.length > maxFileBytes) throw new Error('Tamanho documental inválido.');
  const hash = digest(buffer);
  if (/\.txt$/i.test(file)) {
    const text = cleanText(new TextDecoder('utf-8', { fatal: true }).decode(buffer));
    if (!text || text.includes('\0')) throw new Error('TXT vazio ou inválido.');
    return { hash, chunks: chunksFor(text) };
  }
  if (!buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'))) throw new Error('PDF inválido.');
  const Parser = pdfParser || require('pdf-parse').PDFParse;
  const parser = new Parser({ data: new Uint8Array(buffer), verbosity: 0 });
  try {
    const info = await parser.getInfo();
    if (info?.total > maxPages) throw new Error('PDF excede o limite de páginas.');
    const result = await parser.getText({ pageJoiner: '', parseHyperlinks: false });
    if (!Array.isArray(result?.pages) || result.pages.length > maxPages) throw new Error('PDF sem páginas válidas.');
    const chunks = result.pages.flatMap((page) => Number.isInteger(page.num) && page.num > 0 ? chunksFor(page.text, page.num) : []);
    if (!chunks.length) throw new Error('PDF sem texto extraível (OCR não disponível).');
    return { hash, chunks, pages: result.pages.length };
  } finally { await parser.destroy(); }
}

async function buildIndex({ manifest = defaultManifest, root = docsDirectory, embedding = createEmbedding(), pdfParser } = {}) {
  const sources = readManifest(manifest);
  const documents = []; const chunks = []; const hashes = new Set();
  for (const source of sources.sources) {
    if (source.status !== 'official') continue;
    const read = await readDocument(source.file, { root, pdfParser });
    if (hashes.has(read.hash)) throw new Error('Documento oficial duplicado.');
    hashes.add(read.hash);
    const document = { id: source.id, title: safeText(source.title, 180), file: source.file, category: source.category,
      origin: safeText(source.origin, 300), status: source.status, hash: read.hash,
      ...(source.url ? { url: sourceUrl(source.url) } : {}), ...(source.version ? { version: safeText(source.version, 80) } : {}),
      ...(source.date ? { date: source.date } : {}), ...(read.pages ? { pages: read.pages } : {}) };
    for (const [position, chunk] of read.chunks.entries()) {
      const vector = await embedding.embed(chunk.text);
      if (!Array.isArray(vector) || !vector.length || vector.length > 4096 || vector.some((value) => !Number.isFinite(value))) throw new Error('Embedding inválido.');
      if (chunks.length && vector.length !== chunks[0].vector.length) throw new Error('Dimensão de embeddings inconsistente.');
      chunks.push({ id: `${source.id}:${position + 1}`, documentId: source.id, title: document.title, file: document.file,
        category: document.category, origin: document.origin, hash: document.hash, ...(document.url ? { url: document.url } : {}),
        ...(document.version ? { version: document.version } : {}), ...(document.date ? { date: document.date } : {}), ...chunk, vector });
    }
    documents.push(document);
  }
  const dimensions = chunks[0]?.vector.length || embedding.dimensions || (embedding.provider === 'gemini' ? 3072 : 256);
  const index = { version: 1, documents, chunks, embedding: { provider: embedding.provider, model: embedding.model, dimensions },
    indexVersion: documents.length ? digest(JSON.stringify({ documents, chunks: chunks.map(({ id, hash, text }) => ({ id, hash, text })) })) : 'empty' };
  return validateIndex(index);
}

function writeIndex(index, file = defaultIndex) {
  validateIndex(index);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
}

function checkIndex({ manifest = defaultManifest, root = docsDirectory, indexPath = defaultIndex } = {}) {
  const sources = readManifest(manifest);
  const index = loadIndex(indexPath);
  const official = sources.sources.filter((source) => source.status === 'official');
  const pending = sources.sources.filter((source) => source.status === 'pending');
  const indexed = new Map(index.documents.map((document) => [document.id, document]));
  if (official.length !== indexed.size) throw new Error('Índice desatualizado em relação às fontes oficiais.');
  for (const source of official) {
    const document = indexed.get(source.id);
    const target = documentPath(source.file, root);
    if (!document || document.file !== source.file || document.category !== source.category || document.title !== source.title
      || document.origin !== source.origin || document.url !== source.url || document.version !== source.version || document.date !== source.date
      || document.hash !== digest(fs.readFileSync(target))) throw new Error('Documento oficial alterado ou não indexado.');
  }
  return { official: official.length, pending: pending.length, indexed: index.documents.length, chunks: index.chunks.length, indexVersion: index.indexVersion };
}

module.exports = { createDocumentService, loadIndex, validateIndex, lexicalScore, citation, categories, defaultIndex, defaultManifest, docsDirectory,
  readManifest, documentPath, readDocument, buildIndex, writeIndex, checkIndex, emptyIndex, chunksFor, maxFileBytes, maxPages };
