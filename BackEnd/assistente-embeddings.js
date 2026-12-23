const crypto = require('node:crypto');
const { GoogleGenAI } = require('@google/genai');

const localDimensions = 256;
const geminiModel = 'gemini-embedding-001';

function terms(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .match(/[a-z0-9]{2,}/g) || [];
}

function localEmbedding(text) {
  const vector = Array(localDimensions).fill(0);
  for (const term of terms(text)) {
    const hash = crypto.createHash('sha256').update(term).digest();
    const index = hash.readUInt16BE(0) % localDimensions;
    vector[index] += hash[2] & 1 ? 1 : -1;
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return norm ? vector.map((value) => value / norm) : vector;
}

function createEmbedding({ provider = 'local', model = provider === 'gemini' ? geminiModel : 'local-hash-v1', apiKey, client, timeoutMs = 5000 } = {}) {
  if (!['local', 'gemini'].includes(provider)) throw new Error('Provedor de embeddings inválido.');
  if (provider === 'gemini' && !client && !apiKey) throw new Error('Embeddings Gemini exigem GEMINI_API_KEY ou GOOGLE_API_KEY.');
  if (provider === 'gemini' && (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 20000)) throw new Error('Timeout de embeddings inválido.');
  const sdk = provider === 'gemini' ? client || new GoogleGenAI({ apiKey, httpOptions: { timeout: timeoutMs, retryOptions: { attempts: 1 } } }) : null;
  return {
    provider, model, dimensions: provider === 'local' ? localDimensions : undefined,
    async embed(text) {
      if (provider === 'local') return localEmbedding(text);
      let timer;
      let response;
      try {
        response = await Promise.race([
          sdk.models.embedContent({ model, contents: [String(text || '').slice(0, 12000)] }),
          new Promise((resolve, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('embedding timeout'), { name: 'TimeoutError' })), timeoutMs); })
        ]);
      } finally { clearTimeout(timer); }
      const vector = response?.embeddings?.[0]?.values;
      if (!Array.isArray(vector) || !vector.length || vector.some((item) => !Number.isFinite(item))) throw new Error('Resposta de embeddings inválida.');
      return vector;
    }
  };
}

module.exports = { createEmbedding, localEmbedding, terms, localDimensions, geminiModel };
