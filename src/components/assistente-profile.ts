export const maximumPhotoSize = 20 * 1024 * 1024;
export const maximumPhotoSide = 12000;
export const maximumPhotoPixels = 64_000_000;
export const photoDecodeTimeout = 15000;
export const photoAccept = 'image/jpeg,image/jpg,image/png,image/webp,.jpg,.jpeg,.png,.webp';

const formats = ['image/jpeg', 'image/jpg', 'image/pjpeg', 'image/png', 'image/webp'];
const headerSize = 256 * 1024;
const outputSide = 640;
const outputBytes = 400 * 1024;

export type PhotoErrorKind = 'format' | 'size' | 'empty' | 'invalid' | 'read' | 'decode' | 'dimensions' | 'timeout' | 'preview';

const photoMessages: Record<PhotoErrorKind, string> = {
  format: 'Formato não suportado. Escolha uma imagem JPG, JPEG, PNG ou WEBP.',
  size: 'O arquivo é muito grande. Selecione uma imagem de até 20 MB.',
  empty: 'O arquivo está vazio. Escolha outra imagem.',
  invalid: 'Imagem inválida ou corrompida. Escolha outra fotografia.',
  read: 'Falha na leitura do arquivo. Tente novamente ou selecione outra fotografia.',
  decode: 'Não foi possível abrir a imagem. Ela pode estar corrompida ou não ser suportada pelo navegador. Escolha outra fotografia.',
  dimensions: 'A imagem tem dimensões muito grandes para este navegador. Escolha uma versão menor (até 12000 pixels por lado e 64 megapixels).',
  timeout: 'A leitura da imagem demorou demais. Tente novamente ou escolha outra fotografia.',
  preview: 'Falha na pré-visualização. Tente novamente ou selecione outra fotografia.'
};

export class PhotoError extends Error {
  constructor(readonly kind: PhotoErrorKind) {
    super(photoMessages[kind]);
  }
}

export function photoErrorMessage(error: unknown, fallback: PhotoErrorKind = 'preview') {
  return error instanceof PhotoError ? error.message : photoMessages[fallback];
}

export function normalizeVisitorName(value: string) {
  return value.trim().replace(/\s+/gu, ' ');
}

export function visitorNameError(value: string) {
  const name = normalizeVisitorName(value);
  if (!name) return 'Informe seu nome completo para continuar.';
  if (name.length > 100 || /[\u0000-\u001f\u007f]/u.test(name)) return 'Informe um nome completo com até 100 caracteres.';
  if (name.split(' ').length < 2) return 'Informe seu nome completo, com pelo menos nome e sobrenome.';
  return '';
}

export function visitorInitials(name: string) {
  const parts = normalizeVisitorName(name).split(' ').filter(Boolean);
  if (!parts.length) return '';
  return [parts[0], parts.length > 1 ? parts[parts.length - 1] : '']
    .filter(Boolean).map((part) => Array.from(part)[0].toLocaleUpperCase('pt-BR')).join('');
}

export function photoFormat(bytes: Uint8Array) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return 'image/png';
  if (bytes.length >= 12 && [82, 73, 70, 70].every((value, index) => bytes[index] === value)
    && [87, 69, 66, 80].every((value, index) => bytes[index + 8] === value)) return 'image/webp';
  return '';
}

export async function validatePhotoFile(file: File) {
  try {
    if (file.size === 0) throw new PhotoError('empty');
    if (file.size > maximumPhotoSize) throw new PhotoError('size');
    const type = file.type.toLowerCase().split(';')[0];
    if (type && type !== 'application/octet-stream' && type !== 'binary/octet-stream' && !formats.includes(type)) throw new PhotoError('format');
    const bytes = await photoHeader(file);
    const format = photoFormat(bytes);
    if (!format) throw new PhotoError('invalid');
    const dimensions = photoHeaderDimensions(format, bytes);
    if (!dimensions || !validPhotoDimensions(dimensions.width, dimensions.height)) {
      throw new PhotoError(dimensions ? 'dimensions' : 'invalid');
    }
    return '';
  } catch (error) {
    return photoErrorMessage(error, 'read');
  }
}

