const assert = require('node:assert/strict');
const { test } = require('node:test');
const { getAllowedOrigins } = require('../origin-policy');

const primary = 'http://127.0.0.1:5173';
const secondary = 'http://127.0.0.1:5181';

test('uma origem local adicional explícita é permitida junto da origem principal', () => {
  const origins = getAllowedOrigins(primary, secondary, 'development');
  assert.equal(origins.has(primary), true);
  assert.equal(origins.has(secondary), true);
  assert.equal(origins.has('http://127.0.0.1:5182'), false);
  assert.equal(origins.has('http://attacker.invalid'), false);
});

test('sem origem adicional somente a origem principal é autorizada', () => {
  const origins = getAllowedOrigins(primary, undefined, 'production');
  assert.deepEqual([...origins], [primary]);
});

test('origem adicional não é permitida em produção', () => {
  assert.throws(() => getAllowedOrigins(primary, secondary, 'production'), /produção/);
});

test('origem adicional exige origens HTTP de loopback exatas', () => {
  for (const extra of [
    '',
    'http://127.0.0.1:5181/path',
    'https://127.0.0.1:5181',
    'http://example.test',
    'http://127.0.0.1.evil.test:5181',
    'http://user@127.0.0.1:5181'
  ]) {
    assert.throws(() => getAllowedOrigins(primary, extra, 'development'));
  }
  assert.throws(() => getAllowedOrigins('https://example.test', secondary, 'development'));
  assert.equal(getAllowedOrigins(primary, 'http://localhost:5181', 'development')
    .has('http://localhost:5181'), true);
});
