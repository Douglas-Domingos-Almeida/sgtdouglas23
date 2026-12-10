const assert = require('node:assert/strict');
const { test } = require('node:test');
const { normalizeCpf, isValidCpf } = require('../carteira-cpf');
const { normalizeBra } = require('../carteira-bra');
const { createCarteiraMailer } = require('../carteira-mail');
const { hashPassword, verifyPassword } = require('../carteira-security');

test('normaliza CPF formatado preservando zeros e recusa outros formatos', () => {
  assert.equal(normalizeCpf('012.345.678-90'), '01234567890');
  assert.equal(normalizeCpf(' 01234567890 '), '01234567890');
  for (const value of ['', '0123456789', '012345678901', '012x34567890',
    '012.345.678/90', null, 1234567890]) {
    assert.throws(() => normalizeCpf(value), /CPF inválido/);
  }
});

test('confere os dígitos do CPF e preserva zeros à esquerda', () => {
  assert.equal(isValidCpf('000.000.001-91'), true);
  assert.equal(isValidCpf('00000000191'), true);
  for (const value of ['00000000190', '00000000181', '00000000000', '11111111111', 'x', null]) {
    assert.equal(isValidCpf(value), false);
  }
});

test('normaliza BRA sem distinguir maiúsculas e recusa valores de controle', () => {
  assert.equal(normalizeBra(' bra 0460 '), 'BRA 0460');
  assert.equal(normalizeBra('BRA 0001'), 'BRA 0001');
  for (const value of ['', '   ', 'a'.repeat(101), 'BRA\u00000001', 'BRA\n0001', null, 460]) {
    assert.throws(() => normalizeBra(value), /BRA inválido/);
  }
});

test('senha individual aceita mínimo configurado e mantém o padrão administrativo', async () => {
  const hash = await hashPassword('dez-letras', 10);
  assert.equal(await verifyPassword('dez-letras', hash), true);
  assert.equal(await verifyPassword('outra-senha', hash), false);
  await assert.rejects(hashPassword('dez-letras'), /entre 16 e 1024/);
  await assert.rejects(hashPassword('curta', 10), /entre 10 e 1024/);
  await assert.rejects(hashPassword('dez-letras', 5), /mínimo de senha inválido/i);
});

test('configura SMTP com TLS e envia código sem incluir dados pessoais adicionais', async () => {
  const env = {
    CARTEIRA_SMTP_HOST: 'smtp.example.test',
    CARTEIRA_SMTP_PORT: '587',
    CARTEIRA_SMTP_USER: 'test-user',
    CARTEIRA_SMTP_PASSWORD: 'test-password',
    CARTEIRA_SMTP_FROM: 'carteira@example.test'
  };
  let configuration;
  let message;
  let closed = false;
  const mailer = createCarteiraMailer(env, (options) => {
    configuration = options;
    return {
      async sendMail(mail) { message = mail; },
      close() { closed = true; }
    };
  });
  await mailer.sendCode('associado@example.test', '012345');
  assert.equal(configuration.requireTLS, true);
  assert.equal(configuration.tls.rejectUnauthorized, true);
  assert.equal(configuration.secure, false);
  assert.equal(message.to, 'associado@example.test');
  assert.match(message.text, /012345/);
  assert.doesNotMatch(message.text, /CPF|nascimento/i);
  mailer.close();
  assert.equal(closed, true);
});

test('SMTP exige configuração e não expõe detalhes de erro do provedor', async () => {
  assert.throws(() => createCarteiraMailer({}), /configuração SMTP/i);
  const env = {
    CARTEIRA_SMTP_HOST: 'smtp.example.test',
    CARTEIRA_SMTP_PORT: '465',
    CARTEIRA_SMTP_USER: 'test-user',
    CARTEIRA_SMTP_PASSWORD: 'test-password',
    CARTEIRA_SMTP_FROM: 'carteira@example.test'
  };
  let configuration;
  const mailer = createCarteiraMailer(env, (options) => {
    configuration = options;
    return {
      async sendMail() { throw new Error('private-provider-details'); },
      close() {}
    };
  });
  assert.equal(configuration.secure, true);
  await assert.rejects(mailer.sendCode('associado@example.test', '123456'), {
    message: 'Não foi possível enviar o código de acesso por e-mail.'
  });
  await assert.rejects(mailer.sendCode('invalid\n@example.test', '123456'), /inválido/);
  await assert.rejects(mailer.sendCode('invalid\0@example.test', '123456'), /inválido/);
  await assert.rejects(mailer.sendCode('associado@example.test', '12345'), /inválido/);
});
