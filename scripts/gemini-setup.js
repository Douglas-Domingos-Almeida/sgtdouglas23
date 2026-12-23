import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import serviceModule from '../BackEnd/assistente-service.js';
import { ask, readLocalCredentials, saveLocalEnvironment } from './upstash-setup.js';

const { defaultModel, legacyModel, resolveModel } = serviceModule;
const fields = ['GEMINI_API_KEY', 'GEMINI_MODEL'];

function modelDescription(model) {
  return model === legacyModel ? `${model} (redireciona para ${resolveModel(model)})` : model;
}

export function checkGemini(key, model = defaultModel) {
  if (typeof key !== 'string' || !key.trim() || /\s/u.test(key)) throw new Error('A chave Gemini é obrigatória e não pode conter espaços.');
  if (typeof model !== 'string' || !model.trim() || /\s/u.test(model)) throw new Error('O identificador do modelo Gemini é inválido.');
  resolveModel(model);
  const client = new GoogleGenAI({ apiKey: key.trim() });
  if (typeof client.models?.generateContent !== 'function') throw new Error('O SDK instalado não disponibiliza generateContent.');
  return { model: model.trim() };
}

export async function main(args = process.argv.slice(2), root = fileURLToPath(new URL('../', import.meta.url)),
  { askImpl = ask, output = process.stdout, environment = process.env } = {}) {
  const flags = new Set(args);
  if ([...flags].some((flag) => !['--check', '--replace', '--model-only'].includes(flag))) throw new Error('Opção desconhecida. Use --check, --replace ou --model-only.');
  const existing = readLocalCredentials(root).values;
  const key = environment.GEMINI_API_KEY || existing.GEMINI_API_KEY || environment.GOOGLE_API_KEY || '';
  const model = [environment.GEMINI_MODEL, existing.GEMINI_MODEL, defaultModel]
    .find((value) => typeof value === 'string' && value.trim())?.trim() || defaultModel;
  if (flags.has('--model-only')) {
    if (/\s/u.test(model.trim())) throw new Error('O identificador do modelo Gemini é inválido.');
    resolveModel(model);
    saveLocalEnvironment(root, { GEMINI_MODEL: model.trim() }, ['GEMINI_MODEL']);
    output.write(`Modelo Gemini configurado: ${modelDescription(model.trim())}. A chave não foi alterada.\n`);
    return;
  }
  if (flags.has('--check')) {
    const checked = checkGemini(key, model);
    output.write(`Cliente Gemini inicializado; generateContent disponível. Modelo: ${modelDescription(checked.model)}. Nenhuma chamada paga foi feita.\n`);
    return;
  }
  if (existing.GEMINI_API_KEY && !flags.has('--replace')) {
    checkGemini(existing.GEMINI_API_KEY, model);
    output.write(`A chave Gemini já está configurada e foi preservada. Modelo: ${modelDescription(model)}. Nenhuma chamada paga foi feita.\n`);
    return;
  }
  const entered = environment.GEMINI_API_KEY || (!flags.has('--replace') && key) || await askImpl('Chave Gemini (entrada oculta): ', true);
  const checked = checkGemini(entered, model);
  saveLocalEnvironment(root, { GEMINI_API_KEY: entered.trim(), GEMINI_MODEL: checked.model }, fields);
  output.write(`Chave Gemini salva somente em .env.local. Modelo: ${modelDescription(checked.model)}. Nenhuma chamada paga foi feita.\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
