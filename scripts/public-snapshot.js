import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { isVisibleNews, publicNews } from '../BackEnd/public-news.js';

const require = createRequire(import.meta.url);
const { getUploadedVideoName } = require('../BackEnd/video-uploads.js');
const fields = {
  depoimentos: ['id', 'source', 'subject', 'quote', 'publicationDate'],
  competicoes: [
    'id', 'name', 'category', 'enrollmentStatus', 'expectedDate',
    'expectedEndDate', 'description', 'image'
  ],
  videos: ['id', 'title', 'url', 'description', 'createdAt'],
  fotos: ['id', 'entity', 'event', 'distance', 'competition', 'date', 'image', 'createdAt']
};

export function createPublicSnapshot(database, today = new Date().toISOString().slice(0, 10)) {
  const result = {};
  for (const collection of ['depoimentos', 'competicoes', 'noticias', 'videos', 'fotos']) {
    if (!Array.isArray(database?.[collection])) {
      throw new Error(`A coleção ${collection} deve ser uma lista no banco de dados.`);
    }

    if (database[collection].some((item) => !item || typeof item !== 'object' || Array.isArray(item))) {
      throw new Error(`A coleção ${collection} contém um registro inválido.`);
    }
    result[collection] = collection === 'noticias'
      ? database[collection].filter((item) => isVisibleNews(item, today)).map(publicNews)
      : database[collection].map((item) => Object.fromEntries(
        fields[collection].filter((field) => Object.hasOwn(item, field))
          .map((field) => [field, item[field]])
      ));
  }
  return result;
}

export function collectUploadedVideos(videos, directory) {
  const assets = [];
  const seen = new Set();
  for (const video of videos) {
    if (typeof video.url !== 'string' || !video.url.startsWith('/video-files/')) continue;
    const name = getUploadedVideoName(video.url);
    if (!name) throw new Error('O caminho de um vídeo enviado é inválido.');
    if (seen.has(name)) continue;
    seen.add(name);
    assets.push({ fileName: `video-files/${name}`, source: fs.readFileSync(path.join(directory, name)) });
  }
  return assets;
}
