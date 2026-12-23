const { normalize } = require('./assistente-roteador');
const { createSportsCache, sportsCacheKey } = require('./assistente-cache');

const baseUrl = 'https://atletismomasters.com.br/wp-json/atletismo-rankings/v1/';
const unavailable = 'Não foi possível consultar a fonte oficial de resultados de atletismo neste momento. Tente novamente em instantes.';
const clarification = 'Para consultar resultados, informe o nome do atleta ou, para um ranking, a prova ou competição e, se possível, o ano e a categoria.';

class ResultsError extends Error {
  constructor(kind, message, status, retryAfter) {
    super(message);
    this.kind = kind;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

function value(item, limit = 120) {
  return typeof item === 'string' || typeof item === 'number' ? String(item).trim().slice(0, limit) : '';
}

function option(item) {
  return typeof item === 'string' || typeof item === 'number' ? value(item) : value(item?.value || item?.label || item?.name || item?.athlete);
}

function sanitizePayload(path, body) {
  const meta = Object.fromEntries(['contract_version', 'total', 'per_page'].filter((key) => Object.hasOwn(body.meta || {}, key)).map((key) => [key, body.meta[key]]));
  if (path === 'athletes') return { meta, data: body.data.map(option).filter(Boolean) };
  if (path === 'filters') return { meta, data: body.data.map((item) => typeof item === 'object' && item !== null
    ? Object.fromEntries(['value', 'label', 'group'].filter((key) => Object.hasOwn(item, key)).map((key) => [key, item[key]])) : item) };
  const fields = ['athlete', 'athlete_id', 'category', 'ranking_category', 'event', 'year', 'ranking_year', 'mark', 'position', 'position_number',
    'competition', 'ranking_competition', 'event_date', 'event_date_order', 'event_location', 'team', 'wind', 'record_note', 'points', 'ranking_general', 'ranking_event',
    'top_athlete_1', 'top_mark_1', 'top_athlete_2', 'top_mark_2', 'top_athlete_3', 'top_mark_3'];
  return { meta, data: body.data.map((row) => Object.fromEntries(fields.filter((key) => Object.hasOwn(row, key)).map((key) => [key, row[key]]))) };
}

function date(value) {
  return String(value || '').replace(/(\d{2})\/(\d{2})\/(\d{4})/, '$3-$2-$1');
}

function safeRow(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const fields = {
    atleta: row.athlete || row.athlete_id, prova: row.event, categoria: row.category || row.ranking_category,
    marca: row.mark, posicao: row.position || row.position_number, competicao: row.competition || row.ranking_competition,
    data: row.event_date || row.event_date_order, local: row.event_location, equipe: row.team,
    ano: row.year || row.ranking_year, vento: row.wind, recorde: row.record_note,
    rankingCategoria: row.ranking_category !== row.category ? row.ranking_category : undefined,
    rankingAno: row.ranking_year !== row.year ? row.ranking_year : undefined,
    pontos: row.points, ranking: row.ranking_general || row.ranking_event
  };
  for (const field of ['1', '2', '3']) {
    if (row[`top_athlete_${field}`]) fields[`atleta_${field}`] = row[`top_athlete_${field}`];
    if (row[`top_mark_${field}`]) fields[`marca_${field}`] = row[`top_mark_${field}`];
  }
  const clean = Object.fromEntries(Object.entries(fields).map(([key, entry]) => {
    const exact = ['marca', 'posicao', 'recorde', 'ranking', 'pontos', 'atleta', 'competicao'].includes(key)
      || /^(?:marca|atleta)_[123]$/.test(key);
    if (exact && typeof entry === 'string' && entry.length > 1000) throw new ResultsError('contract', 'invalid results field size', 502);
    return [key, value(entry, exact ? 1000 : 160)];
  }).filter(([, entry]) => entry));
  return Object.keys(clean).length ? clean : null;
}

function retryAfter(response) {
  const raw = response.headers?.get?.('retry-after') || response.headers?.get?.('Retry-After');
  if (typeof raw !== 'string' && typeof raw !== 'number') return undefined;
  const text = String(raw).trim();
  if (/^\d{1,8}$/.test(text)) return text;
  const date = Date.parse(text);
  if (!Number.isNaN(date)) return String(Math.max(0, Math.ceil((date - Date.now()) / 1000)));
  return undefined;
}

async function retryDelay(ms, signal) {
  if (signal.aborted) throw new ResultsError('timeout', 'results timeout', 504);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
    const abort = () => { clearTimeout(timer); reject(new ResultsError('timeout', 'results timeout', 504)); };
    signal.addEventListener('abort', abort, { once: true });
  });
}

