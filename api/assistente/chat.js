import path from 'node:path';
import serviceModule from '../../BackEnd/assistente-service.js';
import rateModule from '../../BackEnd/assistente-rate-limit.js';
import documentModule from '../../BackEnd/assistente-documentos.js';
import { readPublicSnapshotCollections } from '../../scripts/public-snapshot.js';

const { createChatService } = serviceModule;
const { createUpstashLimiter } = rateModule;
const { createDocumentService } = documentModule;
const maximumBody = 64 * 1024;

export function readAssistantPublicData(directory = path.join(process.cwd(), 'public-snapshot')) {
  const data = readPublicSnapshotCollections(directory, ['noticias', 'competicoes'], {
    checkAge: false
  });
  return { news: data.noticias, competitions: data.competicoes };
}

function sameOrigin(request) {
  const host = request.headers['x-forwarded-host'] || request.headers.host;
  if (typeof host !== 'string' || !/^[a-zA-Z0-9.:[\]-]+$/.test(host)) return '';
  return `${host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https'}://${host}`;
}

function headers(request) {
  const origin = request.headers.origin;
  const allowed = process.env.APP_ORIGIN || sameOrigin(request);
  if (origin && origin === allowed) {
    return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
  }
  return { Vary: 'Origin' };
}

function body(request) {
  if (request.body !== undefined) {
    if (Buffer.byteLength(JSON.stringify(request.body)) > maximumBody) throw Object.assign(new Error('too large'), { status: 413 });
    return request.body;
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > maximumBody) { reject(Object.assign(new Error('too large'), { status: 413 })); return; }
      chunks.push(chunk);
    });
    request.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('invalid json'), { status: 400 })); }
    });
    request.on('error', reject);
  });
}

export function createVercelHandler(options = {}) {
  const production = process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
  const chat = createChatService({
    apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY, model: process.env.GEMINI_MODEL, getPublicData: readAssistantPublicData,
    documents: createDocumentService({ indexPath: path.join(process.cwd(), 'docs', 'assistente', 'index.json') }),
    allowedOrigin: (origin) => Boolean(origin && (!process.env.APP_ORIGIN || origin === process.env.APP_ORIGIN)),
    sharedLimiter: production ? createUpstashLimiter(process.env) : undefined, ...options
  });
  return async (request, response) => {
    for (const [key, value] of Object.entries(headers(request))) response.setHeader(key, value);
    if (request.method === 'OPTIONS') {
      if (request.headers.origin && !response.getHeader('Access-Control-Allow-Origin')) return response.status(403).json({ message: 'Origem não autorizada.' });
      return response.status(204).end();
    }
    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST');
      return response.status(405).json({ message: 'Método não permitido.' });
    }
    if (request.headers.origin && !response.getHeader('Access-Control-Allow-Origin')) return response.status(403).json({ message: 'Origem não autorizada.' });
    if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] || '')) return response.status(415).json({ message: 'Use JSON para enviar a mensagem.' });
    let data;
    try { data = await body(request); } catch (error) {
      return response.status(error.status === 413 ? 413 : 400).json({ message: error.status === 413 ? 'A mensagem excede o limite permitido.' : 'O corpo JSON é inválido.' });
    }
    return chat({
      origin: request.headers.origin || process.env.APP_ORIGIN || sameOrigin(request),
      address: request.headers['x-forwarded-for']?.split(',')[0]?.trim() || request.socket.remoteAddress,
      body: data
    }, (status, result, extra) => {
      for (const [key, value] of Object.entries(extra || {})) response.setHeader(key, value);
      return response.status(status).json(result);
    });
  };
}

const handler = createVercelHandler();

export default handler;
