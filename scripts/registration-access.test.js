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
