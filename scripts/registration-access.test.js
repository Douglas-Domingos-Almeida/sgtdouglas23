import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../js/admin-auth.js', import.meta.url), 'utf8');

async function createAuth() {
  let response = { authenticated: false };
  const dialog = {
    open: false,
    dataset: {},
    classList: { remove() {}, toggle() {} },
    setAttribute() {},
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    showModal() { this.open = true; }
  };
  const window = { matchMedia: () => ({ matches: true }), dispatchEvent() {} };
  vm.runInNewContext(source, {
    window,
    document: {
      querySelector: () => null,
      getElementById: (id) => id === 'adminAuthDialog' ? dialog : null
    },
    fetch: async () => {
      if (response instanceof Error) throw response;
      return { ok: true, json: async () => response };
    },
    URL,
    Event,
    console: { error() {} }
  });
  await window.UcaAdminAuth.ready;
  return {
    auth: window.UcaAdminAuth,
    dialog,
    setResponse(value) { response = value; }
  };
}

test('cadastro valida a sessão sem abrir automaticamente a tela de acesso', async () => {
  const { auth, dialog, setResponse } = await createAuth();
  assert.equal(await auth.requireRegistration(), false);
  assert.equal(dialog.open, false);

  setResponse({ authenticated: true, role: 'member', username: 'test', csrfToken: 'test' });
  assert.equal(await auth.requireRegistration(), true);
  assert.equal(dialog.open, false);

  setResponse({ authenticated: false });
  assert.equal(await auth.requireRegistration(), false);
  assert.equal(auth.isAuthenticated(), false);
  assert.equal(dialog.open, false);
});

test('cadastro bloqueia acesso quando a validação da sessão falha', async () => {
  const { auth, dialog, setResponse } = await createAuth();
  setResponse({ authenticated: true, role: 'admin', username: 'test', csrfToken: 'test' });
  assert.equal(await auth.requireRegistration(), true);
  setResponse(new Error('API indisponível'));
  assert.equal(await auth.requireRegistration(), false);
  assert.equal(auth.isAuthenticated(), false);
  assert.equal(dialog.open, false);
});

async function createLoginInteraction({ reducedMotion = true } = {}) {
  const classes = new Set();
  const classList = {
    add: (value) => classes.add(value),
    remove: (value) => classes.delete(value),
    toggle: (value, enabled) => enabled ? classes.add(value) : classes.delete(value),
    contains: (value) => classes.has(value)
  };
  const listeners = {};
  const status = { textContent: '' };
  const styles = new Map();
  const submit = {
    disabled: false,
    dataset: {},
    style: {
      setProperty: (name, value) => styles.set(name, value),
      removeProperty: (name) => styles.delete(name)
    },
    textContent: 'Para Realizar Cadastros - Click Aqui',
    setAttribute() {},
    removeAttribute() {}
  };
  const inputs = {
    username: { value: 'test', focus() {} },
    password: { value: 'password' }
  };
  let submitHandler;
  const form = {
    elements: { namedItem: (name) => inputs[name] },
    querySelector: (selector) => selector === '[role="status"]' ? status
      : selector === '[type="submit"]' ? submit : null,
    addEventListener: (name, handler) => { if (name === 'submit') submitHandler = handler; },
    reset() { inputs.username.value = ''; inputs.password.value = ''; }
  };
  const flipper = { classList, addEventListener() {}, removeEventListener() {} };
  const dialog = {
    open: false,
    dataset: {},
    classList: { add() {}, remove() {} },
    setAttribute() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener(name, handler) { listeners[name] = handler; },
    showModal() { this.open = true; }
  };
  let finishRequest;
  let requests = 0;
  let now = 0;
  let timerId = 0;
  const intervals = new Map();
  const window = {
    matchMedia: () => ({ matches: reducedMotion }),
    dispatchEvent() {},
    performance: { now: () => now },
    setTimeout,
    setInterval(callback) { intervals.set(++timerId, callback); return timerId; },
    clearInterval(id) { intervals.delete(id); }
  };
  vm.runInNewContext(source, {
    window,
    document: {
      querySelector: (selector) => selector === '[data-auth-flipper]' ? flipper : null,
      getElementById: (id) => ({
        adminAuthDialog: dialog, adminAuthForm: form, adminAuthStatus: status
      })[id] || null
    },
    fetch: (url) => {
      if (url.endsWith('/auth/session')) {
        return Promise.resolve({ ok: true, json: async () => ({ authenticated: false }) });
      }
      requests += 1;
      return new Promise((resolve) => { finishRequest = resolve; });
    },
    URL, Event, clearTimeout, console: { error() {} }
  });
  await window.UcaAdminAuth.ready;
  await window.UcaAdminAuth.openRegistrationAccess();
  return {
    dialog, flipper, status, submit,
    send: () => submitHandler({ preventDefault() {} }),
    respond: (ok, data) => finishRequest({ ok, status: ok ? 200 : 401, json: async () => data }),
    requestCount: () => requests,
    advance(ms) {
      now += ms;
      for (const callback of [...intervals.values()]) callback();
    },
    progress: () => styles.get('--auth-progress'),
    close() { dialog.open = false; listeners.close(); }
  };
}

