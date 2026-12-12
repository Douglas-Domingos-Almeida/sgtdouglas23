import { randomBytes } from 'node:crypto';

export function getDevOrigin(argumentsList, environment = process.env) {
  if (environment.APP_ORIGIN) return environment.APP_ORIGIN;

  let port = 5173;
  for (let index = 0; index < argumentsList.length; index += 1) {
    const argument = argumentsList[index];
    if (argument === '--port') {
      const value = argumentsList[index + 1];
      if (!/^\d+$/.test(value || '')) {
        throw new Error('A opção --port exige uma porta entre 1 e 65535.');
      }
      port = Number(value);
      index += 1;
    } else if (argument.startsWith('--port=')) {
      const value = argument.slice('--port='.length);
      if (!/^\d+$/.test(value)) {
        throw new Error('A opção --port exige uma porta entre 1 e 65535.');
      }
      port = Number(value);
    } else {
      continue;
    }

    if (port < 1 || port > 65535) {
      throw new Error('A opção --port exige uma porta entre 1 e 65535.');
    }
  }

  return `http://127.0.0.1:${port}`;
}

export function getCarteiraDevEnvironment(argumentsList, environment = process.env) {
  if (!argumentsList.includes('--carteira')) return null;
  if (environment.NODE_ENV === 'production') {
    throw new Error('O modo carteira por CPF é exclusivo do desenvolvimento local.');
  }
  if (!/^[A-Za-z0-9_]+$/.test(environment.CARTEIRA_DATABASE || '')) {
    throw new Error('Defina CARTEIRA_DATABASE explicitamente antes de iniciar a carteira local.');
  }
  const origin = getDevOrigin(argumentsList, environment);
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) {
    throw new Error('A carteira exige uma origem HTTP local de loopback.');
  }
  for (let index = 0; index < argumentsList.length; index += 1) {
    const argument = argumentsList[index];
    if (argument === '--host' || argument.startsWith('--host=')) {
      const host = argument === '--host' ? argumentsList[index + 1] : argument.slice(7);
      if (!['127.0.0.1', 'localhost'].includes(host)) {
        throw new Error('A carteira exige um host local de loopback.');
      }
    }
  }
  if (environment.CARTEIRA_PORT !== undefined && environment.CARTEIRA_PORT !== '3001') {
    throw new Error('A interface local da carteira exige a porta 3001.');
  }
  return {
    ...environment,
    CARTEIRA_APP_ORIGIN: origin,
    CARTEIRA_ALLOW_CPF_ONLY: 'true',
    CARTEIRA_INSECURE_LOCAL: 'true',
    CARTEIRA_PORT: '3001',
    CARTEIRA_SECRET: environment.CARTEIRA_SECRET || randomBytes(32).toString('hex')
  };
}
