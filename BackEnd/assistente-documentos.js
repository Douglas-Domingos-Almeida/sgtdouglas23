const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createEmbedding, terms } = require('./assistente-embeddings');

const categories = ['institutional', 'technical'];
const publishers = ['WMA', 'World Athletics', 'CBAt', 'UCA'];
const validityStates = ['confirmed', 'unconfirmed', 'historical', 'pending'];
const provenanceFields = ['publisher', 'sourcePageUrl', 'fileUrl', 'format', 'documentType', 'language', 'publishedAt', 'updatedAt', 'listedAt', 'effectiveFrom', 'effectiveTo', 'validity', 'validityNote', 'ingestedAt', 'checkedAt', 'adoption', 'subjects', 'accessNote'];
const docsDirectory = path.join(__dirname, '..', 'docs', 'assistente');
const defaultManifest = path.join(docsDirectory, 'sources.json');
const defaultIndex = path.join(docsDirectory, 'index.json');
const stop = new Set(['a','as','ao','aos','com','da','das','de','do','dos','e','em','na','nas','no','nos','o','os','ou','para','por','qual','quais','que','se','um','uma','como','sobre','sao','ser','pode','posso','onde','quando','existe','informacoes','informacao','uca','atletismo','master','quero','saber','me','tenho','tem']);
const aliases = { regra: 'regulamento', regras: 'regulamento', regulamentos: 'regulamento', normativa: 'regulamento', normas: 'regulamento', norma: 'regulamento',
  categoria: 'categoria', categorias: 'categoria', modalidade: 'modalidade', modalidades: 'modalidade', prova: 'prova', provas: 'prova',
  faixas: 'faixa', etarias: 'etaria', etarios: 'etario', requisitos: 'requisito', criterios: 'criterio', alteracao: 'alteracoes', competicoes: 'competicao',
  idade: 'idade', idades: 'idade', historia: 'historia', historico: 'historia', objetivos: 'objetivo', atividades: 'atividade',
  lancamento: 'lancamento', lancamentos: 'lancamento', saltos: 'salto', corridas: 'corrida', barreiras: 'barreira',
  revezamentos: 'revezamento', recorde: 'recordes', homologacoes: 'homologacao',
  rule: 'regulamento', rules: 'regulamento', relay: 'revezamento', relays: 'revezamento', record: 'recordes', records: 'recordes',
  age: 'idade', category: 'categoria', categories: 'categoria', group: 'categoria', groups: 'categoria', competition: 'competicao',
  competitions: 'competicao', technical: 'tecnica', jump: 'salto', jumps: 'salto', throw: 'lancamento', throws: 'lancamento',
  attempt: 'tentativa', attempts: 'tentativa', null: 'nula', homologation: 'homologacao', changes: 'alteracoes', amendments: 'alteracoes', amended: 'alteracoes' };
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
    && file.split('/').every((part) => part && part !== '.' && part !== '..') && /\.(txt|pdf|html)$/i.test(file);
}

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value) && !Number.isNaN(Date.parse(value));
}