test('autorização só conclui e gira após confirmação, sem submissão duplicada', async () => {
  const login = await createLoginInteraction();
  const pending = login.send();
  await login.send();
  assert.equal(login.requestCount(), 1);
  assert.equal(login.submit.dataset.authProgress, 'pending');
  assert.equal(login.submit.disabled, true);
  assert.equal(login.flipper.classList.contains('is-flipped'), false);

  login.respond(true, { authenticated: true, role: 'member', csrfToken: 'token' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(login.submit.dataset.authProgress, 'pending');
  login.advance(25000);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(login.submit.dataset.authProgress, 'complete');
  assert.match(login.submit.textContent, /100%/);
  assert.equal(login.flipper.classList.contains('is-flipped'), false);
  await pending;
  assert.equal(login.flipper.classList.contains('is-flipped'), true);
  assert.equal(login.submit.disabled, false);
});

test('percentual visual avança em vinte e cinco segundos e aguarda confirmação abaixo de 100%', async () => {
  const login = await createLoginInteraction();
  const pending = login.send();
  assert.equal(login.submit.textContent, '0%');
  login.advance(12500);
  assert.equal(login.submit.textContent, '47%');
  assert.equal(login.progress(), '47%');
  login.advance(12499);
  assert.equal(login.submit.textContent, '94%');
  login.advance(1);
  assert.equal(login.submit.textContent, '95%');
  login.advance(30000);
  assert.equal(login.submit.textContent, '95%');
  assert.equal(login.flipper.classList.contains('is-flipped'), false);
  login.respond(true, { authenticated: true, role: 'member', csrfToken: 'token' });
  await pending;
  assert.equal(login.progress(), undefined);
  assert.equal(login.flipper.classList.contains('is-flipped'), true);
});

test('resposta rápida aguarda 25 segundos antes de concluir e girar', async () => {
  const login = await createLoginInteraction({ reducedMotion: false });
  const pending = login.send();
  login.respond(true, { authenticated: true, role: 'member', csrfToken: 'token' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(login.submit.textContent, '0%');
  login.advance(24999);
  assert.equal(login.submit.textContent, '94%');
  assert.equal(login.flipper.classList.contains('is-flipped'), false);
  login.advance(1);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(login.submit.textContent, '95%');
  login.advance(175);
  assert.equal(login.submit.textContent, '97%');
  assert.equal(login.flipper.classList.contains('is-flipped'), false);
  login.advance(175);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(login.submit.textContent, '100% · Concluído');
  await pending;
  assert.equal(login.flipper.classList.contains('is-flipped'), true);
});

test('fechar durante a conclusão visual cancela o giro', async () => {
  const login = await createLoginInteraction({ reducedMotion: false });
  const pending = login.send();
  login.respond(true, { authenticated: true, role: 'member', csrfToken: 'token' });
  await new Promise((resolve) => setImmediate(resolve));
  login.advance(25000);
  await new Promise((resolve) => setImmediate(resolve));
  login.advance(100);
  login.close();
  await pending;
  assert.equal(login.flipper.classList.contains('is-flipped'), false);
  assert.equal(login.submit.disabled, false);
});

test('erro de autorização restaura o botão e permite nova tentativa', async () => {
  const login = await createLoginInteraction();
  const pending = login.send();
  login.respond(false, { message: 'Usuário ou senha incorretos.' });
  await pending;
  assert.equal(login.status.textContent, 'Usuário ou senha incorretos.');
  assert.equal(login.submit.textContent, 'Para Realizar Cadastros - Click Aqui');
  assert.equal(login.submit.disabled, false);
  assert.equal(login.flipper.classList.contains('is-flipped'), false);
  const retry = login.send();
  assert.equal(login.requestCount(), 2);
  login.respond(false, { message: 'Tente novamente.' });
  await retry;
});

test('resposta após fechamento não executa giro', async () => {
  const login = await createLoginInteraction();
  const pending = login.send();
  login.close();
  login.respond(true, { authenticated: true, role: 'member', csrfToken: 'token' });
  await pending;
  assert.equal(login.flipper.classList.contains('is-flipped'), false);
  assert.equal(login.submit.disabled, false);
});

test('fechamento durante os 25 segundos interrompe a espera sem giro', async () => {
  const login = await createLoginInteraction();
  const pending = login.send();
  login.respond(true, { authenticated: true, role: 'member', csrfToken: 'token' });
  await new Promise((resolve) => setImmediate(resolve));
  login.advance(10000);
  login.close();
  await pending;
  assert.equal(login.flipper.classList.contains('is-flipped'), false);
  assert.equal(login.submit.disabled, false);
});

test('sessão sem confirmação válida não apresenta conclusão nem gira', async () => {
  const login = await createLoginInteraction();
  const pending = login.send();
  login.respond(true, { authenticated: true, role: 'member' });
  await pending;
  assert.equal(login.status.textContent, 'A API não confirmou uma sessão válida.');
  assert.equal(login.submit.dataset.authProgress, undefined);
  assert.equal(login.flipper.classList.contains('is-flipped'), false);
});

test('fechamento durante a confirmação impede giro tardio', async () => {
  const login = await createLoginInteraction();
  const pending = login.send();
  login.respond(true, { authenticated: true, role: 'member', csrfToken: 'token' });
  await new Promise((resolve) => setImmediate(resolve));
  login.advance(25000);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(login.submit.dataset.authProgress, 'complete');
  login.close();
  await pending;
  assert.equal(login.flipper.classList.contains('is-flipped'), false);
});
