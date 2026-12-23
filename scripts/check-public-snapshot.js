import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPublicSnapshotDirectory, publicSnapshotFiles, readPublicSnapshot } from './public-snapshot.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = getPublicSnapshotDirectory();

try {
  const { manifest } = readPublicSnapshot(directory);
  const files = publicSnapshotFiles(manifest);
  console.log(`Snapshot público íntegro: ${manifest.generatedAt}`);
  for (const file of files) {
    const relative = path.relative(root, path.join(directory, file)).split(path.sep).join('/');
    console.log(relative);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
