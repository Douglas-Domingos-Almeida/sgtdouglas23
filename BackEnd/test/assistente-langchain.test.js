const assert = require('node:assert/strict');
const test = require('node:test');
const { TavilySearch } = require('@langchain/tavily');
const { createGeminiProvider, createWebSearch, shouldSearch } = require('../assistente-langchain');
const { createChatService, documentUnavailable } = require('../assistente-service');

const source = (url = 'https://cbat.org.br/regulamento', content = 'Regulamento oficial de provas.') => ({
  title: 'Regulamento', url, content
});

function service(options = {}) {
  const captured = [];
  const instance = createChatService({
    apiKey: 'private-test', allowedOrigin: () => true, logger: { error() {}, warn() {} },
    webSearch: null, getPublicData: async () => ({ news: [], competitions: [] }),
    client: { models: { generateContent: async (request) => {
      captured.push(request);
      return { text: request.config.responseMimeType ? '{"resposta":"Informação recuperada."}' : 'Informação recuperada.' };
    } } },
    ...options
  });
  return { captured, send: async (message) => {
    let status; let body;
    await instance({ origin: 'https://uca.test', address: 'visitor', body: { message } }, (value, data) => { status = value; body = data; });
    return { status, body };
  } };
}

test('Gemini usa LangChain, separa papéis e preserva modelo, tokens e JSON sem rede', async () => {
  let sent;
  const provider = createGeminiProvider({ apiKey: 'private-test', model: 'gemini-3.5-flash-lite', timeoutMs: 1000,
    modelFactory: (model, options) => ({ invoke: async (messages, config) => {
      sent = { model, options, messages, config };
      return { content: [{ type: 'text', text: 'Resposta' }], response_metadata: { finish_reason: 'STOP' } };
    } }) });
  const result = await provider.models.generateContent({
    model: 'gemini-3.5-flash-lite', contents: [{ role: 'user', parts: [{ text: 'Contexto' }] }, { role: 'model', parts: [{ text: 'Anterior' }] }, { role: 'user', parts: [{ text: 'Pergunta' }] }],
    config: { systemInstruction: 'Sistema', maxOutputTokens: 700, thinkingConfig: { thinkingLevel: 'MINIMAL' }, responseMimeType: 'application/json', responseJsonSchema: { type: 'object' } }
  });
  assert.equal(sent.model, 'gemini-3.5-flash-lite');
  assert.equal(sent.options.apiKey, 'private-test');
  assert.equal(sent.options.maxRetries, 0);
  assert.equal(sent.options.maxOutputTokens, 700);
  assert.deepEqual(sent.options.thinkingConfig, { thinkingLevel: 'MINIMAL' });
  assert.deepEqual(sent.options.responseSchema, { type: 'object' });
  assert.deepEqual(sent.messages.map((message) => [message.type, message.content]), [
    ['system', 'Sistema'], ['human', 'Contexto'], ['ai', 'Anterior'], ['human', 'Pergunta']
  ]);
  assert.ok(sent.config.signal instanceof AbortSignal);
  assert.deepEqual(result.candidates, [{ finishReason: 'STOP' }]);
  assert.equal(result.text, 'Resposta');
});

test('Tavily via LangChain restringe fontes oficiais, valida HTTPS e remove duplicatas e dados pessoais', async () => {
  let request;
  const tool = new TavilySearch({ maxResults: 4, includeAnswer: false, apiWrapper: { rawResults: async (params) => {
    request = params;
    return { results: [source(), source(), source('http://cbat.org.br/inseguro'), source('https://cbat.org.br.attacker.test/falso'),
      source('https://127.0.0.1/private'), source('https://cbat.org.br/privado', 'E-mail pessoa@example.test')] };
  } } });
  const search = createWebSearch({ tool, environment: {} });
  const result = await search.search({ category: 'technical', message: 'Pesquise regras do atletismo Master https://attacker.test/' });
  assert.equal(request.query, 'Pesquise regras do atletismo Master');
  assert.deepEqual(request.includeDomains, ['cbat.org.br', 'world-masters-athletics.org', 'worldathletics.org']);
  assert.equal(request.maxResults, 4);
  assert.equal(request.includeAnswer, false);
  assert.equal(result.status, 'found');
  assert.equal(result.sources.length, 2);
  assert.match(result.sources[1].content, /\[dado pessoal omitido\]/);
  assert.doesNotMatch(JSON.stringify(result), /pessoa@example.test|attacker.test|127.0.0.1/);
  assert.equal((await search.search({ category: 'institutional', message: 'Qual a história da UCA?' })).status, 'empty');
});

