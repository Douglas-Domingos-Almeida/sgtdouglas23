import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { getPublicSnapshotDirectory, readPublicSnapshot } from './scripts/public-snapshot.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const scripts = ['text-utils.js', 'video-slider-data.js', 'main.js', 'carteira.js', 'news.js', 'admin-auth.js', 'competitions.js'];

export default defineConfig(({ command, mode }) => {
  const snapshot = mode === 'public-snapshot';
  const chatApi = process.env.UCA_ASSISTENTE_API_BASE;
  if (chatApi !== undefined) {
    let origin;
    try { origin = new URL(chatApi); } catch { throw new Error('UCA_ASSISTENTE_API_BASE deve ser uma origem HTTP(S) válida.'); }
    if (!['http:', 'https:'].includes(origin.protocol) || origin.origin !== chatApi || origin.username || origin.password) {
      throw new Error('UCA_ASSISTENTE_API_BASE deve conter apenas a origem HTTP(S), sem caminho.');
    }
  }
  const localCarteira = process.env.UCA_CARTEIRA_LOCAL_API;
  const localCpfOnly = process.env.UCA_CARTEIRA_LOCAL_CPF_ONLY;
  if (command === 'serve' && localCarteira !== undefined && !['true', 'false'].includes(localCarteira)) {
    throw new Error('UCA_CARTEIRA_LOCAL_API deve ser true ou false.');
  }
  if (command === 'serve' && localCpfOnly !== undefined && !['true', 'false'].includes(localCpfOnly)) {
    throw new Error('UCA_CARTEIRA_LOCAL_CPF_ONLY deve ser true ou false.');
  }
  if (command === 'serve' && localCpfOnly === 'true' && localCarteira !== 'true') {
    throw new Error('UCA_CARTEIRA_LOCAL_CPF_ONLY exige UCA_CARTEIRA_LOCAL_API=true.');
  }
  return {
    server: {
      fs: {
        deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/Associados_ABRAM_SC.ods']
      },
      watch: {
        // Arquivos abertos por editores podem ficar bloqueados e derrubar o watcher no Windows (EBUSY).
        ignored: ['**/*.ods', '**/*.xlsx', '**/*.docx', '**/*.mp4', '**/~$*', '**/.~lock.*']
      }
    },
    plugins: [{
      name: 'uca-carteira-local-api',
      apply: 'serve',
      transformIndexHtml(html, context) {
        if (localCarteira !== 'true') return html;
        if (context?.filename && path.resolve(context.filename) !== path.join(root, 'index.html')) return html;
        if (!html.includes('<meta name="uca-carteira-api-base" content="">')) {
          throw new Error('Meta da API da carteira ausente ou já configurada.');
        }
        return html.replace(
          '<meta name="uca-carteira-api-base" content="">',
          `<meta name="uca-carteira-api-base" content="http://127.0.0.1:3001">${localCpfOnly === 'true'
            ? '\n  <meta name="uca-carteira-local-cpf-only" content="true">' : ''}`
        );
      }
    }, {
      name: 'uca-public-assets',
      apply: 'build',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          // These scripts use document.currentScript and must remain classic scripts.
          html = html.replace(/<script type="module" src="(js\/[^"]+)"><\/script>/g,
            '<script src="$1" defer></script>');
          if (chatApi) html = html.replace('</head>', `<meta name="uca-assistente-api-base" content="${chatApi}">\n</head>`);
          if (!snapshot) return html;
          return html.replace(/<script src="js\/news-data\.js[^"]*"[^>]*><\/script>/g, '')
            .replace('</head>', '<meta name="uca-public-data" content="/dados/">\n</head>');
        }
      },
      async generateBundle() {
        const snapshotData = snapshot ? readPublicSnapshot(getPublicSnapshotDirectory(), {
          maxAgeHours: process.env.UCA_PUBLIC_SNAPSHOT_MAX_AGE_HOURS !== undefined
            ? Number(process.env.UCA_PUBLIC_SNAPSHOT_MAX_AGE_HOURS)
            : undefined
        }) : null;
        const snapshotMedia = new Set(snapshotData?.assets.map((asset) => asset.fileName));
        const emitFile = (relativePath) => this.emitFile({
          type: 'asset',
          fileName: relativePath.split(path.sep).join('/'),
          source: fs.readFileSync(path.join(root, relativePath))
        });
        for (const name of [...scripts, ...(!snapshot ? ['news-data.js'] : [])]) {
          emitFile(path.join('js', name));
        }
        const copyDirectory = (relativePath) => {
          for (const entry of fs.readdirSync(path.join(root, relativePath), { withFileTypes: true })) {
            const child = path.join(relativePath, entry.name);
            if (entry.isDirectory()) copyDirectory(child);
            else if (entry.isFile() && !snapshotMedia.has(child.split(path.sep).join('/'))) emitFile(child);
          }
        };
        for (const directory of [
          'Videos',
          path.join('imagens', 'Icones'),
          path.join('imagens', 'noticias'),
          path.join('examples', 'assets', 'editorial-video')
        ]) {
          copyDirectory(directory);
        }
        if (snapshotData) {
          for (const [collection, records] of Object.entries(snapshotData.database)) {
            this.emitFile({
              type: 'asset', fileName: `dados/${collection}.json`, source: JSON.stringify(records)
            });
          }
          for (const asset of snapshotData.assets) this.emitFile({ type: 'asset', ...asset });
        }
      }
    }]
  };
});
