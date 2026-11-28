import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getDevOrigin } from './dev-origin.js';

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