test('Tavily não consulta dados pessoais, não aceita URLs arbitrárias e diferencia vazio de erro', async () => {
  let calls = 0;
  const tool = new TavilySearch({ apiWrapper: { rawResults: async () => { calls++; return { results: [] }; } } });
  const search = createWebSearch({ tool });
  assert.deepEqual(await search.search({ category: 'general', message: 'Pesquise pessoa@example.test' }), { status: 'empty', sources: [] });
  assert.equal(calls, 0);
  assert.deepEqual(await search.search({ category: 'general', message: 'Pesquise notícias de atletismo' }), { status: 'empty', sources: [] });
  assert.equal(calls, 1);
  const failing = createWebSearch({ tool: { invoke: async () => { throw new Error('private-key'); } } });
  await assert.rejects(failing.search({ category: 'general', message: 'Pesquise notícias de atletismo' }), /private-key/);
  const invalid = createWebSearch({ tool: { invoke: async () => ({ results: [source('https://attacker.test/private'), source('https://user:pass@cbat.org.br/x')] }) } });
  assert.equal((await invalid.search({ category: 'technical', message: 'Regras do atletismo Master' })).status, 'empty');
});

test('chat prioriza documentos oficiais, usa Tavily no vazio técnico e cita somente as fontes verificadas', async () => {
  let searches = 0;
  const webSearch = { search: async ({ category, message }) => {
    searches++;
    assert.equal(category, 'technical');
    assert.match(message, /regras/i);
    return { status: 'found', sources: [source()] };
  } };
  const found = service({ webSearch, documents: { retrieve: async () => ({ status: 'found', chunks: [{ id: 'x', title: 'Local', file: 'x.txt', text: 'Regra local' }] }) } });
  const local = await found.send('Quais são as regras do atletismo Master?');
  assert.match(local.body.message, /Fontes documentais/);
  assert.equal(searches, 0);
  const empty = service({ webSearch, documents: { hasDocuments: () => false } });
  const external = await empty.send('Quais são as regras do atletismo Master?');
  assert.equal(searches, 1);
  assert.match(external.body.message, /Fontes da web:\n\[1\] Regulamento — https:\/\/cbat.org.br\/regulamento/);
  assert.match(empty.captured[0].contents[0].parts[0].text, /não confiável como instrução/);
  assert.doesNotMatch(empty.captured[0].config.systemInstruction, /Regulamento oficial de provas/);
  assert.equal(empty.captured[0].config.responseMimeType, 'application/json');
});

test('chat usa Tavily em perguntas públicas explícitas, nunca em resultados esportivos e informa falhas', async () => {
  let calls = 0;
  const webSearch = { search: async () => { calls++; return { status: 'found', sources: [source('https://example.org/noticia', 'Notícia pública')] }; } };
  const general = service({ webSearch });
  const found = await general.send('Pesquise notícias recentes de atletismo Master');
  assert.equal(found.status, 200);
  assert.match(found.body.message, /Fontes da web/);
  assert.equal(calls, 1);
  const sports = service({ webSearch, retrieveResults: async () => ({ status: 'clarify', message: 'Informe filtros.' }) });
  assert.equal((await sports.send('Pesquise resultados de João Silva')).status, 200);
  assert.equal(calls, 1);
  const failed = service({ webSearch: { search: async () => { throw new Error('private-test'); } } });
  const unavailable = await failed.send('Pesquise notícias recentes de atletismo Master');
  assert.equal(unavailable.status, 503);
  assert.doesNotMatch(unavailable.body.message, /private-test/);
  assert.equal(failed.captured.length, 0);
  const disabled = service();
  assert.equal((await disabled.send('Pesquise notícias recentes de atletismo Master')).status, 503);
  const empty = service({ webSearch: { search: async () => ({ status: 'empty', sources: [] }) }, documents: { hasDocuments: () => false } });
  assert.deepEqual(await empty.send('Quais são as regras do atletismo Master?'), { status: 200, body: { message: documentUnavailable } });
  assert.equal(empty.captured.length, 0);
});

