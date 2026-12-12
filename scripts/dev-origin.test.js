import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getDevOrigin } from './dev-origin.js';
import * as devConfig from './dev-origin.js';

test('uses the default Vite origin when no port is specified', () => {
  assert.equal(getDevOrigin([], {}), 'http://127.0.0.1:5173');
});

test('uses a supplied Vite port in either CLI form', () => {
  assert.equal(getDevOrigin(['--port', '5174'], {}), 'http://127.0.0.1:5174');
  assert.equal(getDevOrigin(['--port=5180'], {}), 'http://127.0.0.1:5180');
});

test('uses the last port when the Vite option is repeated', () => {
  assert.equal(getDevOrigin(['--port', '5174', '--port=5180'], {}), 'http://127.0.0.1:5180');
});

test('preserves an explicitly configured application origin', () => {
  assert.equal(
    getDevOrigin(['--port', '5174'], { APP_ORIGIN: 'https://uca.example.org' }),
    'https://uca.example.org'
  );
});

test('rejects ports that cannot form a valid local origin', () => {
  assert.throws(() => getDevOrigin(['--port', '0'], {}), /porta entre 1 e 65535/);
  assert.throws(() => getDevOrigin(['--port', 'invalid'], {}), /porta entre 1 e 65535/);
});

test('wallet mode is opt-in and requires an explicit database', () => {
  assert.equal(devConfig.getCarteiraDevEnvironment([], {}), null);
  assert.throws(() => devConfig.getCarteiraDevEnvironment(['--carteira'], {}), /CARTEIRA_DATABASE/);
});

test('wallet mode aligns the real API with the chosen local frontend origin', () => {
  const environment = { CARTEIRA_DATABASE: 'carteira_test' };
  const result = devConfig.getCarteiraDevEnvironment(['--carteira', '--port', '5181'], environment);
  assert.equal(result.CARTEIRA_DATABASE, 'carteira_test');
  assert.equal(result.CARTEIRA_APP_ORIGIN, 'http://127.0.0.1:5181');
  assert.equal(result.CARTEIRA_ALLOW_CPF_ONLY, 'true');
  assert.equal(result.CARTEIRA_INSECURE_LOCAL, 'true');
  assert.equal(result.CARTEIRA_PORT, '3001');
  assert.match(result.CARTEIRA_SECRET, /^[a-f0-9]{64}$/);
  assert.deepEqual(environment, { CARTEIRA_DATABASE: 'carteira_test' });
});

test('wallet mode rejects production, public origins, exposed hosts and incompatible ports', () => {
  const environment = { CARTEIRA_DATABASE: 'carteira_test' };
  for (const extra of [
    { NODE_ENV: 'production' },
    { APP_ORIGIN: 'https://public.example.test' },
    { CARTEIRA_PORT: '3002' }
  ]) {
    assert.throws(() => devConfig.getCarteiraDevEnvironment(['--carteira'], { ...environment, ...extra }), /local|3001/i);
  }
  for (const args of [['--host', '0.0.0.0'], ['--host=0.0.0.0'], ['--host']]) {
    assert.throws(() => devConfig.getCarteiraDevEnvironment(['--carteira', ...args], environment), /local|loopback/i);
  }
});

test('wallet mode preserves an existing secret instead of replacing it', () => {
  const secret = 'a'.repeat(64);
  const result = devConfig.getCarteiraDevEnvironment(['--carteira'], {
    CARTEIRA_DATABASE: 'carteira_test', CARTEIRA_SECRET: secret
  });
  assert.equal(result.CARTEIRA_SECRET, secret);
});
