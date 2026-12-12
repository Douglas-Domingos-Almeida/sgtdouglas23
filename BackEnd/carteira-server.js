const { createCarteiraApp, cleanupExpired } = require('./carteira-api');
const { createCarteiraPool } = require('./carteira-config');
const { createCarteiraMailer } = require('./carteira-mail');
const { parseSecret } = require('./carteira-security');

async function main({ environment = process.env, poolFactory = createCarteiraPool, mailerFactory = createCarteiraMailer } = {}) {
  const origin = environment.CARTEIRA_APP_ORIGIN;
  const secureCookie = environment.CARTEIRA_INSECURE_LOCAL !== 'true';
  if (!secureCookie && (environment.NODE_ENV === 'production'
    || !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin || ''))) {
    throw new Error('Cookies sem HTTPS são permitidos somente em desenvolvimento local.');
  }
  if (environment.NODE_ENV === 'production' && !String(origin || '').startsWith('https://')) {
    throw new Error('A origem da carteira em produção deve usar HTTPS.');
  }
  const proxySetting = environment.CARTEIRA_TRUST_LOCAL_PROXY;
  if (proxySetting !== undefined && !['true', 'false'].includes(proxySetting)) {
    throw new Error('Configuração do proxy local inválida.');
  }
  const trustLocalProxy = proxySetting === 'true';
  if (environment.NODE_ENV === 'production' && !trustLocalProxy) {
    throw new Error('Em produção, configure um proxy local confiável para limitar requisições por visitante.');
  }
  const cpfOnlySetting = environment.CARTEIRA_ALLOW_CPF_ONLY;
  if (cpfOnlySetting !== undefined && !['true', 'false'].includes(cpfOnlySetting)) {
    throw new Error('Configuração da consulta por CPF inválida.');
  }
  const allowCpfOnly = cpfOnlySetting === 'true';
  if (allowCpfOnly && (environment.NODE_ENV === 'production'
    || !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin || ''))) {
    console.error('A consulta somente por CPF é permitida apenas em testes locais.');
    throw new Error('Configuração da consulta por CPF inválida.');
  }
  const port = Number(environment.CARTEIRA_PORT || 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Porta da carteira inválida.');
  const secret = parseSecret(environment.CARTEIRA_SECRET);
  const pool = poolFactory(environment);
  let mailer = null;
  try {
    const smtpKeys = ['CARTEIRA_SMTP_HOST', 'CARTEIRA_SMTP_PORT', 'CARTEIRA_SMTP_USER',
      'CARTEIRA_SMTP_PASSWORD', 'CARTEIRA_SMTP_FROM'];
    if (smtpKeys.some((key) => environment[key] !== undefined)) mailer = mailerFactory(environment);
    await pool.query('SELECT id, member_id, role, password_hash FROM carteira_accounts LIMIT 0');
    await pool.query('SELECT email_hash FROM carteira_codes LIMIT 0');
    await pool.query('SELECT token_hash, auth_method FROM carteira_sessions LIMIT 0');
    await pool.query('SELECT bucket FROM carteira_rate_limits LIMIT 0');
    await pool.query('SELECT id FROM carteira_audit LIMIT 0');
    await pool.query('SELECT email FROM carteira_emails LIMIT 0');
    const app = createCarteiraApp({ pool, mailer, origin, secret, secureCookie, trustLocalProxy, allowCpfOnly });
    await cleanupExpired(pool);
    const server = await new Promise((resolve, reject) => {
      const listener = app.listen(port, '127.0.0.1', () => {
        listener.removeListener('error', reject);
        resolve(listener);
      });
      listener.once('error', reject);
    });
    console.log(`API da carteira disponível no endereço local, porta ${port}.`);
    const cleanupTimer = setInterval(() => {
      cleanupExpired(pool).catch(() => console.error('Não foi possível remover dados temporários expirados da carteira.'));
    }, 15 * 60 * 1000);
    cleanupTimer.unref();
    let closing;
    const close = () => {
      clearInterval(cleanupTimer);
      process.removeListener('SIGINT', stop);
      process.removeListener('SIGTERM', stop);
      if (!closing) {
        closing = new Promise((resolve, reject) => {
          server.close(async (error) => {
            if (error) return reject(error);
            try {
              if (mailer) mailer.close();
              await pool.end();
              resolve();
            } catch (cleanupError) {
              reject(cleanupError);
            }
          });
        });
      }
      return closing;
    };
    const stop = () => {
      close().catch(() => console.error('Não foi possível encerrar a API da carteira.'));
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    return { server, close };
  } catch (error) {
    if (mailer) mailer.close();
    await pool.end();
    throw error;
  }
}

if (require.main === module) {
  main().then(() => {
    if (process.send) process.send('ready');
  }).catch((error) => {
    if (error.code === 'CARTEIRA_SMTP_CONFIG') {
      console.error('Configuração SMTP da Carteira ABRAM inválida ou incompleta.');
    } else if (error.code === 'ER_NO_SUCH_TABLE') {
      console.error('Faltam tabelas da carteira. Prepare carteira-schema.sql no banco autorizado antes de iniciar.');
    } else {
      console.error('Não foi possível iniciar a API da carteira. Verifique a configuração e a estrutura do banco.');
    }
    process.exitCode = 1;
  });
}

module.exports = { main };