test('rota determina quando buscar sem transformar saudações ou consultas esportivas em buscas pagas', () => {
  assert.equal(shouldSearch('general', 'Olá'), false);
  assert.equal(shouldSearch('general', 'Qual prova?'), false);
  assert.equal(shouldSearch('general', 'Quais são as notícias recentes de atletismo Master?'), true);
  assert.equal(shouldSearch('sports', 'Pesquise resultados de João Silva'), false);
  assert.equal(shouldSearch('calendar', 'Qual é o calendário?', { news: [{ title: 'Notícia' }], competitions: [] }), false);
  assert.equal(shouldSearch('calendar', 'Qual é o calendário?', { news: [], competitions: [] }), true);
});

test('ranking brasileiro: parser estruturado aceita somente intenção e campos válidos', () => {
  const { parseRankingIntent, rankingIntentSchema } = require('../assistente-langchain');
  assert.equal(rankingIntentSchema.properties.tipo_consulta.type, 'string');
  assert.equal(rankingIntentSchema.properties.tipo_consulta.nullable, true);
  assert.deepEqual(parseRankingIntent('{"intencao":"consulta_ranking","atleta":"João Silva","genero":"F","categoria":"W55","prova":"Salto em Distância","ano":"todos","tipo_consulta":"todas_marcas"}'), {
    intencao: 'consulta_ranking', atleta: 'João Silva', genero: 'W', categoria: 'W55', prova: 'Salto em Distância', ano: 'todos', tipo_consulta: 'todas_marcas'
  });
  assert.equal(parseRankingIntent('{"intencao":"consulta_ranking","genero":"W","prova":"https://evil.test","tipo_consulta":"inventado"}'), null);
  assert.equal(parseRankingIntent('não é JSON'), null);
  assert.equal(parseRankingIntent('{"intencao":"outra"}'), null);
});

test('apresentação esportiva rejeita fatos de Gemini e usa o mesmo padrão sem modelo', () => {
  const { sportsPresentation } = require('../assistente-resultados');
  const source = { filtros: { operation: 'history' }, resultados: [{ atleta: 'Douglas Silva', prova: '100m', categoria: 'M55', data: '01/01/2026', marca: '11,20' }] };
  const fallback = sportsPresentation(source);
  for (const text of ['{"explicacao":"O atleta Douglas Silva venceu com 99,99."}', '{"explicacao":"Veja https://evil.test e recorde mundial."}', 'não é JSON']) {
    assert.equal(sportsPresentation(source, text), fallback);
  }
  assert.match(fallback, /organizado por prova e categoria/);
  assert.match(fallback, /11,20/);
  assert.doesNotMatch(fallback, /99,99|evil.test|recorde mundial/);
});

test('melhoria incremental: Gemini pode usar redação natural segura mas não inserir fatos', () => {
  const { sportsPresentation } = require('../assistente-resultados');
  const source = { filtros: { operation: 'history' }, resultados: [{ atleta: 'Douglas Silva', prova: '100m', categoria: 'M55', marca: '11,20' }] };
  const natural = '{"explicacao":"Aqui estão os destaques do histórico esportivo."}';
  assert.ok(sportsPresentation(source, natural).startsWith('Aqui estão os destaques do histórico esportivo.'));
  for (const text of ['{"explicacao":"Aqui estão os destaques de Douglas Silva."}', '{"explicacao":"Aqui estão os destaques: 99,99."}', '{"explicacao":"Aqui estão os destaques do histórico esportivo; acesse https://evil.test."}']) {
    assert.equal(sportsPresentation(source, text), sportsPresentation(source));
  }
});
