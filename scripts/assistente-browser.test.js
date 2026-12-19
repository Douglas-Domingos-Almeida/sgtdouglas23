import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const project = new URL('../', import.meta.url);
const photoPath = new URL('../examples/assets/editorial-video/bill-collins.jpg', import.meta.url);
const base = 'http://127.0.0.1:4178';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function wait(check, timeout = 12000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try { const result = await check(); if (result) return result; } catch (error) { last = error; }
    await delay(75);
  }
  throw last || new Error('Tempo limite aguardando o navegador.');
}

function chromePath() {
  return [process.env.CHROME_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/opt/chromium/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((path) => path && existsSync(path));
}

class CDP {
  constructor(url) {
    this.socket = new WebSocket(url);
    this.sequence = 0;
    this.pending = new Map();
    this.events = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true });
      this.socket.addEventListener('error', reject, { once: true });
    });
    this.socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (message.id) {
        const request = this.pending.get(message.id);
        if (!request) return;
        this.pending.delete(message.id);
        if (message.error) request.reject(new Error(message.error.message));
        else request.resolve(message.result);
      } else this.events.get(message.method)?.(message.params);
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const value = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (value.exceptionDetails) throw new Error(value.exceptionDetails.exception?.description || value.exceptionDetails.text);
    return value.result.value;
  }
  close() { this.socket.close(); }
}

function jpegOrientation(bytes, orientation) {
  const data = Buffer.alloc(38);
  data[0] = 0xff; data[1] = 0xe1; data.writeUInt16BE(36, 2);
  data.write('Exif\0\0', 4, 'ascii');
  data.write('MM', 10, 'ascii');
  data.writeUInt16BE(42, 12);
  data.writeUInt32BE(8, 14);
  data.writeUInt16BE(1, 18);
  data.writeUInt16BE(0x0112, 20);
  data.writeUInt16BE(3, 22);
  data.writeUInt32BE(1, 24);
  data.writeUInt16BE(orientation, 28);
  return Buffer.concat([bytes.subarray(0, 2), data, bytes.subarray(2)]);
}