function provenance(source) {
  return Object.fromEntries(provenanceFields.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
}

function validateProvenance(source) {
  if (source.publisher !== undefined && !publishers.includes(source.publisher)) return false;
  if (source.format !== undefined && !['pdf', 'html', 'txt'].includes(source.format)) return false;
  if (source.documentType !== undefined && !['regulation', 'amendments', 'historical-regulation', 'norm', 'institutional', 'other'].includes(source.documentType)) return false;
  if (source.language !== undefined && !/^[a-z]{2,3}(?:-[A-Z]{2})?$/.test(source.language)) return false;
  if (source.validity !== undefined && !validityStates.includes(source.validity)) return false;
  if (['sourcePageUrl', 'fileUrl'].some((key) => source[key] !== undefined && source[key] !== null && !sourceUrl(source[key]))) return false;
  if (['publishedAt', 'updatedAt', 'listedAt', 'effectiveFrom', 'effectiveTo', 'ingestedAt', 'checkedAt'].some((key) => source[key] !== undefined && source[key] !== null && !validDate(source[key]))) return false;
  if (source.subjects !== undefined && (!Array.isArray(source.subjects) || source.subjects.length > 30 || source.subjects.some((item) => !safeText(item, 80)))) return false;
  if (source.adoption !== undefined && source.adoption !== null && (!source.adoption || source.adoption.entity !== 'UCA'
    || typeof source.adoption.evidenceUrl !== 'string' || !sourceUrl(source.adoption.evidenceUrl)
    || source.adoption.version !== undefined && !safeText(source.adoption.version, 80))) return false;
  return true;
}

function requestedPublishers(message) {
  const text = String(message || '');
  const found = [];
  if (/\bWMA\b|\bWorld Masters Athletics\b/i.test(text)) found.push('WMA');
  if (/\bWorld Athletics\b/i.test(text) || /\bWA\b/.test(text)) found.push('World Athletics');
  if (/\bCBAt\b|\bConfedera[cç][aã]o Brasileira de Atletismo\b/i.test(text)) found.push('CBAt');
  if (/\bUCA\b/i.test(text)) found.push('UCA');
  if (found.length === 1 && found[0] === 'UCA' && externalAdoptionQuestion(text)) found.push('CBAt', 'WMA');
  if (!found.length && /\b(?:altera[cç][oõ]es|mudan[cç]as|changes|amendments)\b/i.test(text) && /\b2026\b/.test(text)
    && /\b(?:regras?|regulamentos?|integral|complet[ao]s?)\b/i.test(text)) found.push('WMA');
  return found;
}

function externalAdoptionQuestion(message) {
  return /\b(?:normas?|documentos?|fontes?|regras?|regulamentos?)\s+extern[ao]s?\b|\b(?:adotou|adotad[ao]s?|ado[cç][aã]o|adotar|obrigad[ao]s?|seguir)\b/i.test(String(message || ''));
}

function validityQuestion(message) {
  return /\b(?:qual|quais|atual|atualmente|confirma|confirmada|comprova)\b.{0,65}\b(?:vigentes?|vig[eê]ncia|em vigor)\b|\b(?:vigentes?|vig[eê]ncia|em vigor)\b.{0,65}\b(?:qual|quais|atual|atualmente|confirma|confirmada|comprova)\b/i.test(String(message || ''));
}

function focusedHomologation(message) {
  const query = searchTerms(message);
  if (/\bnorma\s*0?8\b|\b72\s*horas\b|\bprazo\b.{0,65}\bprova\b.{0,65}\bcompeti[cç][aã]o\b/i.test(message)) return 'recordes';
  if (!query.includes('homologacao') || /\b(?:diferen[cç]a|comparar|compare|entre)\b/i.test(message)) return '';
  return query.includes('recordes') ? 'recordes' : query.includes('competicao') ? 'competicao' : '';
}

function initialHomologationPage(message) {
  return focusedHomologation(message) && /\b(?:quais|crit[eé]rios|requisitos)\b/i.test(message)
    && !/\b(?:vento|medi[cç][aã]o|[aá]rbitros?|calend[aá]rio|resultados?|prazo|categorias|provas)\b/i.test(message);
}

function externalOverview(chunk) {
  return chunk.publisher === 'WMA' && /^EFFECTIVE 1 JANUARY 2026$/.test(chunk.section || '')
    || chunk.publisher === 'CBAt' && /regras de competi[cç][aã]o/i.test(chunk.title) && chunk.page === 1;
}

function wmaScope(message) {
  const text = String(message || '');
  const changes = /\b(?:altera[cç][oõ]es|changes|amendments)\b/i.test(text);
  const integral = /\b(?:integral|integrais|complet[ao]s?|inteiro|full)\b/i.test(text)
    || /\bregulamento\b.{0,40}\b(?:vigente|em vigor)\b/i.test(text);
  if (changes && integral && /\b(?:diferen[cç]a|compare|comparar|compara[cç][aã]o)\b/i.test(text)) return '';
  if (changes && integral && /\b(?:material|documento|p[aá]gina)\b.{0,20}\b(?:de |das )?altera[cç][oõ]es\b/i.test(text)) return 'html';
  return integral && !changes ? 'pdf' : changes && !integral ? 'html' : '';
}

function jumpRulesQuestion(message, wma = false) {
  const text = String(message || '');
  return (wma || /\bWMA\b|\bWorld Masters Athletics\b/i.test(text)) && /\b(?:saltos?|jumps?)\b/i.test(text)
    && /\b(?:regras?|rules?|normas?|regulamentos?|t[eé]cnic[ao]s?|technical|como funciona)\b/i.test(text);
}

function jumpRuleScope(message) {
  const text = String(message || '');
  const horizontal = /\b(?:horizontais?|horizontal|dist[aâ]ncia|long jump|triplo|triple jump)\b/i.test(text);
  const vertical = /\b(?:verticais?|vertical|altura|high jump|vara|pole vault)\b/i.test(text);
  return horizontal && vertical || !horizontal && !vertical ? 'all' : horizontal ? 'horizontal' : 'vertical';
}

function jumpRuleEvidence(chunk, scope = 'all') {
  if (chunk?.publisher !== 'WMA' || chunk?.format && chunk.format !== 'pdf') return false;
  const text = String(chunk.text || '');
  const vertical = /\brule\s*26\s+vertical jumps|\brule\s*27\s+high jump|\brule\s*28\s+pole vault/i.test(text)
    || /\b(?:26|27|28)\.\d/i.test(text) && /\b(?:vertical jumps?|high jump|pole vault)\b/i.test(text);
  const horizontal = /\brule\s*29\s+horizontal jumps|\brule\s*30\s+long jump|\brule\s*31\s+triple jump/i.test(text)
    || /\b(?:29|30|31)\.\d/i.test(text) && /\b(?:horizontal jumps?|long jump|triple jump)\b/i.test(text);
  return scope === 'vertical' ? vertical : scope === 'horizontal' ? horizontal : vertical || horizontal;
}

function requestedNorms(message) {
  const text = String(message || '');
  const explicit = [...new Set([...text.matchAll(/\bnorma\s*0?(06|08|12)\b/gi)].map((match) => match[1]))];
  if (!explicit.length && /\bCBAt\b/i.test(text) && /\b(?:master|atletismo)\b/i.test(text)
    && /\b(?:categorias?|faixas?|idades?|anos)\b/i.test(text) && !/\b(?:hist[oó]ric[ao]|2022|ta[cç]a)\b/i.test(text)) return ['12'];
  return explicit;
}

function cbatRulesFocus(message) {
  return /\bCBAt\b/i.test(message) && !/\bnorma\s*0?(06|08|12)\b|\bhomologa[cç][aã]o\b/i.test(message)
    && (/\b(?:chamada|protestos?|apela[cç][oõ]es|regra t[eé]cnica|salto|corrida|arremesso|lan[cç]amento)\b/i.test(message)
      || /\bWMA\b/i.test(message) && /\b(?:regras?|disposi[cç][oõ]es|revezamentos?|altera[cç][oõ]es|ado[cç][aã]o|automaticamente)\b/i.test(message));
}

function ruleReference(message) {
  const match = String(message || '').match(/\b(?:regra|rule)\s*(?:(?:t[eé]cnica|t[eé]cnico|technical)\s*)?(\d+(?:\.\d+)*)/i);
  return match?.[1] || '';
}

function documentRelevance(message, chunk) {
  const query = searchTerms(message);
  const title = searchTerms(chunk.title);
  const text = searchTerms(chunk.text);
  const has = (values, term) => values.includes(term);
  let score = 0;
  if (has(query, 'homologacao') && has(query, 'recordes') && has(title, 'homologacao') && has(title, 'recordes')) score += 0.25;
  if (has(query, 'homologacao') && has(query, 'competicao') && !has(query, 'recordes') && has(title, 'homologacao') && has(title, 'competicao')) score += 0.25;
  if (focusedHomologation(message) && /\b(?:quais|crit[eé]rios|requisitos)\b/i.test(message) && chunk.page === 1) score += 0.3;
  if ((has(query, 'master') || requestedNorms(message).includes('12')) && (has(query, 'categoria') || has(query, 'faixa') || has(query, 'etaria')) && has(title, 'categoria')) {
    score += 0.15;
    if (/\bM35\b/i.test(chunk.text) && /\bM100\b/i.test(chunk.text)) score += 0.3;
  }
  if (chunk.publisher === 'WMA' && (has(query, 'alteracoes') || /\b(?:integral|completo|inteiro|full)\b/i.test(message))
    && /^EFFECTIVE 1 JANUARY 2026$/.test(chunk.section || '')) score += 0.2;
  if (chunk.publisher === 'WMA' && externalAdoptionQuestion(message) && /^EFFECTIVE 1 JANUARY 2026$/.test(chunk.section || '')) score += 0.3;
  if (chunk.publisher === 'WMA' && chunk.format === 'pdf' && wmaScope(message) === 'pdf') {
    if (chunk.page === 1) score += 0.5;
    if (chunk.page === 4) score += 0.25;
    if (chunk.page === 12) score += 0.15;
  }
  const rule = ruleReference(message);
  if (rule && new RegExp(`\\b${rule.replace(/\./g, '\\.')}(?:\\.\\d+|\\d+)?\\b`, 'i').test(chunk.text)) score += 0.8;
  if (chunk.publisher === 'CBAt' && chunk.documentId === 'cbat-regras-2026' && /\bchamada\b/i.test(message)
    && /c[aâ]maras? de chamada/i.test(chunk.text)) score += 0.4;
  if (chunk.documentId === 'cbat-taca-master-2022' && chunk.page === 2 && /\b(?:idade|faixa|categoria|refer[eê]ncia)\b/i.test(message)) score += 0.5;
  if (chunk.publisher === 'CBAt' && (externalAdoptionQuestion(message) || /\b(?:compare|diferen[cç]as|conclus[oõ]es)\b/i.test(message))
    && has(title, 'regulamento') && has(title, 'competicao') && chunk.page === 1) score += 0.3;
  if (has(query, 'revezamento') && has(text, 'revezamento')) score += 0.1;
  return score;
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
      || !validRelativeFile(source.file) || files.has(source.file) || source.url && !sourceUrl(source.url) || !validateProvenance(source)) throw new Error('Fonte documental inválida.');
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
      || typeof document.file !== 'string' || !/^[a-f0-9]{64}$/.test(document.hash || '') || document.url && !sourceUrl(document.url) || !validateProvenance(document)) throw new Error('Documento indexado inválido.');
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
      || chunk.origin !== document.origin || chunk.url !== document.url || chunk.version !== document.version || chunk.date !== document.date
      || provenanceFields.some((key) => JSON.stringify(chunk[key]) !== JSON.stringify(document[key]))) throw new Error('Fragmento sem documento correspondente.');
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
  const details = [chunk.publisher ? `Entidade: ${chunk.publisher}` : '', safeText(chunk.title, 180), safeText(chunk.file, 200), chunk.page ? `p. ${chunk.page}` : '',
    chunk.section ? `seção: ${safeText(chunk.section, 120)}` : '', safeText(chunk.version, 80), safeText(chunk.date, 10),
    chunk.publishedAt ? `publicação: ${chunk.publishedAt}` : '', chunk.updatedAt ? `atualização: ${chunk.updatedAt}` : '',
    chunk.effectiveFrom ? `início de vigência: ${chunk.effectiveFrom}` : '',
    chunk.validity ? `vigência: ${{ confirmed: 'confirmada', unconfirmed: 'não confirmada', historical: 'histórica', pending: 'pendente' }[chunk.validity]}` : '',
    sourceUrl(chunk.sourcePageUrl || chunk.url), chunk.fileUrl && chunk.fileUrl !== (chunk.sourcePageUrl || chunk.url) ? `arquivo: ${sourceUrl(chunk.fileUrl)}` : ''].filter(Boolean);
  return details.join(' — ').slice(0, 800);
}