export function photoDimensions(width: number, height: number) {
  if (!validPhotoDimensions(width, height)) return null;
  const scale = Math.min(1, outputSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function validPhotoDimensions(width: number, height: number) {
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
    && width <= maximumPhotoSide && height <= maximumPhotoSide && width * height <= maximumPhotoPixels;
}

async function photoHeader(file: File) {
  try {
    return new Uint8Array(await file.slice(0, headerSize).arrayBuffer());
  } catch {
    throw new PhotoError('read');
  }
}

const jpegSof = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function u16(bytes: Uint8Array, offset: number, little = false) {
  return little ? bytes[offset] | bytes[offset + 1] << 8 : bytes[offset] << 8 | bytes[offset + 1];
}

function u32(bytes: Uint8Array, offset: number, little = false) {
  return little
    ? (bytes[offset] | bytes[offset + 1] << 8 | bytes[offset + 2] << 16 | bytes[offset + 3] << 24) >>> 0
    : (bytes[offset] << 24 | bytes[offset + 1] << 16 | bytes[offset + 2] << 8 | bytes[offset + 3]) >>> 0;
}

function jpegSegments(bytes: Uint8Array, visit: (marker: number, start: number, end: number) => boolean) {
  let position = 2;
  while (position < bytes.length) {
    if (bytes[position++] !== 0xff) return;
    while (position < bytes.length && bytes[position] === 0xff) position++;
    if (position >= bytes.length) return;
    const marker = bytes[position++];
    if (marker === 0xda || marker === 0xd9) return;
    if (marker === 0x01 || marker >= 0xd0 && marker <= 0xd8) continue;
    if (position + 2 > bytes.length) return;
    const size = u16(bytes, position);
    if (size < 2 || position + size > bytes.length) return;
    if (visit(marker, position + 2, position + size)) return;
    position += size;
  }
}

export function jpegOrientation(bytes: Uint8Array) {
  let result = { orientation: 1, offset: -1, little: false };
  jpegSegments(bytes, (marker, start, end) => {
    if (marker !== 0xe1 || end - start < 14 || bytes[start] !== 0x45 || bytes[start + 1] !== 0x78
      || bytes[start + 2] !== 0x69 || bytes[start + 3] !== 0x66 || bytes[start + 4] !== 0 || bytes[start + 5] !== 0) return false;
    const tiff = start + 6;
    if (tiff + 8 > end) return false;
    const little = bytes[tiff] === 0x49 && bytes[tiff + 1] === 0x49;
    const big = bytes[tiff] === 0x4d && bytes[tiff + 1] === 0x4d;
    if ((!little && !big) || u16(bytes, tiff + 2, little) !== 42) return false;
    const ifd = tiff + u32(bytes, tiff + 4, little);
    if (ifd < tiff + 8 || ifd + 2 > end) return false;
    const entries = u16(bytes, ifd, little);
    for (let index = 0; index < entries && ifd + 2 + index * 12 + 12 <= end; index++) {
      const entry = ifd + 2 + index * 12;
      if (u16(bytes, entry, little) !== 0x0112 || u16(bytes, entry + 2, little) !== 3
        || u32(bytes, entry + 4, little) !== 1) continue;
      const offset = entry + 8;
      const orientation = u16(bytes, offset, little);
      if (orientation >= 1 && orientation <= 8) result = { orientation, offset, little };
      return true;
    }
    return false;
  });
  return result;
}

export function photoHeaderDimensions(format: string, bytes: Uint8Array) {
  if (format === 'image/png' && bytes.length >= 24 && bytes[12] === 73 && bytes[13] === 72
    && bytes[14] === 68 && bytes[15] === 82) return { width: u32(bytes, 16), height: u32(bytes, 20) };
  if (format === 'image/jpeg') {
    let dimensions: { width: number; height: number } | undefined;
    jpegSegments(bytes, (marker, start, end) => {
      if (!jpegSof.has(marker) || end - start < 6) return false;
      dimensions = { width: u16(bytes, start + 3), height: u16(bytes, start + 1) };
      return true;
    });
    return dimensions;
  }
  if (format === 'image/webp' && bytes.length >= 20) {
    const chunk = String.fromCharCode(...bytes.slice(12, 16));
    if (chunk === 'VP8X' && bytes.length >= 30) {
      return { width: 1 + (bytes[24] | bytes[25] << 8 | bytes[26] << 16), height: 1 + (bytes[27] | bytes[28] << 8 | bytes[29] << 16) };
    }
    if (chunk === 'VP8 ' && bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 1 && bytes[25] === 0x2a) {
      return { width: u16(bytes, 26, true) & 0x3fff, height: u16(bytes, 28, true) & 0x3fff };
    }
    if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
      return { width: 1 + ((bytes[21] | bytes[22] << 8) & 0x3fff), height: 1 + ((bytes[22] >> 6 | bytes[23] << 2 | bytes[24] << 10) & 0x3fff) };
    }
  }
  return undefined;
}

export function previewImageState(image: Pick<HTMLImageElement, 'complete' | 'naturalWidth'>) {
  if (!image.complete) return 'loading';
  return image.naturalWidth > 0 ? 'ready' : 'error';
}

export function cameraErrorMessage(error: unknown) {
  const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'Permissão da câmera negada. Autorize o acesso nas configurações ou selecione uma imagem do dispositivo.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return 'Nenhuma câmera disponível foi encontrada. Selecione uma imagem do dispositivo.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Não foi possível abrir a câmera. Ela pode estar em uso; feche o outro aplicativo ou selecione uma imagem.';
  }
  return 'Não foi possível abrir a câmera. Tente novamente ou selecione uma imagem do dispositivo.';
}