test('fotografias reais, prévia efetiva, orientação, avatar e sessão no Chrome', { timeout: 90000 }, async (t) => {
  const chrome = chromePath();
  if (!chrome) return t.skip('Chrome/Chromium não encontrado.');
  const temporary = await mkdtemp(join(tmpdir(), 'uca-photo-browser-'));
  const profile = join(temporary, 'profile');
  const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '4178', '--strictPort'], { cwd: project, stdio: 'ignore' });
  const browser = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--disable-background-networking', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  let cdp;
  t.after(async () => {
    cdp?.close();
    if (browser.exitCode === null) browser.kill();
    if (vite.exitCode === null) vite.kill();
    await delay(250);
    await rm(temporary, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  });
  await wait(async () => (await fetch(base)).ok);
  const port = await wait(async () => Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]));
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  cdp = new CDP(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('DOM.enable');
  await cdp.send('Network.enable');
  const requests = [];
  cdp.events.set('Network.requestWillBeSent', ({ request }) => requests.push(request));
  const runtimeErrors = [];
  cdp.events.set('Runtime.exceptionThrown', ({ exceptionDetails }) => runtimeErrors.push(exceptionDetails.text));
  await cdp.send('Page.navigate', { url: base });
  await wait(() => cdp.eval(`Boolean(document.querySelector('.uca-chat__launcher'))`));
  const button = (text) => cdp.eval(`Array.from(document.querySelectorAll('.uca-chat button')).find((button) => button.textContent.trim() === ${JSON.stringify(text)} || button.textContent.trim().startsWith(${JSON.stringify(text)}))?.click()`);
  const click = (selector) => cdp.eval(`document.querySelector(${JSON.stringify(selector)})?.click()`);
  const text = (selector) => cdp.eval(`document.querySelector(${JSON.stringify(selector)})?.textContent.trim()`);
  const open = async () => {
    await click('.uca-chat__launcher');
    await wait(() => cdp.eval(`Boolean(document.querySelector('#uca-chat-name'))`));
    await cdp.eval(`(() => { const input = document.querySelector('#uca-chat-name'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Pessoa de Teste'); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await button('Adicionar foto de perfil');
    await wait(() => cdp.eval(`Boolean(document.querySelector('input[aria-label="Selecionar imagem do dispositivo"]'))`));
  };
  const ready = () => wait(() => cdp.eval(`(() => { const image = document.querySelector('.uca-chat__preview img'); const confirm = document.querySelector('.uca-chat__confirm'); return image?.complete && image.naturalWidth > 0 && confirm && !confirm.disabled; })()`));
  const file = async (name, bytes) => {
    const path = join(temporary, name);
    await writeFile(path, bytes);
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[aria-label="Selecionar imagem do dispositivo"]' });
    await cdp.send('DOM.setFileInputFiles', { nodeId, files: [path] });
  };
  const reset = async () => {
    await cdp.send('Page.reload');
    await wait(() => cdp.eval(`Boolean(document.querySelector('.uca-chat__launcher'))`));
    await open();
  };
  const assertViewport = async (width) => {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: width === 360 ? 800 : 900, deviceScaleFactor: 1, mobile: width === 360 });
    const result = await cdp.eval(`(() => { const panel = document.querySelector('.uca-chat').getBoundingClientRect(); return { left: panel.left, right: panel.right, width: innerWidth, scroll: document.querySelector('.uca-chat__body').scrollWidth, client: document.querySelector('.uca-chat__body').clientWidth }; })()`);
    assert.ok(result.left >= 0 && result.right <= result.width + 1);
    assert.ok(result.scroll <= result.client + 1);
  };

  await open();
  await cdp.eval(`Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')) } })`);
  await button('Abrir câmera');
  await wait(() => cdp.eval(`document.querySelector('.uca-chat__error')?.textContent.includes('Permissão da câmera negada')`));
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__photo-actions button:nth-child(2)').disabled`), false);
  const original = await readFile(photoPath);
  await file('real.jpg', original);
  await ready();
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__preview img').naturalWidth`), 640);
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__preview img').naturalHeight`), 360);
  assert.equal(await text('.uca-chat__preview [role=status]'), 'Confira sua foto antes de confirmar.');
  await button('Confirmar fotografia');
  await cdp.eval(`(() => { const input = document.querySelector('#uca-chat-message'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, 'Fotografia real'); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await click('.uca-chat__send');
  await wait(() => cdp.eval(`Boolean(document.querySelector('.uca-chat__avatar--visitor img')?.naturalWidth)`));
  const avatar = await cdp.eval(`(() => { const image = document.querySelector('.uca-chat__avatar--visitor img'); const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight; const context = canvas.getContext('2d'); context.drawImage(image, 0, 0); const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data; const values = new Set(); for (let i = 0; i < pixels.length; i += 400) values.add(pixels[i] + ',' + pixels[i + 1] + ',' + pixels[i + 2]); return { width: image.naturalWidth, colors: values.size, source: image.src }; })()`);
  assert.equal(avatar.width, 640);
  assert.ok(avatar.colors > 30);
  assert.match(avatar.source, /^data:image\/jpeg;base64,/);
  await click('.uca-chat__header-button[aria-label="Fechar Assistente UCA"]');
  await click('.uca-chat__launcher');
  await wait(() => cdp.eval(`Boolean(document.querySelector('.uca-chat__avatar--visitor img')?.naturalWidth)`));
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__avatar--visitor img').src`), avatar.source);
  assert.equal(await text('.uca-chat__visitor-message'), 'Fotografia real');

  await reset();
  const fixture = await cdp.eval(`(async () => { const image = new Image(); image.src = ${JSON.stringify(`data:image/jpeg;base64,${original.toString('base64')}`)}; await image.decode(); const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 100; const context = canvas.getContext('2d'); context.drawImage(image, 0, 0, 160, 100); for (const [color, x, y] of [['#ff0000',0,0],['#00ff00',142,0],['#0000ff',0,82],['#ffff00',142,82]]) { context.fillStyle = color; context.fillRect(x,y,18,18); } return { jpeg: canvas.toDataURL('image/jpeg', .95), png: canvas.toDataURL('image/png'), webp: canvas.toDataURL('image/webp', .9) }; })()`);
  const toBytes = (data) => Buffer.from(data.split(',')[1], 'base64');
  const sample = () => cdp.eval(`(() => { const image = document.querySelector('.uca-chat__preview img'); const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight; const context = canvas.getContext('2d'); context.drawImage(image, 0, 0); const color = (x,y) => Array.from(context.getImageData(x,y,1,1).data).slice(0,3); return { width: canvas.width, height: canvas.height, colors: [color(8,8),color(canvas.width-8,8),color(8,canvas.height-8),color(canvas.width-8,canvas.height-8)] }; })()`);
  const color = (values) => values.map((pixel) => pixel[0] > 160 && pixel[1] > 160 ? 'Y' : pixel[0] > 160 ? 'R' : pixel[1] > 160 ? 'G' : 'B').join('');
  for (const [format, data] of [['png', fixture.png], ['webp', fixture.webp]]) {
    await file(`real.${format}`, toBytes(data));
    await ready();
    assert.equal(await cdp.eval(`document.querySelector('.uca-chat__preview img').naturalWidth`), 160);
    assert.equal(color((await sample()).colors), 'RGBY');
  }
  const orientations = { 1: 'RGBY', 2: 'GRYB', 3: 'YBGR', 4: 'BYRG', 5: 'RBGY', 6: 'BRYG', 7: 'YGBR', 8: 'GYRB' };
  for (const [orientation, expected] of Object.entries(orientations)) {
    await file(`orientation-${orientation}.jpeg`, jpegOrientation(toBytes(fixture.jpeg), Number(orientation)));
    await ready();
    const pixels = await sample();
    assert.equal(color(pixels.colors), expected, `orientação ${orientation}`);
    assert.equal(pixels.width, Number(orientation) >= 5 ? 100 : 160);
    assert.equal(pixels.height, Number(orientation) >= 5 ? 160 : 100);
  }

  await file('large.jpg', Buffer.concat([toBytes(fixture.jpeg), Buffer.alloc(3 * 1024 * 1024)]));
  await ready();
  const large = await cdp.eval(`(() => { const canvas = document.createElement('canvas'); canvas.width = 4032; canvas.height = 3024; const context = canvas.getContext('2d'); context.fillStyle = '#4271a8'; context.fillRect(0,0,4032,3024); return canvas.toDataURL('image/jpeg', .75); })()`);
  await file('phone-like.jpg', toBytes(large));
  await ready();
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__preview img').naturalWidth`), 640);
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__preview img').naturalHeight`), 480);

  for (const width of [360, 768, 1280]) {
    await assertViewport(width);
    await ready();
    const visible = await cdp.eval(`(() => { const p = document.querySelector('.uca-chat__preview img').getBoundingClientRect(); const b = document.querySelector('.uca-chat__body').getBoundingClientRect(); return p.bottom <= b.bottom + 1 && p.top >= b.top - 1; })()`);
    assert.equal(visible, true, `prévia visível em ${width}px`);
  }
  await file('invalid.jpg', Buffer.from('not an image'));
  await wait(() => cdp.eval(`Boolean(document.querySelector('.uca-chat__error'))`));
  assert.match(await text('.uca-chat__error'), /inválida/);
  await file('too-large.jpg', Buffer.alloc(20 * 1024 * 1024 + 1));
  await wait(() => cdp.eval(`document.querySelector('.uca-chat__error')?.textContent.includes('muito grande')`));
  assert.match(await text('.uca-chat__error'), /20 MB/);
  await file('unsupported.pdf', Buffer.from('%PDF'));
  await wait(() => cdp.eval(`document.querySelector('.uca-chat__error')?.textContent.includes('Formato não suportado')`));
  await cdp.eval(`(() => { const original = File.prototype.slice; File.prototype.slice = function (...args) { File.prototype.slice = original; throw new Error('simulated read failure'); }; })()`);
  await file('unreadable.jpg', original);
  await wait(() => cdp.eval(`document.querySelector('.uca-chat__error')?.textContent.includes('Falha na leitura')`));
  await file('corrupt.jpg', Buffer.from([255, 216, 255, 0xc0, 0, 8, 8, 0, 60, 0, 80, 1]));
  await wait(() => cdp.eval(`document.querySelector('.uca-chat__error')?.textContent.includes('Não foi possível abrir')`));
  await file('valid-again.jpg', original);
  await ready();
  assert.equal(await cdp.eval(`Boolean(document.querySelector('.uca-chat__error'))`), false);
  await cdp.eval(`document.querySelector('.uca-chat__preview img').dispatchEvent(new Event('error'))`);
  await wait(() => cdp.eval(`document.querySelector('.uca-chat__error')?.textContent.includes('pré-visualização')`));
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__confirm').disabled`), true);
  await button('Tentar novamente');
  await ready();
  assert.equal(await cdp.eval(`Boolean(document.querySelector('.uca-chat__error'))`), false);
  await button('Cancelar foto');
  assert.equal(await cdp.eval(`Boolean(document.querySelector('.uca-chat__preview'))`), false);
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__confirm').disabled`), true);
  assert.equal(requests.filter((request) => request.method === 'POST' && request.url.startsWith(base)).length, 0);
  assert.deepEqual(runtimeErrors, []);
});
