import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadDevEnvironment } from './dev-environment.js';

const require = createRequire(import.meta.url);
const { createEmbedding } = require('../BackEnd/assistente-embeddings.js');
const { buildIndex, checkIndex, defaultIndex, defaultManifest, docsDirectory, readManifest, writeIndex } = require('../BackEnd/assistente-documentos.js');

export async function main(args = process.argv.slice(2)) {
  if (args.includes('--help')) {
    console.log('Uso: npm run docs:validar | npm run docs:indexar [-- --provider gemini]');
    return;
  }
  if (args.length && !args.every((arg) => ['--index', '--check', '--provider', 'local', 'gemini'].includes(arg))) throw new Error('Argumentos inválidos.');
  if (args.filter((arg) => arg === '--index' || arg === '--check').length > 1) throw new Error('Escolha --index ou --check.');
  const index = args.includes('--index');
  const check = args.includes('--check');
  if (!index && !check) throw new Error('Escolha --index ou --check.');
  const position = args.indexOf('--provider');
  if (position >= 0 && (position !== args.length - 2 || !['local', 'gemini'].includes(args[position + 1]))) throw new Error('Provedor inválido.');
  const provider = position >= 0 ? args[position + 1] : 'local';
  const manifest = readManifest(defaultManifest);
  if (index) {
    const environment = loadDevEnvironment(fileURLToPath(new URL('../', import.meta.url)));
    const embedding = createEmbedding({ provider, apiKey: environment.GEMINI_API_KEY || environment.GOOGLE_API_KEY });
    const result = await buildIndex({ manifest: defaultManifest, root: docsDirectory, embedding });
    writeIndex(result, defaultIndex);
  }
  const result = checkIndex({ manifest: defaultManifest, root: docsDirectory, indexPath: defaultIndex });
  console.log(`Documentos oficiais: ${result.official}; pendentes: ${result.pending}; indexados: ${result.indexed}; fragmentos: ${result.chunks}.`);
  if (manifest.sources.some((source) => source.status === 'pending')) console.log('Fontes pendentes não foram indexadas.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(() => { console.error('Não foi possível processar os documentos. Verifique o manifesto, os arquivos e o provedor de embeddings.'); process.exitCode = 1; });
