import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadDevEnvironment } from './dev-environment.js';

const require = createRequire(import.meta.url);
const { createSportsCache } = require('../BackEnd/assistente-cache.js');

async function main() {
  if (process.argv.slice(2).length !== 1 || process.argv[2] !== '--invalidate') {
    throw new Error('Uso: npm run cache:resultados:invalidar');
  }
  const cache = createSportsCache({ environment: loadDevEnvironment(fileURLToPath(new URL('../', import.meta.url))) });
  if (cache.mode !== 'redis') throw new Error('A invalidação compartilhada exige UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_TOKEN.');
  const generation = await cache.invalidate();
  console.log(`Cache esportivo invalidado. Geração: ${generation}.`);
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
