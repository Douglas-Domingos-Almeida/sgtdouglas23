const nodemailer = require('nodemailer');

function isEmail(value) {
  return typeof value === 'string'
    && value.length <= 254
    && !/[\u0000-\u0020\u007f]/.test(value)
    && /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@<>(),;:"\\[\]]+$/.test(value);
}

function createCarteiraMailer(environment = process.env, createTransport = nodemailer.createTransport) {
  const { CARTEIRA_SMTP_HOST: host, CARTEIRA_SMTP_USER: user,
    CARTEIRA_SMTP_PASSWORD: password, CARTEIRA_SMTP_FROM: from } = environment;
  const port = Number(environment.CARTEIRA_SMTP_PORT);
  if (typeof host !== 'string' || !host.trim() || /[\s/\\]/.test(host)
    || !Number.isInteger(port) || port < 1 || port > 65535
    || typeof user !== 'string' || !user.trim()
    || typeof password !== 'string' || !password
    || !isEmail(from)) {
    const error = new Error('Configuração SMTP da Carteira ABRAM inválida ou incompleta.');
    error.code = 'CARTEIRA_SMTP_CONFIG';
    throw error;
  }

  const transport = createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user, pass: password },
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000
  });

  return {
    async sendCode(to, code) {
      if (!isEmail(to) || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
        throw new Error('Destinatário ou código de acesso inválido.');
      }
      try {
        await transport.sendMail({
          from,
          to,
          subject: 'Código de acesso à Carteira ABRAM',
          text: `Seu código de acesso é ${code}. Ele é válido por 10 minutos e pode ser usado uma vez. Se você não solicitou o código, ignore esta mensagem.`
        });
      } catch (error) {
        const failure = new Error('Não foi possível enviar o código de acesso por e-mail.');
        failure.code = ['ECONNECTION', 'ETIMEDOUT', 'EAUTH', 'ETLS', 'ESOCKET',
          'EENVELOPE', 'EMESSAGE', 'EPROTOCOL'].includes(error?.code) ? error.code : 'SMTP_ERROR';
        throw failure;
      }
    },
    close() {
      transport.close();
    }
  };
}

module.exports = { createCarteiraMailer, isEmail };
