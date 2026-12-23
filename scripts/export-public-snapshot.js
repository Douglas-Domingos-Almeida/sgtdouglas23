import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { getPublicSnapshotDirectory, writePublicSnapshot } from './public-snapshot.js';

const require = createRequire(import.meta.url);
const { MysqlStore } = require('../BackEnd/mysql-store.js');
const { loadMysqlConfig } = require('../BackEnd/mysql-config.js');
const { getVideoStorageDirectory } = require('../BackEnd/video-uploads.js');
const root = fileURLToPath(new URL('../', import.meta.url));

function outputDirectory(argumentsList) {
  if (!argumentsList.length) return getPublicSnapshotDirectory();
  if (argumentsList.length !== 2 || argumentsList[0] !== '--output' || !argumentsList[1]) {
    throw new Error('Uso: npm run snapshot:export -- [--output <diretório>]');
  }
  return path.resolve(argumentsList[1]);
}

async function main() {
  const directory = outputDirectory(process.argv.slice(2));
  const store = new MysqlStore(loadMysqlConfig());
  try {
    const database = {};
    for (const collection of ['depoimentos', 'competicoes', 'noticias', 'videos', 'fotos']) {
      database[collection] = await store.list(collection);
    }
    const manifest = writePublicSnapshot(database, {
      directory,
      videoDirectory: getVideoStorageDirectory(),
      staticDirectory: root
    });
    console.log(`Snapshot público exportado em ${directory} (${manifest.generatedAt}).`);
    for (const [collection, entry] of Object.entries(manifest.collections)) {
      console.log(`${collection}: ${entry.count} registro(s)`);
    }
    console.log(`Mídias: ${manifest.media.length}`);
  } finally {
    await store.close();
  }
}

main().catch((error) => {
  console.error(`Não foi possível exportar o snapshot público: ${error.message}`);
  process.exitCode = 1;
});