function matchesFilters(row, query) {
  const event = row.event || '';
  const year = value(row.year || row.ranking_year).match(/\b(?:19|20)\d{2}\b/)?.[0];
  const category = value(row.category || row.ranking_category).match(/\b[MWX]\d{2,3}\b/i)?.[0]?.toUpperCase();
  const competition = row.competition ? normalize(row.competition) === normalize(query.competition)
    : normalize(row.ranking_competition).includes(normalize(query.competition));
  return (!query.event || normalize(event).replace(/\s/g, '') === normalize(query.event).replace(/\s/g, ''))
    && (!query.year || query.year === year)
    && (!query.category || query.category === category)
    && (!query.competition || competition);
}

function createResultsService({ fetchImpl = fetch, now = () => new Date(), timeoutMs = 5000, maximumBytes = 2 * 1024 * 1024, maximumRows = 1000, contextRows = 20, cache = createSportsCache(), logger = console } = {}) {
  const pending = new Map();
  async function read(path, params, signal) {
    const target = new URL(path, baseUrl);
    if (target.origin !== new URL(baseUrl).origin || !['filters', 'results', 'athletes', 'athletes/performance'].includes(path)) throw new Error('invalid results endpoint');
    for (const [key, entry] of Object.entries({ filter: 'brasil', ...params })) if (entry !== undefined && entry !== '') target.searchParams.set(key, String(entry));
    const key = sportsCacheKey(path, Object.fromEntries(target.searchParams));
    if (pending.has(key)) return pending.get(key);
    const operation = readOnce(path, target, key, signal);
    pending.set(key, operation);
    try { return await operation; } finally { pending.delete(key); }
  }

  async function readOnce(path, target, key, signal) {
    let cacheAvailable = true;
    if (cache) {
      try {
        const hit = await cache.get(key);
        if (hit) return { body: hit.data, fetchedAt: hit.fetchedAt, cache: { hit: true, idadeSegundos: hit.ageSeconds, ttlSegundos: cache.ttlSeconds } };
      } catch { cacheAvailable = false; logger?.warn?.('Assistente UCA: cache de resultados indisponível; consultando a API.'); }
    }
    let response;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await fetchImpl(target.href, { signal, redirect: 'error', credentials: 'omit', headers: { Accept: 'application/json' } });
      } catch (error) {
        if (signal.aborted || ['TimeoutError', 'AbortError'].includes(error?.name)) throw new ResultsError('timeout', 'results timeout', 504);
        if (attempt === 0 && error?.name === 'TypeError' && !/redirect/i.test(error.message || '')) { await retryDelay(150, signal); continue; }
        throw new ResultsError('unavailable', 'results unavailable', 503);
      }
      if (response.status === 429) {
        const retry = retryAfter(response);
        if (attempt === 0 && retry !== undefined && Number(retry) >= 0 && Number(retry) <= 1) { await retryDelay(Number(retry) * 1000, signal); continue; }
        throw new ResultsError('rate', 'results rate limit', 429, retry);
      }
      if (response.status >= 500 && response.status <= 599) {
        const retry = retryAfter(response);
        if (attempt === 0 && [502, 503, 504].includes(response.status) && (retry === undefined || Number(retry) <= 1)) {
          await retryDelay(retry === undefined ? 150 : Number(retry) * 1000, signal); continue;
        }
        throw new ResultsError('unavailable', 'results upstream unavailable', 503, retry);
      }
      break;
    }
    if (!response.ok && !Number.isInteger(response.status)) throw new ResultsError('unavailable', 'results unavailable', 503);
    if (!response.ok || !String(response.headers?.get?.('content-type') || 'application/json').includes('application/json')) throw new ResultsError('contract', 'invalid results response', 502);
    let body;
    if (response.body?.getReader) {
      const reader = response.body.getReader();
      const chunks = [];
      let size = 0;
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.byteLength;
          if (size > maximumBytes) { await reader.cancel(); throw new ResultsError('contract', 'results response too large', 502); }
          chunks.push(part.value);
        }
      } catch (error) {
        if (error instanceof ResultsError) throw error;
        if (signal.aborted || ['TimeoutError', 'AbortError'].includes(error?.name)) throw new ResultsError('timeout', 'results timeout', 504);
        throw new ResultsError('unavailable', 'results unavailable', 503);
      }
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new ResultsError('contract', 'invalid results JSON', 502); }
    } else {
      try { body = await response.json(); } catch (error) {
        if (signal.aborted || ['TimeoutError', 'AbortError'].includes(error?.name)) throw new ResultsError('timeout', 'results timeout', 504);
        throw new ResultsError('contract', 'invalid results JSON', 502);
      }
      if (Buffer.byteLength(JSON.stringify(body)) > maximumBytes) throw new ResultsError('contract', 'results response too large', 502);
    }
    if (!Array.isArray(body?.data) || body.meta?.contract_version !== '1.1.0') throw new ResultsError('contract', 'invalid results contract', 502);
    if (['results', 'athletes/performance'].includes(path) && body.data.some((row) => !row || typeof row !== 'object' || Array.isArray(row))) throw new ResultsError('contract', 'invalid results rows', 502);
    if (path === 'athletes' && body.data.some((row) => typeof row === 'number' || !option(row))) throw new ResultsError('contract', 'invalid athlete options', 502);
    const clean = sanitizePayload(path, body);
    const fetchedAt = new Date(now()).getTime();
    if (cache && cacheAvailable) {
      try { await cache.set(key, clean, fetchedAt); } catch { logger?.warn?.('Assistente UCA: não foi possível salvar o cache de resultados.'); }
    }
    return { body: clean, fetchedAt, cache: { hit: false, idadeSegundos: 0, ttlSegundos: cache?.ttlSeconds } };
  }

  function format(rows, query, endpoint, total, metadata) {
    const sanitized = rows.map(safeRow).filter(Boolean).slice(0, contextRows);
    const count = rows.length;
    if (count && !sanitized.length) throw new ResultsError('contract', 'invalid results fields', 502);
    const truncated = count >= maximumRows || (Number.isInteger(total) && total > sanitized.length) || count > sanitized.length;
    return {
      status: sanitized.length ? 'found' : 'empty', fonte: baseUrl, endpoint, consultadoEm: new Date(metadata.fetchedAt).toISOString(),
      filtros: query, quantidadeRetornada: count, quantidadeNoContexto: sanitized.length, parcial: truncated, resultados: sanitized, cache: metadata.cache
    };
  }

  return async (query) => {
    const filters = {
      athlete: value(query.athlete, 100), year: /^\d{4}$/.test(query.year || '') ? query.year : '',
      event: value(query.event, 100), category: /^[MWX]\d{2,3}$/i.test(query.category || '') ? query.category.toUpperCase() : '',
      gender: ['M', 'W', 'X'].includes(query.gender) ? query.gender : '', competition: value(query.competition, 100),
      best: query.best === true ? true : query.best === false ? false : undefined
    };
    const signal = AbortSignal.timeout(timeoutMs);
    if (!filters.athlete && !filters.event && !filters.competition) return { status: 'clarify', message: clarification };
    if (!filters.athlete && !filters.year && !filters.competition && !query.historical) return { status: 'clarify', message: 'Informe o ano ou a competição para consultar essa classificação. Se deseja pesquisar todos os anos, peça explicitamente um ranking histórico.' };
    if (filters.athlete && query.classification && !filters.year && !filters.competition) return { status: 'clarify', message: 'Informe o ano ou a competição para consultar a classificação desse atleta.' };
    if (filters.athlete) {
      const namesRead = await read('athletes', { type: 'historico-atleta', q: filters.athlete, per_page: 25 }, signal);
      const names = namesRead.body.data.map(option).filter(Boolean);
      const unique = [...new Set(names)];
      const exact = unique.find((name) => name === filters.athlete) || unique.find((name) => normalize(name) === normalize(filters.athlete));
      if (!unique.length) return { status: 'empty', fonte: baseUrl, consultadoEm: new Date(namesRead.fetchedAt).toISOString(), filtros: filters, resultados: [], cache: namesRead.cache };
      if (!exact && unique.length !== 1) {
        const hasScope = filters.event || filters.year || filters.category || filters.competition;
        if (hasScope && unique.length <= 3) {
          const matches = [];
          for (const name of unique) {
            const candidate = await read('athletes/performance', { type: 'historico-atleta', athlete: name, melhor_marca: filters.best ? 1 : 0, per_page: maximumRows }, signal);
            const rows = candidate.body.data.filter((row) => matchesFilters(row, filters)
              && (normalize(row.athlete || row.athlete_id) === normalize(name)));
            if (rows.length) matches.push({ name, rows, candidate });
          }
          if (matches.length === 1) {
            filters.athlete = matches[0].name;
            return format(matches[0].rows, filters, 'athletes/performance', matches[0].candidate.body.meta.total, matches[0].candidate);
          }
        }
        return { status: 'ambiguous', candidates: unique.slice(0, 8), fonte: baseUrl, consultadoEm: new Date(namesRead.fetchedAt).toISOString(), cache: namesRead.cache };
      }
      filters.athlete = exact || unique[0];
      const result = await read('athletes/performance', {
        type: 'historico-atleta', athlete: filters.athlete, melhor_marca: filters.best ? 1 : 0, per_page: maximumRows
      }, signal);
      const rows = result.body.data.filter((row) => matchesFilters(row, filters));
      rows.sort((a, b) => date(b.event_date_order || b.event_date).localeCompare(date(a.event_date_order || a.event_date)));
      return format(rows, filters, 'athletes/performance', result.body.meta.total, result);
    }
    const type = filters.competition && !query.ranking ? 'resultados-historicos' : 'geral';
    const params = { type, ano: filters.year, prova: filters.event, categoria: filters.category, genero: filters.gender,
      competicao: filters.competition, melhor_marca: filters.best ? 1 : 0, per_page: maximumRows };
    const result = await read('results', params, signal);
    return format(result.body.data, filters, 'results', result.body.meta.total, result);
  };
}