export function preparePhoto(source: CanvasImageSource, width: number, height: number, orientation = 1) {
  const dimensions = photoDimensions(width, height);
  if (!dimensions) throw new PhotoError('dimensions');
  const rotated = orientation >= 5 && orientation <= 8;
  const outputWidth = rotated ? dimensions.height : dimensions.width;
  const outputHeight = rotated ? dimensions.width : dimensions.height;
  const canvas = document.createElement('canvas');
  canvas.width = outputWidth;
  canvas.height = outputHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new PhotoError('preview');
  try {
    context.fillStyle = '#fff';
    context.fillRect(0, 0, outputWidth, outputHeight);
    const w = dimensions.width;
    const h = dimensions.height;
    const transforms: Record<number, [number, number, number, number, number, number]> = {
      2: [-1, 0, 0, 1, w, 0], 3: [-1, 0, 0, -1, w, h], 4: [1, 0, 0, -1, 0, h],
      5: [0, 1, 1, 0, 0, 0], 6: [0, 1, -1, 0, h, 0],
      7: [0, -1, -1, 0, h, w], 8: [0, -1, 1, 0, 0, w]
    };
    if (transforms[orientation]) context.setTransform(...transforms[orientation]);
    context.drawImage(source, 0, 0, w, h);
    for (const quality of [0.88, 0.78, 0.68, 0.58, 0.48]) {
      const data = canvas.toDataURL('image/jpeg', quality);
      if (!/^data:image\/(?:jpeg|png);base64,/u.test(data)) throw new PhotoError('preview');
      if (data.length * 0.75 <= outputBytes || quality === 0.48 || !data.startsWith('data:image/jpeg')) return data;
    }
  } catch (error) {
    if (error instanceof PhotoError) throw error;
    throw new PhotoError('preview');
  }
  throw new PhotoError('preview');
}

export async function readPhoto(file: File) {
  const validation = await validatePhotoFile(file);
  if (validation) {
    const kind = (Object.keys(photoMessages) as PhotoErrorKind[]).find((key) => photoMessages[key] === validation);
    if (kind) throw new PhotoError(kind);
    throw new Error(validation);
  }
  const bytes = await photoHeader(file);
  const format = photoFormat(bytes);
  const exif = format === 'image/jpeg' ? jpegOrientation(bytes) : { orientation: 1, offset: -1, little: false };
  let source: Blob = file;
  if (exif.offset >= 0 && exif.orientation !== 1) {
    // Reset only EXIF orientation so the decoder never rotates twice; the canvas applies it once.
    const normalized = new Uint8Array(exif.little ? [1, 0] : [0, 1]);
    source = new Blob([file.slice(0, exif.offset), normalized, file.slice(exif.offset + 2)], { type: format });
  }
  let url: string;
  try {
    url = URL.createObjectURL(source);
  } catch {
    throw new PhotoError('read');
  }
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new PhotoError('timeout')), photoDecodeTimeout);
      image.onload = () => { clearTimeout(timer); resolve(); };
      image.onerror = () => { clearTimeout(timer); reject(new PhotoError('decode')); };
      image.src = url;
    });
    return preparePhoto(image, image.naturalWidth, image.naturalHeight, exif.orientation);
  } finally {
    URL.revokeObjectURL(url);
  }
}
