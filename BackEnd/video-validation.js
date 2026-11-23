const net = require('node:net');

function validateVideoDetails(input) {
  const { title, description } = input;
  if (typeof title !== 'string' || !title.trim() || title.length > 200
    || typeof description !== 'string' || description.length > 1000) {
    throw new Error('Preencha o título e informe uma descrição válida.');
  }
  return { title: title.trim(), description: description.trim() };
}

function validateVideo(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || Object.keys(input).some((key) => !['title', 'url', 'description'].includes(key))) {
    throw new Error('Os dados do vídeo são inválidos.');
  }
  const details = validateVideoDetails(input);
  const { url } = input;
  if (typeof url !== 'string' || url.length > 2048) {
    throw new Error('Preencha o título e informe uma descrição e um link válidos.');
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Informe um link HTTPS válido do YouTube ou de um arquivo MP4.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password
    || net.isIP(hostname.replace(/^\[|\]$/g, ''))
    || hostname === 'localhost' || hostname.endsWith('.localhost')) {
    throw new Error('Informe um link HTTPS público do YouTube ou de um arquivo MP4.');
  }
  const youtubeHosts = ['youtube.com', 'www.youtube.com', 'm.youtube.com'];
  const youtubeId = youtubeHosts.includes(hostname)
    ? parsed.pathname === '/watch'
      ? parsed.searchParams.get('v')
      : parsed.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})$/)?.[1]
    : hostname === 'youtu.be' ? parsed.pathname.slice(1) : null;
  if (!(youtubeId && /^[a-zA-Z0-9_-]{11}$/.test(youtubeId))
    && !/\.mp4$/i.test(parsed.pathname)) {
    throw new Error('Informe um link do YouTube ou um link direto para um arquivo MP4.');
  }
  return { ...details, url: parsed.href };
}

module.exports = { validateVideo, validateVideoDetails };
