import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const project = fileURLToPath(new URL('../', import.meta.url));
const photoPath = new URL('../examples/assets/editorial-video/bill-collins.jpg', import.meta.url);
const require = createRequire(new URL('../BackEnd/package.json', import.meta.url));
const express = require('express');
const { createChatRouter } = require('./assistente-api.js');
const { createChatService } = require('./assistente-service.js');
const { createDocumentService } = require('./assistente-documentos.js');
let base;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function availablePort() {
  const listener = createNetServer();
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  return port;
}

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

test('fotografias reais, prévia efetiva, orientação, avatar e sessão no Chrome', { timeout: 240000 }, async (t) => {
  const chrome = chromePath();
  if (!chrome) return t.skip('Chrome/Chromium não encontrado.');
  const temporary = await mkdtemp(join(tmpdir(), 'uca-photo-browser-'));
  const profile = join(temporary, 'profile');
  const vite = await createServer({ root: project, server: { host: '127.0.0.1', port: await availablePort(), strictPort: true } });
  await vite.listen();
  base = `http://127.0.0.1:${vite.httpServer.address().port}`;
  const browser = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--disable-background-networking', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  let cdp;
  t.after(async () => {
    cdp?.close();
    if (browser.exitCode === null) browser.kill();
    await vite.close();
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
  await cdp.send('Network.setBlockedURLs', { urls: ['*Videos/*.mp4', '*examples/assets/editorial-video/*.mp4'] });
  const requests = [];
  const requestUrls = new Map();
  cdp.events.set('Network.requestWillBeSent', ({ request, requestId }) => { requests.push(request); requestUrls.set(requestId, request.url); });
  const navigationEvents = [];
  const failedResources = [];
  cdp.events.set('Page.frameNavigated', ({ frame }) => { if (!frame.parentId) navigationEvents.push({ url: frame.url, time: Date.now() }); });
  cdp.events.set('Network.loadingFailed', ({ errorText, type, requestId }) => {
    if (type !== 'Media') failedResources.push({ errorText, type, url: requestUrls.get(requestId) });
  });
  const runtimeErrors = [];
  cdp.events.set('Runtime.exceptionThrown', ({ exceptionDetails }) => runtimeErrors.push(exceptionDetails.exception?.description || exceptionDetails.text));
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const original = window.fetch;
    window.__ucaChat = { calls: [], mode: 'success' };
    window.fetch = (url, options) => {
      if (String(url).endsWith('/api/assistente/chat')) {
        window.__ucaChat.calls.push({ url, body: JSON.parse(options.body) });
        const mode = window.__ucaChat.mode;
        if (mode === 'document') return original(window.__ucaChat.documentEndpoint, options);
        if (mode === 'scenario') {
          const scenario = window.__ucaChat.scenario;
          return new Promise((resolve) => setTimeout(() => resolve(new Response(JSON.stringify(scenario.body), { status: scenario.status, headers: { 'Content-Type': 'application/json' } })), 120));
        }
        if (mode === 'pending') return new Promise(() => {});
        if (mode === 'error') return Promise.resolve(new Response(JSON.stringify({ message: 'Serviço temporariamente indisponível.' }), { status: 503, headers: { 'Content-Type': 'application/json' } }));
        return Promise.resolve(new Response(JSON.stringify({ message: 'Resposta de teste da UCA' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      return original(url, options);
    };
  })()` });
  await cdp.send('Page.navigate', { url: base });
  try {
    await wait(() => cdp.eval(`Boolean(document.querySelector('.uca-chat__launcher'))`), 90000);
  } catch (error) {
    const state = await cdp.eval(`({ url: location.href, state: document.readyState, root: document.querySelector('#uca-assistente')?.innerHTML.slice(0, 150), resources: performance.getEntriesByType('resource').filter((item) => item.name.includes('assistente') || item.name.includes('react')).map((item) => ({ name: item.name, duration: item.duration })) })`).catch((failure) => String(failure));
    throw new Error(`Abertura inicial: ${error.message}; estado=${JSON.stringify(state)}; navegações=${JSON.stringify(navigationEvents)}; falhas=${JSON.stringify(failedResources)}; erros=${JSON.stringify(runtimeErrors)}`);
  }
  const button = (text) => cdp.eval(`Array.from(document.querySelectorAll('.uca-chat button')).find((button) => button.textContent.trim() === ${JSON.stringify(text)} || button.textContent.trim().startsWith(${JSON.stringify(text)}))?.click()`);
  const click = (selector) => cdp.eval(`document.querySelector(${JSON.stringify(selector)})?.click()`);
  const text = (selector) => cdp.eval(`document.querySelector(${JSON.stringify(selector)})?.textContent.trim()`);
  const setName = (name) => cdp.eval(`(() => { const input = document.querySelector('#uca-chat-name'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(name)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const setMessage = (message) => cdp.eval(`(() => { const input = document.querySelector('#uca-chat-message'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, ${JSON.stringify(message)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  let reload = 0;
  let marker = '';
  const resetPage = async (refresh = false) => {
    const origin = refresh ? await cdp.eval('performance.timeOrigin') : null;
    if (!refresh) marker = `reset=${++reload}`;
    if (refresh) await cdp.send('Page.reload', { ignoreCache: true });
    else await cdp.send('Page.navigate', { url: `${base}/?${marker}` });
    try {
      await wait(() => cdp.eval(`location.search === ${JSON.stringify(marker ? `?${marker}` : '')} && ${refresh ? `performance.timeOrigin !== ${origin} && ` : ''}Boolean(document.querySelector('.uca-chat__launcher'))`), 30000);
    } catch (error) {
      const state = await cdp.eval(`({ url: location.href, state: document.readyState, origin: performance.timeOrigin, launcher: Boolean(document.querySelector('.uca-chat__launcher')), root: document.querySelector('#uca-assistente')?.innerHTML.slice(0, 150), resources: performance.getEntriesByType('resource').filter((item) => item.name.includes('assistente') || item.name.includes('react')).map((item) => ({ name: item.name, duration: item.duration })) })`).catch((failure) => String(failure));
      throw new Error(`Navegação ${refresh ? 'recarregar' : marker}: ${error.message}; estado=${JSON.stringify(state)}; navegações=${JSON.stringify(navigationEvents.slice(-4))}; falhas=${JSON.stringify(failedResources.slice(-10))}; erros=${JSON.stringify(runtimeErrors)}`);
    }
  };
  const open = async () => {
    await click('.uca-chat__launcher');
    await wait(() => cdp.eval(`Boolean(document.querySelector('#uca-chat-name'))`));
    await setName('Pessoa de Teste');
    await button('Adicionar foto');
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
    await resetPage();
    await open();
  };
  const assertViewport = async (width, height) => {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width === 360 });
    const result = await cdp.eval(`(() => { const panel = document.querySelector('.uca-chat').getBoundingClientRect(); const body = document.querySelector('.uca-chat__body'); return { left: panel.left, right: panel.right, top: panel.top, bottom: panel.bottom, width: innerWidth, height: innerHeight, scroll: body.scrollWidth, client: body.clientWidth }; })()`);
    assert.ok(result.left >= 0 && result.right <= result.width + 1);
    assert.ok(result.top >= 0 && result.bottom <= result.height + 1);
    assert.ok(result.scroll <= result.client + 1);
  };
  const assertVisual = async (width, height) => {
    const result = await cdp.eval(`(() => {
      const logo = document.querySelector('.uca-chat__brand-icon img'), title = document.querySelector('.uca-chat__heading h2');
      const status = document.querySelector('.uca-chat__status'), close = document.querySelector('[aria-label="Fechar Assistente UCA"]');
      const primary = document.querySelector('.uca-chat__choice--photo'), secondary = document.querySelector('.uca-chat__choice--skip');
      const notice = document.querySelector('.uca-chat__notice');
      const style = (element) => { const value = getComputedStyle(element); return { color: value.color, background: value.backgroundColor, border: value.borderColor, icon: getComputedStyle(element.querySelector('svg')).color }; };
      const rect = (element) => element.getBoundingClientRect();
      return { logo: rect(logo).width, title: rect(title).width, titleSize: parseFloat(getComputedStyle(title).fontSize), titleFits: title.scrollWidth <= title.clientWidth && rect(title).height <= parseFloat(getComputedStyle(title).lineHeight) + 1, gap: rect(title).left - rect(logo).right, status: status.textContent.trim(), close: close.getBoundingClientRect().width, primary: style(primary), secondary: style(secondary), notice: getComputedStyle(notice, '::before').width };
    })()`);
    assert.ok(result.logo >= (height <= 520 ? 44 : width <= 480 ? 46 : 54), `${width}×${height}: escudo`);
    assert.ok(result.titleSize >= (width <= 480 || height <= 520 ? 19 : 22), `${width}×${height}: título`);
    assert.ok(result.titleFits && result.gap >= 9, `${width}×${height}: título e escudo precisam de espaço`);
    assert.equal(result.status, 'Assistente virtual');
    assert.ok(result.close >= 44);
    assert.deepEqual(result.primary, { color: 'rgb(255, 255, 255)', background: 'rgb(122, 16, 43)', border: 'rgb(122, 16, 43)', icon: 'rgb(255, 255, 255)' });
    assert.deepEqual(result.secondary, { color: 'rgb(48, 39, 43)', background: 'rgb(255, 255, 255)', border: 'rgb(139, 129, 134)', icon: 'rgb(48, 39, 43)' });
    assert.equal(result.notice, '4px');
  };
  const assertPreview = async (width, height) => {
    await ready();
    let observation;
    const result = await wait(async () => {
      observation = await cdp.eval(`(() => {
      const body = document.querySelector('.uca-chat__body');
      const group = document.querySelector('.uca-chat__preview');
      const image = group.querySelector('img');
      const cancel = group.querySelector('button');
      const confirm = group.querySelector('.uca-chat__confirm');
      const header = document.querySelector('.uca-chat__header');
      const close = document.querySelector('[aria-label="Fechar Assistente UCA"]');
      const start = document.querySelector('.uca-chat__start');
      const footer = document.querySelector('.uca-chat__identification-footer');
      const bounds = (element) => { const rect = element.getBoundingClientRect(); return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right, width: rect.width, height: rect.height }; };
      const b = bounds(body), p = bounds(image), c = bounds(cancel), f = bounds(confirm), h = bounds(header), s = bounds(start);
      const inside = (item, parent) => item.top >= parent.top - 1 && item.bottom <= parent.bottom + 1;
      return { b, p, c, f, h, s, image: [image.naturalWidth, image.naturalHeight], fit: getComputedStyle(image).objectFit, overflow: getComputedStyle(body).overflowY, scroll: body.scrollHeight > body.clientHeight, scrollTop: body.scrollTop, group: inside(bounds(group), b), controls: inside(c, b) && inside(f, b), header: inside(bounds(close), h), footer: inside(s, bounds(footer)), overlap: c.right <= f.left + 1 && c.bottom <= f.bottom + 1, labels: [cancel, confirm].every((element) => element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight), hit: [cancel, confirm].every((element) => { const box = bounds(element); return element.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)); }) };
    })()`);
      return observation.group && observation.controls && observation.header && observation.footer && observation.hit ? observation : false;
    }, 5000).catch((error) => { throw new Error(`${width}×${height}: ${error.message}; ${JSON.stringify(observation)}`); });
    assert.ok(result.p.width >= 190 && result.p.height >= 135, `${width}×${height}: imagem muito pequena (${result.p.width}×${result.p.height})`);
    assert.equal(result.fit, 'contain');
    assert.equal(result.overflow, 'auto');
    assert.ok(result.scroll, `${width}×${height}: a área de conteúdo deve rolar`);
    assert.ok(result.overlap);
    assert.ok(result.f.width > result.c.width && result.labels, `${width}×${height}: textos dos controles de fotografia`);
    assert.ok(result.image[0] > 0 && result.image[1] > 0);
    return result;
  };

  await click('.uca-chat__launcher');
  await wait(() => cdp.eval(`Boolean(document.querySelector('#uca-chat-name'))`));
  assert.equal(await text('.uca-chat__identification h3'), 'Olá! Seja bem-vindo!');
  assert.equal(await cdp.eval(`Boolean(document.querySelector('.uca-chat__composer'))`), false);
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__status').textContent.trim()`), 'Assistente virtual');
  assert.match(await text('.uca-chat__notice'), /inteligência artificial/i);
  await button('Começar conversa');
  assert.match(await text('#uca-chat-name-error'), /nome completo/);
  await setName('Douglas');
  await button('Começar conversa');
  assert.match(await text('#uca-chat-name-error'), /nome e sobrenome/);
  await setName('  Douglas   da Silva  ');
  await button('Continuar sem foto');
  assert.equal(await cdp.eval(`document.querySelectorAll('.uca-chat__choice')[1].getAttribute('aria-pressed')`), 'true');
  await button('Começar conversa');
  await wait(() => cdp.eval(`Boolean(document.querySelector('#uca-chat-message'))`));
  assert.equal(await text('.uca-chat__welcome h3'), 'Olá, Douglas!');
  assert.equal(await text('.uca-chat__welcome p'), 'Sou o Assistente UCA. Como posso ajudar você hoje?');
  assert.deepEqual(await cdp.eval(`Array.from(document.querySelectorAll('.uca-chat__topics li span'), (item) => item.textContent)`), [
    'Resultados de competições', 'Calendário de eventos', 'Atletas e associações', 'Informações da UCA', 'Outras dúvidas sobre o atletismo master'
  ]);
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__send').disabled`), true);
  assert.match(await text('.uca-chat__notice'), /não informe dados pessoais/i);
  await setMessage('  ');
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__send').disabled`), true);
  await setMessage('Pergunta por Enter');
  await cdp.eval(`document.querySelector('#uca-chat-message').focus()`);
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await wait(() => cdp.eval(`document.querySelectorAll('.uca-chat__visitor-message').length === 1`));
  assert.equal(await text('.uca-chat__visitor-message'), 'Pergunta por Enter');
  assert.equal(await text('.uca-chat__message--visitor .uca-chat__message-name'), 'Douglas da Silva');
  assert.equal(await text('.uca-chat__avatar--visitor'), 'DS');
  await wait(() => cdp.eval(`document.querySelector('.uca-chat__assistant-message')?.textContent === 'Resposta de teste da UCA'`));
  assert.equal(await text('.uca-chat__assistant-message'), 'Resposta de teste da UCA');
  assert.deepEqual(await cdp.eval(`window.__ucaChat.calls[0].body`), { message: 'Pergunta por Enter', history: [] });
  await cdp.eval(`window.__ucaChat.mode = 'pending'`);
  await setMessage('Segunda pergunta');
  await click('.uca-chat__send');
  await wait(() => cdp.eval(`Boolean(document.querySelector('.uca-chat__messages [role=status]'))`));
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__send').disabled`), true);
  await resetPage();
  await click('.uca-chat__launcher');
  await setName('Pessoa de Teste');
  await button('Começar conversa');
  await cdp.eval(`window.__ucaChat.mode = 'error'`);
  await setMessage('Pergunta com erro');
  await click('.uca-chat__send');
  await wait(() => cdp.eval(`Boolean(document.querySelector('.uca-chat__chat-error [role=alert]'))`));
  assert.match(await text('.uca-chat__chat-error [role=alert]'), /temporariamente indisponível/);
  await cdp.eval(`window.__ucaChat.mode = 'success'`);
  await button('Tentar novamente');
  await wait(() => cdp.eval(`document.querySelector('.uca-chat__assistant-message')?.textContent === 'Resposta de teste da UCA'`));
  assert.equal(await cdp.eval(`window.__ucaChat.calls.length`), 2);
  assert.equal(await cdp.eval(`document.querySelectorAll('.uca-chat__visitor-message').length`), 1);
  assert.deepEqual(await cdp.eval(`window.__ucaChat.calls[1].body`), { message: 'Pergunta com erro', history: [] });
  await setMessage('Terceira pergunta');
  await click('.uca-chat__send');
  await wait(() => cdp.eval(`window.__ucaChat.calls.length === 3`));
  assert.deepEqual(await cdp.eval(`window.__ucaChat.calls[2].body.history`), [
    { role: 'user', content: 'Pergunta com erro' }, { role: 'assistant', content: 'Resposta de teste da UCA' }
  ]);
  await resetPage();
  await click('.uca-chat__launcher');
  await setName('Douglas da Silva');
  await button('Começar conversa');
  await setMessage('Pergunta por Enter');
  await click('.uca-chat__send');
  await wait(() => cdp.eval(`document.querySelector('.uca-chat__assistant-message')?.textContent === 'Resposta de teste da UCA'`));
  await setMessage('Linha um');
  await cdp.eval(`document.querySelector('#uca-chat-message').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true }))`);
  assert.equal(await cdp.eval(`document.querySelectorAll('.uca-chat__visitor-message').length`), 1);
  await cdp.eval(`document.querySelector('#uca-chat-message').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }))`);
  assert.equal(await cdp.eval(`document.querySelectorAll('.uca-chat__visitor-message').length`), 1);
  await click('.uca-chat__header-button[aria-label="Fechar Assistente UCA"]');
  await click('.uca-chat__launcher');
  assert.equal(await text('.uca-chat__visitor-message'), 'Pergunta por Enter');
  assert.equal(await text('.uca-chat__welcome h3'), 'Olá, Douglas!');
  assert.equal(await cdp.eval(`document.activeElement.id`), 'uca-chat-message');
  await cdp.eval(`window.__ucaChat.scenario = { status: 200, body: { message: 'Ranking encontrado.\\nConsultar Ranking Brasil: https://atletismomasters.com.br/ranking-brasil/?melhor-marca=1&genero=M&categoria=M55&prova=Salto+em+Dist%C3%A2ncia&ano=2026' } }; window.__ucaChat.mode = 'scenario'`);
  await setMessage('Ranking de Douglas');
  await click('.uca-chat__send');
  await wait(() => cdp.eval(`Boolean(document.querySelector('.uca-chat__ranking-link'))`));
  assert.equal(await text('.uca-chat__ranking-link'), 'Consultar Ranking Brasil');
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__ranking-link').getAttribute('target')`), '_blank');
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__ranking-link').getAttribute('rel')`), 'noopener noreferrer');
  assert.equal(await cdp.eval(`new URL(document.querySelector('.uca-chat__ranking-link').href).searchParams.get('ano')`), '2026');
  await cdp.eval(`document.querySelector('.uca-chat__ranking-link').focus()`);
  assert.equal(await cdp.eval(`document.activeElement.className`), 'uca-chat__ranking-link');
  const publicLinks = [
    'https://atletismomasters.com.br/ranking-brasil/resultados-historicos/',
    'https://atletismomasters.com.br/ranking-brasil/historico-do-atleta/?atleta=Jo%C3%A3o+D%27%C3%81vila&melhor-marca=1',
    'https://atletismomasters.com.br/ranking-brasil/historico-do-atleta/?atleta=Douglas+Domingos+de+Almeida&melhor-marca=0'
  ];
  const publicMessage = publicLinks.map((url) => `Consultar Ranking Brasil: ${url}`).join('\n')
    + '\nConsultar Ranking Brasil: https://evil.example/ranking-brasil/'
    + '\nConsultar Ranking Brasil: https://atletismomasters.com.br/ranking-brasil/historico-do-atleta/?atleta=Joao&melhor-marca=2';
  await cdp.eval(`window.__ucaChat.scenario = { status: 200, body: { message: ${JSON.stringify(publicMessage)} } }; window.__ucaChat.mode = 'scenario'`);
  await setMessage('Links públicos');
  await click('.uca-chat__send');
  await wait(() => cdp.eval(`Array.from(document.querySelectorAll('.uca-chat__assistant-message')).at(-1)?.querySelectorAll('a').length === 3`));
  assert.deepEqual(await cdp.eval(`Array.from(Array.from(document.querySelectorAll('.uca-chat__assistant-message')).at(-1).querySelectorAll('a')).map((entry) => [entry.textContent, entry.getAttribute('href'), entry.target, entry.rel])`),
    publicLinks.map((url, index) => [['Consultar Resultados Históricos', 'Consultar Histórico do Atleta', 'Consultar Histórico do Atleta'][index], url, '_blank', 'noopener noreferrer']));
  assert.equal(await cdp.eval(`new URL(Array.from(document.querySelectorAll('.uca-chat__assistant-message')).at(-1).querySelectorAll('a')[1].href).searchParams.get('atleta')`), "João D'Ávila");
  assert.match(await cdp.eval(`Array.from(document.querySelectorAll('.uca-chat__assistant-message')).at(-1).textContent`), /evil\.example/);
  await cdp.eval(`Array.from(document.querySelectorAll('.uca-chat__assistant-message')).at(-1).querySelector('a').focus()`);
  assert.equal(await cdp.eval(`document.activeElement.textContent`), 'Consultar Resultados Históricos');
  for (const [width, height] of [[360, 640], [768, 1024], [1280, 720]]) {
    await assertViewport(width, height);
    assert.equal(await cdp.eval(`Array.from(Array.from(document.querySelectorAll('.uca-chat__assistant-message')).at(-1).querySelectorAll('a')).every((entry) => entry.scrollWidth <= entry.clientWidth + 1)`), true);
  }
  await cdp.eval(`window.__ucaChat.mode = 'success'`);
  await resetPage();
  await click('.uca-chat__launcher');
  await wait(() => cdp.eval(`Boolean(document.querySelector('#uca-chat-name'))`));
  await setName('Sem Foto');
  await button('Começar conversa');
  await wait(() => cdp.eval(`Boolean(document.querySelector('#uca-chat-message'))`));
  assert.equal(await text('.uca-chat__welcome h3'), 'Olá, Sem!');
  await resetPage();

  await click('.uca-chat__launcher');
  await setName('Douglas da Silva');
  await button('Começar conversa');
  const sportsMessage = 'Melhores resultados — Douglas Domingos de Almeida — Salto em Distância\n\nMelhor marca histórica — Salto em Distância: 6,16 m\nCategoria: M35\n- Competição: Troféu Brasil\n- Posição: 1º lugar\n- Vento: +0,3 m/s\n\nMelhor marca na categoria M55 — Salto em Distância: 4,61 m\nCategoria: M55\n- Competição: Brazil Master Games\n- Posição: 1º lugar\n\nResumo dos desempenhos\nA melhor marca histórica recuperada é de 6,16 m.\n\nFonte: https://atletismomasters.com.br/wp-json/atletismo-rankings/v1/ (consulta: 30/12/2026, 12:11, horário de Brasília; tempo real).';
  await cdp.eval(`window.__ucaChat.scenario = { status: 200, body: { message: ${JSON.stringify(sportsMessage)} } }; window.__ucaChat.mode = 'scenario'`);
  await setMessage('quais os melhores resultados na prova de salto em distancia de Douglas Domingos de Almeida');
  await click('.uca-chat__send');
  await wait(() => cdp.eval(`Boolean(document.querySelector('.uca-chat__result-title'))`));
  assert.equal(await text('.uca-chat__result-title'), 'Melhores resultados — Douglas Domingos de Almeida — Salto em Distância');
  assert.deepEqual(await cdp.eval(`Array.from(document.querySelectorAll('.uca-chat__result-mark')).map((entry) => entry.textContent)`), ['6,16 m', '4,61 m']);
  assert.deepEqual(await cdp.eval(`Array.from(document.querySelectorAll('.uca-chat__result-details li')).map((entry) => entry.textContent)`), ['Competição: Troféu Brasil', 'Posição: 1º lugar', 'Vento: +0,3 m/s', 'Competição: Brazil Master Games', 'Posição: 1º lugar']);
  assert.equal(await text('.uca-chat__result-summary'), 'Resumo dos desempenhos');
  assert.deepEqual(await cdp.eval(`Array.from(document.querySelectorAll('.uca-chat__result-section')).map((entry) => entry.textContent)`), ['Melhor marca histórica: 6,16 m', 'Melhor marca na categoria M55: 4,61 m']);
  assert.deepEqual(await cdp.eval(`Array.from(document.querySelectorAll('.uca-chat__result-category')).map((entry) => entry.textContent)`), ['Categoria: M35', 'Categoria: M55']);
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__result-summary').nextElementSibling.querySelector('strong').textContent`), '6,16 m');
  assert.equal(await text('.uca-chat__source-link'), 'API oficial de Atletismo Masters');
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__source-link').getAttribute('href')`), 'https://atletismomasters.com.br/wp-json/atletismo-rankings/v1/');
  assert.match(await text('.uca-chat__assistant-message'), /consulta: 30\/12\/2026, 12:11/);
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__result-title').tagName`), 'H4');
  assert.equal(await cdp.eval(`document.querySelector('.uca-chat__result-summary').tagName`), 'H5');
  for (const [width, height] of [[360, 640], [768, 1024], [1280, 720]]) {
    await assertViewport(width, height);
    assert.equal(await cdp.eval(`(() => { const message = document.querySelector('.uca-chat__assistant-message'); return message.scrollWidth <= message.clientWidth + 1 && document.querySelector('.uca-chat__result-mark').getBoundingClientRect().width > 0; })()`), true);
  }
  await cdp.eval(`window.__ucaChat.mode = 'success'`);
  await resetPage();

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
  assert.equal(await cdp.eval(`Boolean(document.querySelector('#uca-chat-message'))`), false);
  assert.match(await text('.uca-chat__preview [role=status]'), /Fotografia confirmada/);
  await button('Começar conversa');
  await wait(() => cdp.eval(`Boolean(document.querySelector('#uca-chat-message'))`));
  await setMessage('Fotografia real');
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

  for (const [width, height] of [[360, 640], [667, 375], [768, 1024], [1280, 720]]) {
    await resetPage();
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width === 360 });
    await open();
    await assertViewport(width, height);
    await assertVisual(width, height);
    await file(`first-${width}.jpg`, original);
    const first = await assertPreview(width, height);
    const firstSource = await cdp.eval(`document.querySelector('.uca-chat__preview img').src`);
    for (const selector of ['.uca-chat__preview-actions button', '.uca-chat__confirm', '.uca-chat__header-button[aria-label="Fechar Assistente UCA"]']) {
      assert.equal(await cdp.eval(`(() => { const button = document.querySelector(${JSON.stringify(selector)}); button.focus(); return document.activeElement === button; })()`), true);
    }
    await button('Cancelar foto');
    assert.equal(await cdp.eval(`Boolean(document.querySelector('.uca-chat__preview'))`), false);
    assert.equal(await cdp.eval(`document.querySelector('.uca-chat__confirm').disabled`), true);
    await file(`second-${width}.jpg`, toBytes(fixture.jpeg));
    const second = await assertPreview(width, height);
    assert.notEqual(await cdp.eval(`document.querySelector('.uca-chat__preview img').src`), firstSource);
    assert.deepEqual(second.image, [160, 100]);
    await button('Confirmar fotografia');
    assert.match(await text('.uca-chat__preview [role=status]'), /Fotografia confirmada/);
    await button('Continuar sem foto');
    assert.equal(await cdp.eval(`Boolean(document.querySelector('.uca-chat__preview'))`), false);
    assert.equal(await cdp.eval(`getComputedStyle(document.querySelector('.uca-chat__choice--skip')).backgroundColor`), 'rgb(255, 255, 255)');
    await button('Começar conversa');
    await wait(() => cdp.eval(`Boolean(document.querySelector('#uca-chat-message'))`));
    assert.equal(await cdp.eval(`(() => { const notice = document.querySelector('#uca-chat-notice'), composer = document.querySelector('.uca-chat__composer'); return notice.getBoundingClientRect().bottom <= composer.getBoundingClientRect().top && getComputedStyle(notice, '::before').width === '4px'; })()`), true);
    await setMessage(`Mensagem ${width}`);
    await click('.uca-chat__send');
    await wait(() => cdp.eval(`Boolean(document.querySelector('.uca-chat__visitor-message'))`));
    assert.equal(await text('.uca-chat__avatar--visitor'), 'PT');
    await click('.uca-chat__header-button[aria-label="Fechar Assistente UCA"]');
    assert.equal(await cdp.eval(`document.activeElement.getAttribute('aria-label')`), 'Abrir Assistente UCA');
    await click('.uca-chat__launcher');
    assert.equal(await text('.uca-chat__visitor-message'), `Mensagem ${width}`);
    assert.equal(await cdp.eval(`document.activeElement.id`), 'uca-chat-message');
    await resetPage(true);
    assert.equal(await cdp.eval(`Boolean(document.querySelector('#uca-chat-message'))`), false);
    await click('.uca-chat__launcher');
    assert.equal(await cdp.eval(`document.querySelector('#uca-chat-name').value`), '');
    assert.equal(await cdp.eval(`Boolean(document.querySelector('.uca-chat__preview'))`), false);
    await click('.uca-chat__header-button[aria-label="Fechar Assistente UCA"]');
    t.diagnostic(`${width}×${height}: prévia ${first.p.width}×${first.p.height}, controles e rolagem; cancelar/trocar/sem foto/conversa/fechar/reabrir/recarregar OK`);
  }

  await resetPage();
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await open();
  await file('resize.jpg', toBytes(large));
  await assertPreview(1280, 720);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 667, height: 375, deviceScaleFactor: 1, mobile: false });
  await assertPreview(667, 375);
  await cdp.eval(`document.querySelector('.athlete-profile__view-shortcut').hidden = false`);
  await wait(() => cdp.eval(`document.querySelector('.uca-chat-widget').classList.contains('uca-chat-widget--profile-shortcut-visible')`));
  await assertViewport(667, 375);
  await assertPreview(667, 375);
  assert.equal(await cdp.eval(`(() => { const chat = document.querySelector('.uca-chat').getBoundingClientRect(); const shortcut = document.querySelector('.athlete-profile__view-shortcut:not([hidden])').getBoundingClientRect(); return chat.right <= shortcut.left; })()`), true);
  await cdp.eval(`document.querySelector('.athlete-profile__view-shortcut').hidden = true`);
  await wait(() => cdp.eval(`!document.querySelector('.uca-chat-widget').classList.contains('uca-chat-widget--profile-shortcut-visible')`));
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 1, mobile: true });
  await assertPreview(360, 640);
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
  await resetPage();
  await cdp.eval(`(() => { const meta = document.createElement('meta'); meta.name = 'uca-public-data'; meta.content = '/dados/'; document.head.append(meta); })()`);
  await click('.uca-chat__launcher');
  await setName('Visitante Público');
  await button('Começar conversa');
  await setMessage('Pergunta no site público');
  await click('.uca-chat__send');
  await wait(() => cdp.eval(`window.__ucaChat.calls.length === 1`));
  assert.equal(await cdp.eval(`window.__ucaChat.calls[0].url`), `${base}/api/assistente/chat`);
  assert.equal(requests.filter((request) => request.method === 'POST' && request.url.startsWith(base)).length, 0);
  assert.deepEqual(runtimeErrors, []);

  const documentApp = express();
  documentApp.use((request, response, next) => {
    response.setHeader('Access-Control-Allow-Origin', base);
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    response.setHeader('Access-Control-Allow-Methods', 'POST');
    if (request.method === 'OPTIONS') return response.sendStatus(204);
    next();
  });
  documentApp.use(createChatRouter({ apiKey: 'browser-mock', webSearch: null, allowedOrigin: () => true,
    client: { models: { generateContent: async () => ({ text: '{"resposta":"Resposta documental de validação."}' }) } } }));
  const documentServer = documentApp.listen(0, '127.0.0.1');
  await once(documentServer, 'listening');
  t.after(() => new Promise((resolve) => documentServer.close(resolve)));
  const documentEndpoint = `http://127.0.0.1:${documentServer.address().port}/api/assistente/chat`;
  await resetPage();
  await click('.uca-chat__launcher');
  await setName('Validação documental');
  await button('Começar conversa');
  await cdp.eval(`window.__ucaChat.mode = 'document'; window.__ucaChat.documentEndpoint = ${JSON.stringify(documentEndpoint)}`);
  const questions = [
    ['Quais são as categorias e faixas etárias oficiais do atletismo Master segundo a CBAt?', /Entidade: CBAt.*Norma 12/],
    ['Quais são os critérios para homologação de recordes brasileiros de atletismo?', /Entidade: CBAt.*Norma 08/],
    ['Quais são os requisitos para homologação de uma competição de atletismo pela CBAt?', /Entidade: CBAt.*Norma 06/],
    ['Quais regras técnicas devem ser observadas em uma competição oficial de atletismo?', /Entidade: CBAt.*Regras de Competição/],
    ['Quais alterações nas regras de competição e técnicas a WMA anunciou para 2026?', /Entidade: WMA.*alterações oficiais/],
    ['Qual é a diferença entre as regras publicadas pela CBAt e as alterações anunciadas pela WMA em 2026?', /Entidade: WMA[\s\S]*Entidade: CBAt/],
    ['Qual é o regulamento próprio da UCA para competições de atletismo Master?', /Não há documento próprio da UCA cadastrado/],
    ['Qual é a versão atualmente vigente das Regras de Competição e Regras Técnicas da CBAt?', /vigência não está confirmada/],
    ['Apresente o regulamento integral da WMA vigente em 2026.', /vigência da edição integral não está confirmada/],
    ['Qual é o procedimento oficial da UCA para homologação de recordes estaduais?', /Recordes estaduais não equivalem a recordes brasileiros/]
  ];
  for (const [index, [question, expected]] of questions.entries()) {
    await setMessage(question);
    await click('.uca-chat__send');
    await wait(() => cdp.eval(`(() => { const messages = document.querySelectorAll('.uca-chat__assistant-message'); return messages.length === ${index + 1} && messages[${index}].textContent !== 'Preparando a resposta…'; })()`));
    const reply = await cdp.eval(`document.querySelectorAll('.uca-chat__assistant-message')[${index}].textContent`);
    assert.match(reply, expected, question);
    if (index < 6 || index === 7 || index === 8) assert.match(reply, /https:\/\/(?:cbat\.org\.br|world-masters-athletics\.org)\//);
  }
  assert.equal(requests.filter((request) => request.method === 'POST' && request.url === documentEndpoint).length, 10);

  await resetPage();
  await click('.uca-chat__launcher');
  await setName('Validação de falhas');
  await button('Começar conversa');
  const failureQuestion = 'Segundo a Norma 08 da CBAt, qual é o prazo para solicitar homologação de um recorde brasileiro?';
  const scenarios = [
    ['disponível', 200, /Resposta documental de validação\.[\s\S]*Entidade: CBAt/, async () => ({ text: '{"resposta":"Resposta documental de validação."}' })],
    ['503', 503, /documentos foram localizados[\s\S]*Entidade: CBAt/, async () => { throw Object.assign(new Error('private-test'), { statusCode: 503 }); }],
    ['429', 429, /limite de requisições ou cota/, async () => { throw Object.assign(new Error('private-test'), { statusCode: 429 }); }],
    ['timeout', 504, /tempo limite/, async () => { throw Object.assign(new Error('private-test'), { name: 'TimeoutError' }); }],
    ['401', 502, /autenticar ou autorizar/, async () => { throw Object.assign(new Error('private-test'), { statusCode: 401 }); }],
    ['403', 502, /autenticar ou autorizar/, async () => { throw Object.assign(new Error('private-test'), { statusCode: 403 }); }],
    ['inválida', 502, /Não foi possível responder agora/, async () => ({ text: '{"resposta":42}' })]
  ];
  for (const [name, status, expected, generateContent] of scenarios) {
    const service = createChatService({ apiKey: 'browser-mock', webSearch: null, allowedOrigin: () => true, documents: createDocumentService(),
      logger: { error() {} }, client: { models: { generateContent } } });
    let payload;
    await service({ origin: 'https://uca.test', address: 'browser', body: { message: failureQuestion } }, (code, body) => { payload = { status: code, body }; });
    assert.equal(payload.status, status, name);
    await cdp.eval(`window.__ucaChat.mode = 'scenario'; window.__ucaChat.scenario = ${JSON.stringify(payload)}`);
    const previousCalls = await cdp.eval('window.__ucaChat.calls.length');
    const previousAnswers = await cdp.eval(`document.querySelectorAll('.uca-chat__assistant-message').length`);
    await setMessage(failureQuestion);
    await click('.uca-chat__send');
    await wait(() => cdp.eval(`Boolean(document.querySelector('.uca-chat__messages [role=status]'))`));
    if (status === 200) {
      await wait(() => cdp.eval(`(() => { const messages = document.querySelectorAll('.uca-chat__assistant-message'); return messages.length === ${previousAnswers + 1} && messages[${previousAnswers}].textContent !== 'Preparando a resposta…'; })()`));
      assert.match(await cdp.eval(`document.querySelectorAll('.uca-chat__assistant-message')[${previousAnswers}].textContent`), expected, name);
      assert.match(await cdp.eval(`document.querySelectorAll('.uca-chat__assistant-message')[${previousAnswers}].textContent`), /https:\/\/sge\.cbat\.org\.br\//);
    } else {
      await wait(() => cdp.eval(`Boolean(document.querySelector('.uca-chat__chat-error [role=alert]'))`));
      assert.match(await text('.uca-chat__chat-error [role=alert]'), expected, name);
      assert.equal(await cdp.eval(`document.querySelectorAll('.uca-chat__assistant-message').length`), previousAnswers);
      assert.equal(await cdp.eval(`Boolean(document.querySelector('.uca-chat__chat-error button'))`), true);
      if (name === '503') assert.match(await text('.uca-chat__chat-error [role=alert]'), /https:\/\/sge\.cbat\.org\.br\//);
      if (name === 'inválida') assert.doesNotMatch(await text('.uca-chat__chat-error [role=alert]'), /Fontes documentais|https:/);
      assert.doesNotMatch(await text('.uca-chat__chat-error [role=alert]'), /private-test|browser-mock|AIza/);
    }
    await wait(() => cdp.eval(`!document.querySelector('.uca-chat__messages [role=status]')`));
    await delay(200);
    assert.equal(await cdp.eval('window.__ucaChat.calls.length'), previousCalls + 1, name);
  }
});