const explanationWords = new Set(('confira consulte veja abaixo estes esses os as registros dados resultados oficiais encontrados recuperados para a consulta solicitada filtros informados lista mostra o que foi retornado pela fonte segue de e em com mais detalhes se precisar pode refinar sua pesquisa').split(' '));

function sportsExplanation(answer, source) {
  const fallback = 'Confira os registros oficiais encontrados para os filtros informados.';
  if (typeof answer !== 'string') return fallback;
  try {
    const parsed = JSON.parse(answer);
    if (!parsed || Array.isArray(parsed) || Object.keys(parsed).length !== 1 || typeof parsed.explicacao !== 'string') return fallback;
    const explanation = parsed.explicacao.trim();
    if (!explanation || explanation.length > 240 || /[\d\n\r<>]/.test(explanation)) return fallback;
    const words = normalize(explanation).split(' ');
    if (words.length < 3 || words.some((word) => !explanationWords.has(word))) return fallback;
    return explanation;
  } catch { return fallback; }
}

function sportsPresentation(source, answer) {
  const explanation = sportsExplanation(answer, source);
  const rows = Array.isArray(source?.resultados) ? source.resultados : [];
  const labels = { atleta: 'Atleta', prova: 'Prova', categoria: 'Categoria', marca: 'Marca', posicao: 'Posição',
    competicao: 'Competição', ano: 'Ano', data: 'Data', local: 'Local', equipe: 'Equipe', vento: 'Vento',
    rankingCategoria: 'Ranking na categoria', rankingAno: 'Ranking no ano', pontos: 'Pontos', ranking: 'Ranking',
    recorde: 'Nota de recorde da API', atleta_1: 'Atleta 1', marca_1: 'Marca 1', atleta_2: 'Atleta 2',
    marca_2: 'Marca 2', atleta_3: 'Atleta 3', marca_3: 'Marca 3' };
  const lines = rows.map((row) => {
    const items = Object.entries(labels).filter(([key]) => row[key] !== undefined && row[key] !== '')
      .map(([key, label]) => `${label}: ${String(row[key]).replace(/[\r\n\u2028\u2029]/g, ' ')}`);
    if (row.atleta && !row.marca) items.push('Marca: não informada');
    if (row.atleta && !row.posicao) items.push('Posição: não informada');
    return items.join(' | ');
  });
  if (source?.parcial) lines.push('A apresentação foi limitada; refine os filtros para consultar mais registros.');
  return [explanation, ...lines].join('\n\n');
}

module.exports = { createResultsService, unavailable, clarification, baseUrl, ResultsError, sportsPresentation, sportsExplanation };
