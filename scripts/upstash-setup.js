import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const apiBase = 'https://api.upstash.com/v2';
const databaseName = 'assistente-uca';
const defaultRegion = 'sa-east-1';
const regions = {
  aws: ['us-east-1', 'us-east-2', 'us-west-1', 'us-west-2', 'ca-central-1', 'eu-central-1', 'eu-west-1', 'eu-west-2', 'sa-east-1', 'ap-south-1', 'ap-northeast-1', 'ap-southeast-1', 'ap-southeast-2', 'af-south-1'],
  gcp: ['us-central1', 'us-east4', 'europe-west1', 'asia-northeast1']
};
const names = ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'];

export function regionConfig(region = defaultRegion) {
  const platform = Object.keys(regions).find((name) => regions[name].includes(region));
  if (!platform) throw new Error('Região inválida. Use --regions para consultar as regiões oficiais.');
  return { platform, primary_region: region };
}

export function restUrl(endpoint, { allowSlug = true } = {}) {
  if (typeof endpoint !== 'string' || !endpoint.trim()) throw new Error('O Upstash não retornou uma URL REST utilizável.');
  let value = endpoint.trim();
  if (allowSlug && /^[a-z0-9][a-z0-9-]*$/i.test(value)) value = `https://${value}.upstash.io`;
  else if (allowSlug && !value.includes('://')) value = `https://${value}`;
  let url;
  try { url = new URL(value); } catch { throw new Error('A URL REST deve ser HTTPS e pertencer ao domínio Upstash.'); }
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.upstash.io') || url.username || url.password
    || url.port || url.pathname !== '/' || url.search || url.hash) throw new Error('A URL REST deve ser HTTPS e pertencer ao domínio Upstash.');
  return url.href;
}

export function redisCredentials(database) {
  const token = database?.rest_token;
  if (typeof token !== 'string' || !token.trim() || /\s/u.test(token)) throw new Error('O token REST não foi retornado. Use uma chave Developer API Read/Write e confira a proteção de credenciais no Upstash.');
  return { UPSTASH_REDIS_REST_URL: restUrl(database.endpoint), UPSTASH_REDIS_REST_TOKEN: token };
}

function assertFree(database, strict = true) {
  const values = [database?.type, database?.database_type].filter((value) => typeof value === 'string');
  if (values.some((value) => value.toLowerCase() !== 'free')) throw new Error('O banco não está no plano gratuito; nenhum plano pago foi solicitado.');
  if (strict && !values.length) throw new Error('O Upstash não confirmou o plano gratuito; nenhuma credencial foi salva.');
}

function authHeader(email, key) {
  if (typeof email !== 'string' || !/^[^\s:@]+@[^\s:@]+\.[^\s:@]+$/u.test(email.trim())) throw new Error('Informe o e-mail da conta Upstash.');
  if (typeof key !== 'string' || !key.trim() || /[\r\n]/u.test(key)) throw new Error('A chave Developer API é obrigatória.');
  return `Basic ${Buffer.from(`${email.trim()}:${key.trim()}`).toString('base64')}`;
}

export function createUpstashClient({ email, key, fetchImpl = fetch } = {}) {
  const headers = { Authorization: authHeader(email, key), Accept: 'application/json', 'Content-Type': 'application/json' };
  async function request(route, options = {}) {
    const response = await fetchImpl(`${apiBase}${route}`, {
      ...options, headers, signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new Error('Autenticação ou permissão insuficiente. Use uma chave Developer API Read/Write da conta nativa Upstash.');
      if (response.status === 402 || response.status === 409) throw new Error('O Upstash não aceitou a criação gratuita. Nenhum plano pago foi solicitado; confira a conta e o plano disponível.');
      throw new Error(`A API do Upstash retornou HTTP ${response.status}.`);
    }
    try { return await response.json(); } catch { throw new Error('A API do Upstash retornou JSON inválido.'); }
  }
  return {
    list: () => request('/redis/databases'),
    get: (id) => request(`/redis/database/${encodeURIComponent(id)}`),
    create: (region) => request('/redis/database', {
      method: 'POST',
      body: JSON.stringify({ database_name: databaseName, ...regionConfig(region), plan: 'free', eviction: false, tls: true })
    })
  };
}

export async function selectDatabase(client, region) {
  const databases = await client.list();
  if (!Array.isArray(databases)) throw new Error('A resposta da lista de bancos do Upstash é inválida.');
  const matches = databases.filter((item) => item?.database_name === databaseName);
  if (matches.length > 1) throw new Error('Existem vários bancos com esse nome. Resolva a duplicidade no console Upstash.');
  if (!matches.length) return null;
  const match = matches[0];
  if (region && match.primary_region && match.primary_region !== region) throw new Error('O banco existente usa outra região; nenhuma alteração foi feita.');
  if (!match.database_id) throw new Error('O banco existente não retornou identificador.');
  assertFree(match, false);
  const detail = await client.get(match.database_id);
  if (detail?.database_id !== match.database_id || detail.database_name !== databaseName) throw new Error('A consulta do banco não confirmou sua identidade.');
  assertFree(detail);
  return detail;
}

export async function verifyRedis(credentials, fetchImpl = fetch) {
  const url = restUrl(credentials.UPSTASH_REDIS_REST_URL, { allowSlug: false });
  const token = credentials.UPSTASH_REDIS_REST_TOKEN;
  if (typeof token !== 'string' || !token.trim() || /\s/u.test(token)) throw new Error('O token REST é obrigatório.');
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(['PING']), signal: AbortSignal.timeout(10000)
    });
  } catch {
    throw new Error('Não foi possível conectar ao Upstash. Verifique a URL e a conexão; nenhuma credencial foi salva.');
  }
  if (response.status === 401 || response.status === 403) throw new Error('O token REST é inválido ou não tem permissão para acessar o banco.');
  if (!response.ok) throw new Error(`A conexão REST retornou HTTP ${response.status}.`);
  let data;
  try { data = await response.json(); } catch { throw new Error('A conexão REST retornou JSON inválido.'); }
  if (data?.result !== 'PONG') throw new Error('A conexão REST não retornou PONG.');
}