function createDocumentService({ indexPath = defaultIndex, manifestPath = defaultManifest, index, embed, apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY, logger = console } = {}) {
  let loaded;
  const getIndex = () => loaded || (loaded = index ? validateIndex(index) : loadIndex(indexPath));
  return {
    hasDocuments(category) { return getIndex().chunks.some((chunk) => chunk.category === category); },
    hasPublisher(publisher) { return getIndex().documents.some((document) => document.publisher === publisher); },
    pendingDocuments(publisher) { return index ? [] : readManifest(manifestPath).sources.filter((source) => source.status === 'pending' && (!publisher || source.publisher === publisher)); },
    async retrieve({ category, message, publisher, entity, version, language, validity, subject }) {
      const current = getIndex();
      if (!categories.includes(category) || !current.chunks.length) return { status: 'empty', chunks: [], indexVersion: current.indexVersion };
      const requested = publisher || entity || requestedPublishers(message);
      const publishersFilter = Array.isArray(requested) ? requested : requested ? [requested] : [];
      const focus = focusedHomologation(message);
      const norms = requestedNorms(message);
      const wmaPdfAvailable = current.documents.some((document) => document.publisher === 'WMA' && document.format === 'pdf');
      const effectiveValidity = validity || (/\b(?:somente|apenas|exclusivamente)\b.{0,65}\b(?:vigentes?|em vigor)\b|\b(?:vigentes?|em vigor)\b.{0,65}\b(?:somente|apenas|exclusivamente)\b/i.test(message) ? 'confirmed'
        : validityQuestion(message) ? ''
        : /\b(?:hist[oó]ric[ao]|vers[aã]o antiga)\b/i.test(message) || /\b2022\b/i.test(message) && /\b(?:master|ta[cç]a|regulamento)\b/i.test(message) ? 'historical' : '');
      let vector;
      try {
        if (embed) vector = await embed(message);
        else if (current.embedding.provider === 'local') vector = await createEmbedding({ provider: 'local' }).embed(message);
        else if (apiKey) vector = await createEmbedding({ provider: 'gemini', model: current.embedding.model, apiKey }).embed(message);
      } catch { logger?.warn?.('Assistente UCA: embeddings documentais indisponíveis; usando recuperação lexical.'); }
      const chunks = current.chunks.filter((chunk) => chunk.category === category
        && (!publishersFilter.length || publishersFilter.includes(chunk.publisher))
        && (chunk.publisher !== 'WMA' || !wmaScope(message) || wmaScope(message) === 'pdf' && !wmaPdfAvailable || chunk.format === wmaScope(message))
        && (!externalAdoptionQuestion(message) || chunk.publisher !== 'CBAt' || /regras de competi[cç][aã]o/i.test(chunk.title))
        && (!cbatRulesFocus(message) || chunk.publisher !== 'CBAt' || /regras de competi[cç][aã]o/i.test(chunk.title))
        && (!norms.length || norms.some((norm) => new RegExp(`\\bnorma\\s*0?${norm}\\b`, 'i').test(chunk.title)))
        && (!focus || searchTerms(chunk.title).includes('homologacao') && searchTerms(chunk.title).includes(focus))
        && (!version || chunk.version === version) && (!language || chunk.language === language)
        && (!effectiveValidity || chunk.validity === effectiveValidity) && (!subject || chunk.subjects?.includes(subject))).map((chunk) => {
        const lexical = lexicalScore(message, chunk);
        const semantic = vector ? cosine(vector, chunk.vector) : 0;
        const subjectBonus = chunk.subjects?.some((item) => searchTerms(item).some((term) => searchTerms(message).includes(term))) ? 0.1 : 0;
        const titleOverlap = searchTerms(chunk.title).filter((term) => !stop.has(term) && searchTerms(message).includes(term)).length;
        return { chunk, score: lexical * 0.75 + Math.max(0, semantic) * 0.25 + subjectBonus + documentRelevance(message, chunk), lexical, semantic, titleOverlap };
      }).filter((item) => item.lexical >= 0.3 || item.semantic >= 0.65 && item.lexical >= 0.15
        || externalAdoptionQuestion(message) && publishersFilter.includes('UCA') && externalOverview(item.chunk)
        || publishersFilter.includes('WMA') && wmaScope(message) === 'pdf' && [1,4,12].includes(item.chunk.page)
          && /\b(?:vig[eê]ncia|vigente|capa|edi[cç][aã]o|integral)\b/i.test(message)
        || item.chunk.documentId === 'cbat-taca-master-2022' && item.chunk.page === 2 && /\b2022\b/i.test(message) && /\b(?:idade|faixa|categoria|refer[eê]ncia)\b/i.test(message)
        || ruleReference(message) && new RegExp(`\\b${ruleReference(message).replace(/\./g, '\\.')}(?:\\.\\d+|\\d+)?\\b`, 'i').test(item.chunk.text)
        || publishersFilter.length > 1 && item.lexical >= 0.15 && (item.semantic >= 0.3 || item.titleOverlap >= 2))
        .sort((left, right) => (externalAdoptionQuestion(message) && publishersFilter.includes('UCA')
          ? Number(externalOverview(right.chunk)) - Number(externalOverview(left.chunk)) : 0)
          || (/\b2022\b/i.test(message) && /\b(?:idade|faixa|categoria|refer[eê]ncia)\b/i.test(message)
            ? Number(right.chunk.documentId === 'cbat-taca-master-2022' && right.chunk.page === 2) - Number(left.chunk.documentId === 'cbat-taca-master-2022' && left.chunk.page === 2) : 0)
          || (initialHomologationPage(message) ? Number(right.chunk.page === 1) - Number(left.chunk.page === 1) : 0) || right.score - left.score);
      if (jumpRulesQuestion(message, publishersFilter.includes('WMA'))) {
        const scope = jumpRuleScope(message);
        const technical = chunks.filter((item) => jumpRuleEvidence(item.chunk, scope))
          .sort((left, right) => (left.chunk.page || Infinity) - (right.chunk.page || Infinity));
        if (technical.length) return { status: 'found', chunks: technical.slice(0, 4).map((item) => item.chunk), indexVersion: current.indexVersion };
      }
      if (publishersFilter.length > 1) {
        const selected = [];
        const represented = publishersFilter.filter((name) => chunks.some((item) => item.chunk.publisher === name));
        for (const name of represented) selected.push(...chunks.filter((item) => item.chunk.publisher === name).slice(0, Math.max(1, Math.floor(4 / represented.length))));
        if (!externalAdoptionQuestion(message) || !publishersFilter.includes('UCA')) {
          for (const item of chunks) if (selected.length < 4 && !selected.includes(item)) selected.push(item);
        }
        if (externalAdoptionQuestion(message) && publishersFilter.includes('UCA')) {
          const overview = chunks.filter((item) => externalOverview(item.chunk));
          if (overview.length) return { status: 'found', chunks: overview.slice(0, 4).map((item) => item.chunk), indexVersion: current.indexVersion };
        }
        return { status: selected.length ? 'found' : 'empty', chunks: selected.map((item) => item.chunk), indexVersion: current.indexVersion };
      }
      if (publishersFilter.length === 1 && publishersFilter[0] === 'WMA' && !wmaScope(message)
        && /\b(?:altera[cç][oõ]es|changes|amendments)\b/i.test(message) && /\b(?:integral|integrais|complet[ao]s?)\b/i.test(message)) {
        const selected = [];
        for (const format of ['html', 'pdf']) selected.push(...chunks.filter((item) => item.chunk.format === format).slice(0, 2));
        if (selected.length) return { status: 'found', chunks: selected.map((item) => item.chunk), indexVersion: current.indexVersion };
      }
      const rule = ruleReference(message);
      if (rule && rule.includes('.')) {
        const matching = chunks.filter((item) => new RegExp(`\\b${rule.replace(/\./g, '\\.')}(?:\\.\\d+|\\d+)?\\b`, 'i').test(item.chunk.text));
        if (matching.length) {
          const selected = matching.slice(0, 4);
          for (const item of chunks) if (selected.length < 4 && !selected.includes(item)) selected.push(item);
          return { status: 'found', chunks: selected.map((item) => item.chunk), indexVersion: current.indexVersion };
        }
      }
      const broadWma = publishersFilter.length === 1 && publishersFilter[0] === 'WMA'
        && /\b(?:altera[cç][oõ]es|changes|amendments|integral|completo|inteiro|full)\b/i.test(message);
      const selected = [];
      const seenSections = new Set();
      for (const item of chunks) {
        const key = item.chunk.section;
        if (broadWma && key && seenSections.has(key)) continue;
        selected.push(item.chunk);
        if (key) seenSections.add(key);
        if (selected.length === 4) break;
      }
      return { status: selected.length ? 'found' : 'empty', chunks: selected, indexVersion: current.indexVersion };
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

async function htmlDocument(buffer) {
  const html = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  if (!/<!doctype html|<html|<article/i.test(html.slice(0, 5000))) throw new Error('HTML inválido.');
  const { parse } = await import('parse5');
  const tree = parse(html);
  const attr = (node, name) => node.attrs?.find((item) => item.name === name)?.value || '';
  const classes = (node) => attr(node, 'class').split(/\s+/);
  const excluded = new Set(['script', 'style', 'nav', 'aside', 'footer', 'form', 'iframe', 'button']);
  const walk = (root, visit) => {
    const stack = [{ node: root, depth: 0 }];
    while (stack.length) {
      const { node, depth } = stack.pop();
      if (depth > 100) throw new Error('HTML excessivamente aninhado.');
      if (excluded.has(node.tagName) || classes(node).some((item) => ['sharedaddy', 'jp-relatedposts'].includes(item))) continue;
      visit(node);
      for (const child of [...(node.childNodes || [])].reverse()) stack.push({ node: child, depth: depth + 1 });
    }
  };
  const textOf = (root) => {
    const parts = [];
    walk(root, (node) => {
      if (node.nodeName === '#text') parts.push(node.value);
      else if (['br', 'p', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(node.tagName)) parts.push(' ');
    });
    return cleanText(parts.join('')).replace(/\s+/g, ' ').trim();
  };
  const entries = []; const articles = []; const mains = []; const widgets = []; const metadata = {};
  walk(tree, (node) => {
    if (classes(node).includes('entry-content')) entries.push(node);
    if (classes(node).includes('elementor-widget-text-editor')) widgets.push(node);
    if (node.tagName === 'article') articles.push(node);
    if (node.tagName === 'main') mains.push(node);
    if (node.tagName === 'meta' && ['article:published_time', 'article:modified_time'].includes(attr(node, 'property'))) {
      metadata[attr(node, 'property') === 'article:published_time' ? 'publishedAt' : 'updatedAt'] = attr(node, 'content');
    }
  });
  const roots = entries.length ? entries : articles.length ? articles : widgets.length ? widgets : mains;
  if (!roots.length) throw new Error('HTML sem conteúdo documental.');
  const lines = [];
  for (const root of roots) walk(root, (node) => {
    if (!/^h[1-6]$/.test(node.tagName || '') && !['p', 'li'].includes(node.tagName)) return;
    if (node.tagName === 'li' && node.childNodes?.some((child) => child.tagName === 'p')) return;
    const text = textOf(node);
    if (!text || /^(?:share this|like this|discover more|translate|subscribe|photo by)/i.test(text)) return;
    if (node.tagName === 'li') {
      const label = text.match(/^(?:(?:Competition Rule|Technical Rule|Article)\s+[\d.]+|Appendix A(?:\s+[-–]\s*Section\s+\d+)?)/i)?.[0];
      if (label) lines.push(`## ${label}`);
    }
    lines.push(/^h[1-6]$/.test(node.tagName) ? `## ${text}` : `${node.tagName === 'li' ? '- ' : ''}${text}`);
  });
  const text = lines.join('\n\n');
  if (!text) throw new Error('HTML sem texto extraível.');
  const chunks = chunksFor(text);
  let previous = '';
  for (const chunk of chunks) {
    const labels = [...new Set([...chunk.text.matchAll(/(?:^|\n-\s+)(?:-\s+)?(?:Guideline language has been added to |The references in |A note was added in )?((?:Technical Rule|Competition Rule|Article)\s+\d+(?:\.\d+)*|Appendix A\s+[–-]\s*Section\s+\d+)/gi)].map((match) => match[1]))];
    if (labels.length) {
      if (previous && !chunk.text.startsWith('- ') && !labels.includes(previous)) labels.unshift(previous);
      chunk.section = labels.join('; ');
    }
    if (chunk.section) previous = chunk.section.split('; ').at(-1);
  }
  return {
    chunks,
    publishedAt: metadata.publishedAt, updatedAt: metadata.updatedAt
  };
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
  if (/\.html$/i.test(file)) return { hash, ...await htmlDocument(buffer) };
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
      ...provenance(source), ...(source.publishedAt === undefined && read.publishedAt ? { publishedAt: read.publishedAt } : {}),
      ...(source.updatedAt === undefined && read.updatedAt ? { updatedAt: read.updatedAt } : {}),
      ...(source.url ? { url: sourceUrl(source.url) } : {}), ...(source.version ? { version: safeText(source.version, 80) } : {}),
      ...(source.date ? { date: source.date } : {}), ...(read.pages ? { pages: read.pages } : {}) };
    if (source.publisher && !publishers.includes(source.publisher)) throw new Error('Entidade documental inválida.');
    if (!validateProvenance(document)) throw new Error('Metadados documentais inválidos.');
    for (const [position, chunk] of read.chunks.entries()) {
      const vector = await embedding.embed(chunk.text);
      if (!Array.isArray(vector) || !vector.length || vector.length > 4096 || vector.some((value) => !Number.isFinite(value))) throw new Error('Embedding inválido.');
      if (chunks.length && vector.length !== chunks[0].vector.length) throw new Error('Dimensão de embeddings inconsistente.');
      chunks.push({ id: `${source.id}:${position + 1}`, documentId: source.id, title: document.title, file: document.file,
        category: document.category, origin: document.origin, hash: document.hash, ...(document.url ? { url: document.url } : {}),
        ...provenance(document),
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
      || provenanceFields.some((key) => (!['publishedAt', 'updatedAt'].includes(key) || source[key] !== undefined) && JSON.stringify(document[key]) !== JSON.stringify(source[key]))
      || document.hash !== digest(fs.readFileSync(target))) throw new Error('Documento oficial alterado ou não indexado.');
  }
  return { official: official.length, pending: pending.length, indexed: index.documents.length, chunks: index.chunks.length, indexVersion: index.indexVersion };
}

module.exports = { createDocumentService, loadIndex, validateIndex, lexicalScore, citation, categories, externalAdoptionQuestion, defaultIndex, defaultManifest, docsDirectory,
  readManifest, documentPath, readDocument, buildIndex, writeIndex, checkIndex, emptyIndex, chunksFor, maxFileBytes, maxPages, jumpRulesQuestion, jumpRuleScope, jumpRuleEvidence };
