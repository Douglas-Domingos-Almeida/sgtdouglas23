const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const maximumVideoSize = 50 * 1024 * 1024;
const uploadPathPattern = /^\/video-files\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:mp4|webm|mov))$/;
const videoTypes = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime'
};

function getVideoStorageDirectory(environment = process.env) {
  if (environment.UCA_VIDEO_STORAGE_DIR) return path.resolve(environment.UCA_VIDEO_STORAGE_DIR);
  const root = environment.LOCALAPPDATA || environment.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(root, 'Projeto UCA', 'video-uploads');
}

function getUploadedVideoName(url) {
  return typeof url === 'string' ? uploadPathPattern.exec(url)?.[1] || null : null;
}

async function validateVideoFile(file) {
  const extension = path.extname(file.originalname).toLowerCase();
  const mime = videoTypes[extension];
  if (!mime || (file.mimetype !== mime && file.mimetype !== 'application/octet-stream')) {
    throw new Error('Selecione um arquivo MP4, WebM ou MOV válido.');
  }
  if (!file.size || file.size > maximumVideoSize) {
    throw new Error('O arquivo deve ter entre 1 byte e 50 MB.');
  }
  const handle = await fs.open(file.path, 'r');
  let header;
  try {
    const buffer = Buffer.alloc(Math.min(file.size, 4096));
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    header = buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
  const isIsoMedia = header.length >= 12 && header.toString('ascii', 4, 8) === 'ftyp';
  const isQuickTime = isIsoMedia && header.toString('ascii', 8, 12) === 'qt  ';
  const isWebM = header.length >= 8 && header.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
    && header.includes(Buffer.from('webm'));
  if (extension === '.mp4' && (!isIsoMedia || isQuickTime)
    || extension === '.mov' && !isQuickTime
    || extension === '.webm' && !isWebM) {
    throw new Error('O conteúdo do arquivo não corresponde a um vídeo MP4, WebM ou MOV válido.');
  }
  return { extension, mime };
}

module.exports = {
  maximumVideoSize, videoTypes, getVideoStorageDirectory, getUploadedVideoName, validateVideoFile
};