export function updateEnvFile(source, credentials, fields = names) {
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source.split(/\r?\n/u);
  const seen = new Set();
  const output = [];
  for (const line of lines) {
    const match = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=/u);
    if (!match || !fields.includes(match[1])) { output.push(line); continue; }
    const name = match[1];
    if (seen.has(name)) continue;
    seen.add(name);
    const value = credentials[name];
    if (typeof value !== 'string' || !value.trim() || /[\r\n]/u.test(value)) throw new Error('Credenciais inválidas.');
    output.push(`${name}=${JSON.stringify(value)}`);
  }
  for (const name of fields) {
    if (seen.has(name)) continue;
    const value = credentials[name];
    if (typeof value !== 'string' || !value.trim() || /[\r\n]/u.test(value)) throw new Error('Credenciais inválidas.');
    if (output.length === 1 && output[0] === '') output.length = 0;
    output.push(`${name}=${JSON.stringify(value)}`);
  }
  return `${output.join(newline).replace(/\r?\n$/u, '')}${newline}`;
}

export function readLocalCredentials(root) {
  const file = path.join(root, '.env.local');
  const source = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  return { file, source, values: parseEnv(source) };
}

export function saveLocalCredentials(root, credentials) {
  if (typeof credentials?.UPSTASH_REDIS_REST_TOKEN !== 'string' || !credentials.UPSTASH_REDIS_REST_TOKEN.trim()
    || /\s/u.test(credentials.UPSTASH_REDIS_REST_TOKEN)) throw new Error('O token REST é obrigatório e não pode conter espaços.');
  credentials = { ...credentials, UPSTASH_REDIS_REST_URL: restUrl(credentials.UPSTASH_REDIS_REST_URL, { allowSlug: false }) };
  saveLocalEnvironment(root, credentials, names);
}

export function saveLocalEnvironment(root, credentials, fields) {
  const { file, source } = readLocalCredentials(root);
  const updated = updateEnvFile(source, credentials, fields);
  const temporary = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`;
  let created = false;
  try {
    fs.writeFileSync(temporary, updated, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    created = true;
    fs.renameSync(temporary, file);
  } catch (error) {
    if (created && fs.existsSync(temporary)) fs.rmSync(temporary, { force: true });
    throw new Error(`Não foi possível salvar .env.local: ${error.code || 'erro de arquivo'}.`);
  }
}

export function ask(prompt, hidden = false) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') throw new Error('Execute em terminal interativo ou defina as variáveis de ambiente.');
  if (!hidden) {
    const input = readline.createInterface({ input: process.stdin, output: process.stdout });
    return new Promise((resolve) => input.question(prompt, (value) => { input.close(); resolve(value.trim()); }));
  }
  readline.emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdout.write(prompt);
  return new Promise((resolve, reject) => {
    let value = '';
    const cleanup = () => { process.stdin.removeListener('keypress', listener); process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write('\n'); };
    const listener = (text, key) => {
      if (key?.ctrl && key.name === 'c') { cleanup(); reject(new Error('Operação cancelada.')); return; }
      if (key?.name === 'return' || key?.name === 'enter') { cleanup(); resolve(value); return; }
      if (key?.name === 'backspace' || key?.name === 'delete') value = Array.from(value).slice(0, -1).join('');
      else if (text && !key?.ctrl && !key?.meta && text >= ' ') value += text;
    };
    process.stdin.on('keypress', listener);
  });
}

function options(args) {
  const flags = new Set(['--help', '--regions', '--list', '--create', '--configure', '--verify', '--replace', '--yes']);
  const result = {};
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index];
    if (value === '--region') {
      if (!args[index + 1] || args[index + 1].startsWith('--')) throw new Error('--region exige um valor.');
      result.region = args[++index];
    } else if (flags.has(value)) result[value.slice(2)] = true;
    else throw new Error('Opção desconhecida. Use --help.');
  }
  if (result.region) regionConfig(result.region);
  return result;
}

function help() {
  return `Uso: npm run upstash:setup -- [opções]
--help        Mostrar ajuda (sem chamadas externas)
--regions     Listar regiões oficiais (sem chamadas externas)
--list        Consultar bancos da conta (Developer API)
--create      Reutilizar ou criar assistente-uca no plano gratuito
--configure   Informar URL REST e token no terminal, sem exibir o token
--verify      Verificar PING usando credenciais locais
--region      Região oficial; padrão sa-east-1
--replace     Substituir credenciais locais sem confirmação adicional
--yes         Confirmar criação gratuita sem pergunta adicional
`;
}

async function main(args = process.argv.slice(2), root = fileURLToPath(new URL('../', import.meta.url)),
  { askImpl = ask, verifyImpl = verifyRedis } = {}) {
  const flags = options(args);
  let verified = false;
  if (flags.help || !Object.keys(flags).length) { process.stdout.write(help()); return; }
  if (flags.regions) { process.stdout.write(`${Object.entries(regions).map(([platform, values]) => `${platform}: ${values.join(', ')}`).join('\n')}\n`); return; }
  if (!flags.configure && !flags.list && !flags.create && !flags.verify) { process.stdout.write(help()); return; }
  if (flags.configure) {
    const url = restUrl(process.env.UPSTASH_REDIS_REST_URL || await askImpl('URL HTTPS REST do Upstash: '), { allowSlug: false });
    const token = process.env.UPSTASH_REDIS_REST_TOKEN || await askImpl('Token REST (entrada oculta): ', true);
    const credentials = { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token };
    if (flags.verify) { await verifyImpl(credentials); verified = true; }
    await save(root, credentials, flags.replace, askImpl);
  } else if (flags.list || flags.create) {
    const email = process.env.UPSTASH_EMAIL || await askImpl('E-mail da conta nativa Upstash: ');
    const key = process.env.UPSTASH_API_KEY || await askImpl('Chave Developer API Read/Write (entrada oculta): ', true);
    const client = createUpstashClient({ email, key });
    if (flags.list) {
      const databases = await client.list();
      if (!Array.isArray(databases)) throw new Error('A resposta da lista de bancos é inválida.');
      for (const database of databases) process.stdout.write(`${database.database_name || '-'} | ${database.database_id || '-'} | ${database.primary_region || '-'} | ${database.type || database.database_type || '-'}\n`);
      return;
    }
    const region = flags.region || defaultRegion;
    let database = await selectDatabase(client, region);
    if (!database) {
      if (!flags.yes) {
        const confirmation = await askImpl(`Criar ${databaseName} em ${region} no plano gratuito? (s/N): `);
        if (!['s', 'sim'].includes(confirmation.toLocaleLowerCase('pt-BR'))) throw new Error('Criação cancelada; nenhum banco foi solicitado.');
      }
      database = await client.create(region);
      if (database?.database_name !== databaseName) throw new Error('O Upstash não confirmou o banco solicitado; não foi salvo nenhum segredo.');
      assertFree(database);
    }
    assertFree(database);
    const credentials = redisCredentials(database);
    if (flags.verify) { await verifyImpl(credentials); verified = true; }
    await save(root, credentials, flags.replace, askImpl);
    process.stdout.write(`Banco ${databaseName} configurado localmente sem exibir credenciais.\n`);
  }
  if (flags.verify) {
    if (!verified) {
      const local = readLocalCredentials(root).values;
      await verifyImpl({
        UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL || local.UPSTASH_REDIS_REST_URL,
        UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN || local.UPSTASH_REDIS_REST_TOKEN
      });
    }
    process.stdout.write('Conexão REST validada (PING/PONG).\n');
  }
}

async function save(root, credentials, replace, askImpl = ask) {
  const { values } = readLocalCredentials(root);
  if (!replace && names.some((name) => values[name])) {
    const confirmation = await askImpl('Já existem credenciais locais. Substituí-las? (s/N): ');
    if (!['s', 'sim'].includes(confirmation.toLocaleLowerCase('pt-BR'))) throw new Error('Credenciais locais preservadas.');
  }
  saveLocalCredentials(root, credentials);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}

export { databaseName, defaultRegion, help, main, options, regions };
