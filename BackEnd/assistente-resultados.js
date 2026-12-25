const { normalize } = require('./assistente-roteador');
const { createSportsCache, sportsCacheKey } = require('./assistente-cache');
const { category: categoryValue, year: yearValue, position, ranked, mark, isTeam, dateOrder, deduplicate, statistics, displayMark, formattedNumber } = require('./assistente-estatisticas');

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

function roster(item) {
  if (typeof item === 'string') return item.trim().slice(0, 1000);
  if (!Array.isArray(item)) return '';
  return item.map((entry) => typeof entry === 'string' ? entry.trim() : option(entry)).filter(Boolean).join(', ').slice(0, 1000);
}

function sanitizePayload(path, body) {
  const meta = Object.fromEntries(['contract_version', 'total', 'per_page', 'page', 'total_pages', 'pages', 'next_page', 'has_more'].filter((key) => Object.hasOwn(body.meta || {}, key)).map((key) => [key, body.meta[key]]));
  if (['results', 'athletes/performance'].includes(path)) meta.sports_schema = 2;
  if (path === 'athletes') return { meta, data: body.data.map(option).filter(Boolean) };
  if (path === 'filters') return { meta, data: body.data.map((item) => typeof item === 'object' && item !== null
    ? Object.fromEntries(['value', 'label', 'group'].filter((key) => Object.hasOwn(item, key)).map((key) => [key, item[key]])) : item) };
  const fields = ['athlete', 'athlete_id', 'category', 'ranking_category', 'event', 'year', 'ranking_year', 'mark', 'position', 'position_number',
    'competition', 'ranking_competition', 'event_date', 'event_date_order', 'event_location', 'team', 'wind', 'record_note', 'points', 'ranking_general', 'ranking_event',
    'top_athlete_1', 'top_mark_1', 'top_athlete_2', 'top_mark_2', 'top_athlete_3', 'top_mark_3',
    'id', 'result_id', 'performance_id', 'record_id', 'is_team', 'athletes', 'original_mark', 'mark_order', 'event_order', 'competition_type', 'entity',
    'environment', 'timing', 'ranking_wind', 'edition', 'ranking_historical', 'ranking_history', 'ranking_position', 'ranking_category_position', 'ranking_year_position',
    'origin', 'source', 'source_url'];
  return { meta, data: body.data.map((row) => Object.fromEntries(fields.filter((key) => Object.hasOwn(row, key)).map((key) => [key, row[key]]))) };
}

function safeRow(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const collective = isTeam(row);
  const fields = {
    atleta: collective ? undefined : row.athlete || row.athlete_id, prova: row.event, categoria: row.category || row.ranking_category,
    marca: row.mark, posicao: row.position || row.position_number, competicao: row.competition || row.ranking_competition,
    data: row.event_date || row.event_date_order, local: row.event_location, equipe: row.team,
    ano: row.year || row.ranking_year, vento: row.wind, recorde: row.record_note,
    id: row.id ?? row.result_id ?? row.performance_id ?? row.record_id, idAtleta: row.athlete_id,
    coletivo: row.is_team ?? (collective ? true : undefined), atletas: roster(row.athletes),
    categoriaRanking: row.ranking_category, anoRanking: row.ranking_year, categoriaRankingOriginal: row.ranking_category, anoRankingOriginal: row.ranking_year,
    rankingCategoria: ranked(row.ranking_category) ?? row.ranking_category_position,
    rankingAno: ranked(row.ranking_year) ?? row.ranking_year_position,
    rankingGeral: row.ranking_general, rankingProva: row.ranking_event, rankingHistorico: row.ranking_historical || row.ranking_history,
    rankingPosicao: row.ranking_position, pontos: row.points, ranking: row.ranking_general || row.ranking_event,
    marcaOriginal: row.original_mark, marcaOrdenacao: row.mark_order, ordemProva: row.event_order,
    competicaoRanking: row.ranking_competition, tipoCompeticao: row.competition_type, entidade: row.entity,
    ambiente: row.environment, cronometragem: row.timing, ventoRanking: row.ranking_wind, edicao: row.edition,
    dataOrdenacao: row.event_date_order, origem: row.origin || row.source, fonteRegistro: safeSource(row.source_url)
  };
  if (fields.categoria) fields.categoria = categoryValue(fields.categoria) || fields.categoria;
  if (fields.ano) fields.ano = yearValue(fields.ano) || fields.ano;
  if (fields.categoriaRanking) fields.categoriaRanking = categoryValue(fields.categoriaRanking) || fields.categoriaRanking;
  if (fields.anoRanking) fields.anoRanking = yearValue(fields.anoRanking) || fields.anoRanking;
  if (collective && fields.atletas) fields.integrantes = fields.atletas;
  if (collective && !fields.atletas && row.athlete) fields.integrantes = roster(row.athlete);
  for (const field of ['1', '2', '3']) {
    if (row[`top_athlete_${field}`]) fields[`atleta_${field}`] = row[`top_athlete_${field}`];
    if (row[`top_mark_${field}`]) fields[`marca_${field}`] = row[`top_mark_${field}`];
  }
  const clean = Object.fromEntries(Object.entries(fields).map(([key, entry]) => {
    const exact = ['marca', 'posicao', 'recorde', 'ranking', 'pontos', 'atleta', 'competicao', 'atletas', 'integrantes'].includes(key)
      || /^(?:marca|atleta)_[123]$/.test(key);
    if (exact && typeof entry === 'string' && entry.length > 1000) throw new ResultsError('contract', 'invalid results field size', 502);
    return [key, value(entry, exact ? 1000 : 160)];
  }).filter(([, entry]) => entry));
  return Object.keys(clean).length ? clean : null;
}

function safeSource(value) {
  if (typeof value !== 'string') return '';
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; }
  catch { return ''; }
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
  const year = yearValue(row.year || row.ranking_year);
  const category = categoryValue(row.category || row.ranking_category);
  const competition = query.competition && [row.competition, row.ranking_competition].some((entry) => entry && normalize(entry).includes(normalize(query.competition)));
  const team = query.team && normalize(row.team) === normalize(query.team) || query.team && normalize(row.team).split(' ').includes(normalize(query.team));
  return (!query.event || normalize(event).replace(/\s/g, '') === normalize(query.event).replace(/\s/g, ''))
    && (!query.year || query.year === year)
    && (!query.category || query.category === category)
    && (!query.competition || competition) && (!query.team || team)
    && (!query.gender || !category || category[0] === query.gender);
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
        if (hit && (['results', 'athletes/performance'].includes(path) && hit.data?.meta?.sports_schema !== 2)) {
          logger?.warn?.('Assistente UCA: cache esportivo antigo; consultando a API.');
        } else if (hit) return { body: hit.data, fetchedAt: hit.fetchedAt, cache: { hit: true, idadeSegundos: hit.ageSeconds, ttlSegundos: cache.ttlSeconds } };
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

  function format(rows, query, endpoint, total, metadata, rankingPool) {
    const all = deduplicate(rows);
    const sanitizedAll = all.map(safeRow).filter(Boolean);
    const sanitized = sanitizedAll.slice(0, contextRows);
    const count = all.length;
    if (count && !sanitized.length) throw new ResultsError('contract', 'invalid results fields', 502);
    const coverageCount = rankingPool ? deduplicate(rankingPool).length : count;
    const coveragePartial = Boolean(metadata?.partial || coverageCount >= maximumRows || (Number.isInteger(total) && total > coverageCount));
    const presentationPartial = count > sanitized.length;
    const truncated = coveragePartial || presentationPartial;
    const stats = statistics(sanitizedAll, query);
    if (query.operation === 'count' && query.athlete) {
      stats.quantidadeAtletas = 1;
      stats.participacoes = stats.participacoes.filter((entry) => normalize(entry.atleta) === normalize(query.athlete));
    }
    const ranking = rankingRows(rankingPool ? rankingPool.map(safeRow).filter(Boolean) : sanitizedAll, query);
    return {
      status: sanitized.length ? 'found' : 'empty', fonte: baseUrl, endpoint, consultadoEm: new Date(metadata.fetchedAt).toISOString(),
      filtros: query, quantidadeRetornada: count, quantidadeNoContexto: sanitized.length, parcial: truncated,
      coberturaParcial: coveragePartial, apresentacaoParcial: presentationPartial, resultados: sanitized,
      ...(query.operation || query.team || query.ranking || query.best ? { estatisticas: stats } : {}),
      ...(ranking.length ? { ranking } : {}), ...(query.operation === 'relay' ? { revezamentos: relayTeams(sanitizedAll) } : {}), cache: metadata.cache
    };
  }

  async function readRows(path, params, signal) {
    const first = await read(path, params, signal);
    const rows = [...first.body.data];
    const meta = first.body.meta;
    const total = Number(meta.total);
    const pages = Number(meta.total_pages || meta.pages);
    const size = Number(meta.per_page) || rows.length;
    const limit = Number.isInteger(pages) && pages > 0 ? Math.min(pages, 10) : Number.isInteger(total) && total > 0 && size > 0 ? Math.min(Math.ceil(total / size), 10) : 1;
    if (meta.has_more === true || Number(meta.next_page) > 1) {
      if (limit === 1 && size > 0) {
        const next = await read(path, { ...params, page: Number(meta.next_page) > 1 ? Number(meta.next_page) : 2 }, signal);
        if (!next.body.data.length || JSON.stringify(next.body.data) === JSON.stringify(first.body.data)) return { ...first, body: { ...first.body, data: rows }, partial: true };
        rows.push(...next.body.data);
        return { ...first, body: { ...first.body, data: rows.slice(0, maximumRows) }, partial: true };
      }
    }
    if (limit > 1) {
      for (let page = 2; page <= limit && rows.length < maximumRows; page++) {
        const next = await read(path, { ...params, page }, signal);
        if (!next.body.data.length || JSON.stringify(next.body.data) === JSON.stringify(first.body.data)) return { ...first, body: { ...first.body, data: rows }, partial: true };
        rows.push(...next.body.data);
        if (next.body.data.length < size) break;
      }
    }
    const partial = rows.length >= maximumRows || Number.isInteger(total) && total > rows.length || Number.isInteger(pages) && pages > limit;
    return { ...first, body: { ...first.body, data: rows.slice(0, maximumRows) }, partial };
  }

  return async (query) => {
    const filters = {
      athlete: value(query.athlete, 100), year: /^\d{4}$/.test(query.year || '') ? query.year : '',
      event: value(query.event, 100), category: /^[MWX]\d{2,3}$/i.test(query.category || '') ? query.category.toUpperCase() : '',
      gender: ['M', 'W', 'X'].includes(query.gender) ? query.gender : '', competition: value(query.competition, 100),
      best: query.best === true ? true : query.best === false ? false : undefined,
      ...(query.athletes?.length ? { athletes: query.athletes.slice(0, 2).map((name) => value(name, 100)).filter(Boolean) } : {}),
      ...(query.team ? { team: value(query.team, 100) } : {}),
      ...(query.operation ? { operation: query.operation } : {}),
      ...(query.groupBy ? { groupBy: query.groupBy } : {}),
      ...(query.comparisonScope ? { comparisonScope: query.comparisonScope } : {}),
      ...(query.ranking ? { ranking: true } : {}), ...(query.historical ? { historical: true } : {}),
      ...(query.classification ? { classification: true } : {}),
      ...(Number.isInteger(query.top) && query.top > 0 && query.top <= 100 ? { top: query.top } : {})
    };
    const signal = AbortSignal.timeout(timeoutMs);
    if (query.operation === 'compare' && query.comparisonScope === 'competitions') {
      if (!filters.athlete || !filters.event) return { status: 'clarify', message: 'Informe o atleta e a prova para comparar os resultados entre competições.' };
      return retrieveAthlete(filters, query, signal);
    }
    if (query.operation === 'compare' && (!filters.athletes || filters.athletes.length !== 2)) return { status: 'clarify', message: 'Informe os nomes dos dois atletas para comparar, por exemplo: compare João Silva e Maria Souza.' };
    if (query.operation === 'compare' && filters.athletes) {
      if (!filters.event) return { status: 'clarify', message: 'Informe a prova para comparar os dois atletas sem misturar modalidades.' };
      const comparisons = [];
      for (const name of filters.athletes) {
        const individual = await retrieveAthlete({ ...filters, athlete: name, athletes: undefined }, query, signal);
        if (individual.status !== 'found') return individual;
        comparisons.push(individual);
      }
      const rows = comparisons.flatMap((entry) => entry.resultados);
      return { ...comparisons[0], filtros: filters, resultados: rows, quantidadeRetornada: rows.length, quantidadeNoContexto: rows.length,
        parcial: comparisons.some((entry) => entry.parcial), estatisticas: statistics(comparisons.flatMap((entry) => entry.estatisticas?.escopos?.filter((scope) => !scope.coletivo).map((scope) => scope.melhor) || []), filters), comparacao: comparisons.map((entry) => ({
          atleta: entry.filtros.athlete, resultados: entry.resultados, estatisticas: entry.estatisticas, fonte: entry.fonte, consultadoEm: entry.consultadoEm, cache: entry.cache
        })) };
    }
    if (query.operation === 'count' && !filters.athlete && !filters.event && !filters.competition && !filters.team && !filters.year) return { status: 'clarify', message: 'Informe o ano ou a competição para contar as participações sem misturar períodos.' };
    if (query.operation === 'evolution' && !filters.athlete && !filters.event && !filters.competition && !filters.year) return { status: 'clarify', message: 'Informe o ano e, se possível, a prova para consultar quem melhorou as marcas.' };
    if (!filters.athlete && !filters.event && !filters.competition && !filters.team && !(['count', 'evolution'].includes(query.operation) && filters.year)) return { status: 'clarify', message: clarification };
    if (!filters.athlete && !filters.year && !filters.competition && !query.historical && !query.explicitBest && !filters.team && (query.ranking || query.winner || query.classification)) return { status: 'clarify', message: 'Informe o ano ou a competição para consultar essa classificação. Se deseja pesquisar todos os anos, peça explicitamente um ranking histórico.' };
    if (filters.athlete && query.classification && !filters.year && !filters.competition) return { status: 'clarify', message: 'Informe o ano ou a competição para consultar a classificação desse atleta.' };
    if (filters.athlete) {
      return retrieveAthlete(filters, query, signal);
    }
    if (filters.team && !filters.event && !filters.competition && !filters.year) filters.year = String(new Date(now()).getFullYear());
    const type = filters.competition && !query.ranking ? 'resultados-historicos' : 'geral';
    const params = { type, ano: filters.year, prova: filters.event, categoria: filters.category, genero: filters.gender,
      competicao: filters.competition, melhor_marca: apiBest(query), per_page: maximumRows };
    const result = await readRows('results', params, signal);
    const pool = result.body.data.filter((row) => matchesFilters(row, filters.team && query.ranking ? { ...filters, team: '' } : filters));
    const rows = filters.team && query.ranking ? pool.filter((row) => matchesFilters(row, filters)) : pool;
    return format(rows, filters, 'results', result.body.meta.total, result, filters.team && query.ranking ? pool : undefined);

    async function retrieveAthlete(filters, query, signal) {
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
            const candidate = await readRows('athletes/performance', { type: 'historico-atleta', athlete: name, melhor_marca: apiBest(query), per_page: maximumRows }, signal);
            const rows = candidate.body.data.filter((row) => matchesFilters(row, filters)
              && (normalize(row.athlete || row.athlete_id) === normalize(name) || isTeam(row) && normalize(row.athletes || row.athlete).includes(normalize(name))));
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
      const result = await readRows('athletes/performance', {
        type: 'historico-atleta', athlete: filters.athlete, melhor_marca: apiBest(query), per_page: maximumRows
      }, signal);
      const rows = result.body.data.filter((row) => matchesFilters(row, filters) && (query.operation !== 'compare' || !isTeam(row)));
      if (query.operation === 'classification' || query.classification) rows.sort((a, b) => (position(a.position || a.position_number) ?? Infinity) - (position(b.position || b.position_number) ?? Infinity));
      else if (query.operation === 'history') rows.sort((a, b) => yearValue(b.year || b.ranking_year).localeCompare(yearValue(a.year || a.ranking_year))
        || normalize(a.event).localeCompare(normalize(b.event)) || categoryValue(a.category || a.ranking_category).localeCompare(categoryValue(b.category || b.ranking_category))
        || dateOrder(b).localeCompare(dateOrder(a)));
      else rows.sort((a, b) => dateOrder(b).localeCompare(dateOrder(a)));
      return format(rows, filters, 'athletes/performance', result.body.meta.total, result);
    }
  };
}

function apiBest(query) {
  return query.ranking && !query.athlete && !query.team && !query.top && !query.historical && (!query.operation || query.operation === 'ranking') ? 1 : 0;
}

function rankingRows(rows, query) {
  if (!query.ranking) return [];
  const groups = new Map();
  for (const row of rows) {
    const key = [normalize(row.prova), row.categoria || '', query.historical ? '' : row.ano || ''].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const output = [];
  for (const group of groups.values()) {
    const explicit = (row) => query.historical ? row.rankingHistorico : query.year ? row.rankingAno : row.rankingCategoria;
    const official = group.every((row) => Number.isInteger(Number(explicit(row))) && explicit(row) !== undefined && explicit(row) !== '');
    const ordered = [...group].sort((left, right) => {
      if (official) return Number(explicit(left)) - Number(explicit(right));
      const a = mark(left);
      const b = mark(right);
      if (!a || !b) return 0;
      return a.type === 'distance' ? b.number - a.number : a.number - b.number;
    });
    const seen = new Set();
    let index = 0;
    let previousMark; let previousPosition;
    for (const row of ordered) {
      if (row.atleta && seen.has(row.atleta)) continue;
      if (row.atleta) seen.add(row.atleta);
      index++;
      if (query.top && groups.size > 1 && index > query.top) break;
      const calculable = mark(row);
      const rank = official ? Number(explicit(row)) : calculable ? previousMark === calculable.number ? previousPosition : index : null;
      if (calculable) { previousMark = calculable.number; previousPosition = rank; }
      output.push({ ...row, posicaoRanking: rank,
        origemRanking: official ? 'API' : calculable ? 'calculado entre os resultados recuperados' : 'não informado pela API' });
    }
  }
  const members = new Map();
  if (query.team) for (const row of rows) {
    if (!matchesFilters({ team: row.equipe }, { team: query.team }) || !row.atleta) continue;
    const name = normalize(row.atleta);
    const current = members.get(name);
    const currentMark = current && mark(current);
    const nextMark = mark(row);
    if (!current || nextMark && (!currentMark || nextMark.type === 'distance' ? nextMark.number > currentMark.number : nextMark.number < currentMark.number)) members.set(name, row);
  }
  const scoped = query.team ? output.filter((row) => members.has(normalize(row.atleta))).map((row) => {
    const teamRow = members.get(normalize(row.atleta));
    return { ...row, equipeRanking: row.equipe, marcaEquipe: teamRow.marca, competicaoEquipe: teamRow.competicao };
  }) : output;
  if (query.top) return scoped.filter((row) => row.posicaoRanking !== null && row.posicaoRanking <= query.top);
  return scoped;
}

function relayTeams(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!isTeam(row)) continue;
    const team = row.equipe || '';
    const key = team ? JSON.stringify([normalize(row.prova), team, row.ano, row.competicao, row.dataOrdenacao || row.data,
      row.marcaOrdenacao || row.marcaOriginal || row.marca, row.posicao]) : `individual:${row.id || row.idAtleta || row.integrantes || row.atleta}`;
    if (!groups.has(key)) groups.set(key, { prova: row.prova, equipe: team, ano: row.ano, competicao: row.competicao, data: row.data, local: row.local,
      marca: row.marca, posicao: row.posicao, categorias: new Set(), integrantes: new Set() });
    const entry = groups.get(key);
    if (row.categoria) entry.categorias.add(row.categoria);
    const names = row.integrantes || row.atletas || row.idAtleta || row.atleta || '';
    for (const name of names.split(/,\s*/)) {
      const clean = name.trim();
      if (clean) entry.integrantes.add(/\([MWX]\d{2,3}\)$/iu.test(clean) || !row.categoria || names.includes(',') ? clean : `${clean} (${row.categoria})`);
    }
  }
  return [...groups.values()].slice(0, 20).map((entry) => ({ ...entry, categorias: [...entry.categorias], integrantes: [...entry.integrantes] }));
}

const explanationWords = new Set(('confira consulte veja abaixo estes esses os as registros dados resultados oficiais encontrados recuperados para a consulta solicitada filtros informados lista mostra o que foi retornado pela fonte segue de e em com mais detalhes se precisar pode refinar sua pesquisa melhor marca demais comparacao evolucao media quantidade competicoes equipe revezamento integrantes resultados historico ranking classificacao registrada prova categoria informadas esta apresentada nos consultados no sistema').split(' '));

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
    categoriaRanking: 'Categoria do ranking', rankingCategoria: 'Ranking na categoria', anoRanking: 'Ano do ranking',
    rankingAno: 'Ranking no ano', rankingGeral: 'Ranking geral', rankingProva: 'Ranking da prova',
    rankingHistorico: 'Ranking histórico', pontos: 'Pontos', ranking: 'Ranking',
    recorde: 'Nota de recorde da API', origem: 'Origem do registro', fonteRegistro: 'Fonte do registro', atleta_1: 'Atleta 1', marca_1: 'Marca 1', atleta_2: 'Atleta 2',
    marca_2: 'Marca 2', atleta_3: 'Atleta 3', marca_3: 'Marca 3', integrantes: 'Integrantes da equipe' };
  const operation = source?.filtros?.operation;
  const stats = source?.estatisticas;
  const lines = [];
  if (operation === 'best' && source.filtros?.groupBy && stats) {
    const grouped = source.filtros.groupBy === 'year' ? stats.melhorPorAno : source.filtros.groupBy === 'category' ? stats.melhorPorCategoria : stats.melhorPorCompeticao;
    lines.push('MELHOR MARCA POR ' + (source.filtros.groupBy === 'year' ? 'ANO' : source.filtros.groupBy === 'category' ? 'CATEGORIA' : 'COMPETIÇÃO'));
    for (const entry of grouped || []) lines.push(`${entry.melhor.ano || 'Ano não informado'} — ${entry.melhor.prova || 'Prova não informada'}${entry.melhor.categoria ? ` ${entry.melhor.categoria}` : ''}${entry.melhor.competicao ? ` — ${entry.melhor.competicao}` : ''}: ${displayMark(entry.melhor)}.`);
  } else if (operation === 'best' && stats?.escopos?.length === 1) {
    const scope = stats.escopos[0]; const best = scope.melhor;
    lines.push(`RESULTADO — ${String(scope.prova).toUpperCase()}${scope.categoria ? ` ${scope.categoria}` : ''}`);
    if (best.atleta && !isTeam(best)) lines.push(`Atleta: ${best.atleta}.`);
    if (best.equipe) lines.push(`Equipe: ${best.equipe}.`);
    const parsed = mark(best);
    lines.push(`Melhor marca localizada: ${parsed ? formattedNumber(parsed.number, parsed.type) : displayMark(best)}.`);
    if (best.competicao) lines.push(`Competição: ${best.competicao}.`);
    if (best.data) lines.push(`Data: ${best.data}.`);
    if (best.local) lines.push(`Local: ${best.local}.`);
    if (best.posicao) lines.push(`Posição: ${best.posicao}.`);
    if (best.vento) lines.push(`Vento: ${best.vento}.`);
    lines.push(`Conclusão: entre os resultados recuperados pela consulta, a melhor marca foi ${parsed ? formattedNumber(parsed.number, parsed.type) : displayMark(best)}.`);
    const others = rows.filter((row) => row !== best && (row.id && best.id ? row.id !== best.id
      : row.competicao !== best.competicao || row.marca !== best.marca || row.data !== best.data || row.vento !== best.vento));
    if (others.length) lines.push(`Outros resultados encontrados${source.filtros?.year ? ` em ${source.filtros.year}` : ''}:\n${others.map((row) => `- ${row.competicao || 'Competição não informada'}: ${displayMark(row) || 'marca não informada'}${row.vento ? `; vento: ${row.vento}` : ''}.`).join('\n')}`);
  } else if (operation === 'compare' && source.comparacao?.length) {
    lines.push('COMPARAÇÃO ENTRE ATLETAS');
    for (const entry of source.comparacao) {
      const scopes = entry.estatisticas?.escopos?.filter((item) => !item.coletivo) || [];
      if (!scopes.length) lines.push(`${entry.atleta}: não há marca comparável suficiente.`);
      for (const scope of scopes) lines.push(`${entry.atleta} — ${scope.prova}${scope.categoria ? ` ${scope.categoria}` : ''}: melhor marca ${displayMark(scope.melhor)}.`);
      if (entry.cache) lines.push(`Consulta de ${entry.atleta}: ${entry.cache.hit ? `cache (${entry.cache.idadeSegundos ?? 0}s)` : 'tempo real'}.`);
    }
    const scope = stats?.escopos?.find((entry) => entry.quantidadeResultados > 1 && new Set(entry.evolucao.map((row) => row.atleta)).size > 1);
    if (scope) lines.push(`Melhor marca entre os atletas comparáveis: ${displayMark(scope.melhor)} (${scope.melhor.atleta}).`);
    else lines.push('Não foi possível comparar as marcas: as provas, categorias ou condições disponíveis não são equivalentes.');
  } else if (operation === 'compare' && source.filtros?.comparisonScope === 'competitions' && stats) {
    lines.push('COMPARAÇÃO ENTRE COMPETIÇÕES');
    for (const entry of stats.melhorPorCompeticao || []) lines.push(`${entry.melhor.competicao || 'Competição não informada'} — ${entry.melhor.prova || 'Prova não informada'}${entry.melhor.categoria ? ` ${entry.melhor.categoria}` : ''}: ${displayMark(entry.melhor)}.`);
    if (!stats.melhorPorCompeticao?.length) lines.push('Não há marcas válidas comparáveis suficientes entre as competições.');
  } else if (operation === 'count' && stats) {
    lines.push(`Quantidade de competições: ${stats.quantidadeCompeticoes}.`);
    lines.push(`Quantidade de resultados: ${stats.quantidadeResultados}.`);
    if (!source.filtros?.athlete && stats.quantidadeAtletas) lines.push(`Quantidade de atletas: ${stats.quantidadeAtletas}.`);
    if (!source.filtros?.athlete && stats.participacoes?.length > 1) lines.push(`Participações por atleta:\n${stats.participacoes.slice(0, 10).map((entry) => `- ${entry.atleta}: ${entry.quantidadeCompeticoes} competição(ões).`).join('\n')}`);
  } else if (operation === 'average' && stats) {
    for (const scope of stats.escopos || []) lines.push(`Média — ${scope.prova}${scope.categoria ? ` ${scope.categoria}` : ''}: ${scope.media === null ? 'dados insuficientes' : formattedNumber(scope.media, scope.tipo)}.`);
    if (!stats.escopos?.length) lines.push('Não há marcas válidas comparáveis suficientes para calcular a média.');
  } else if (operation === 'evolution' && stats) {
    lines.push('EVOLUÇÃO CRONOLÓGICA');
    if (stats.melhorias?.length && !source.filtros?.athlete) lines.push(`Atletas que melhoraram:\n${stats.melhorias.slice(0, 10).map((entry) => `- ${entry.atleta} — ${entry.prova}${entry.categoria ? ` ${entry.categoria}` : ''}: ${displayMark(entry.inicio)} → ${displayMark(entry.fim)}.`).join('\n')}`);
    for (const scope of stats.escopos || []) {
      lines.push(`${scope.prova}${scope.categoria ? ` ${scope.categoria}` : ''}: ${scope.evolucao.map((row) => `${row.data || row.ano || 'data não informada'} — ${displayMark(row) || 'marca não informada'}`).join('; ')}.`);
      if (scope.variacao !== null) lines.push(`Variação entre a primeira e a última marca com data: ${scope.variacao > 0 ? '+' : ''}${scope.variacao.toFixed(2).replace('.', ',')}${scope.tipo === 'distance' ? ' m' : ' s'}.`);
    }
  } else if (operation === 'history' && stats) {
    lines.push('HISTÓRICO ESPORTIVO');
    for (const scope of stats.escopos || []) {
      lines.push(`${scope.prova}${scope.categoria ? ` ${scope.categoria}` : ''}: melhor marca recuperada ${displayMark(scope.melhor)}.`);
    }
  } else if (operation === 'ranking' && source.ranking?.length) {
    lines.push('RANKING');
    if (new Set(source.ranking.map((row) => `${row.prova}|${row.categoria}`)).size > 1) lines.push('As posições são apresentadas por prova e categoria; provas diferentes não são comparadas.');
    for (const row of source.ranking) lines.push(`${row.posicaoRanking ?? 'Posição não informada'} — ${row.atleta || 'Atleta não informado'} | ${row.prova || 'Prova não informada'} | ${row.categoria || 'Categoria não informada'} | ${row.marca || 'Marca não informada'} (${row.origemRanking})${row.equipeRanking && source.filtros?.team && normalize(row.equipeRanking) !== normalize(source.filtros.team) ? `; marca do ranking pela equipe ${row.equipeRanking}; resultado da ${source.filtros.team}: ${row.marcaEquipe || 'não informado'}` : ''}.`);
  }
  if (operation === 'best' && !stats?.escopos?.length) lines.push('Não há marcas válidas comparáveis suficientes para identificar a melhor marca.');
  if (operation === 'records') lines.push('A nota de recorde da API não confirma, por si só, recorde estadual, brasileiro ou mundial.');
  if (operation === 'relay') {
    lines.push('A marca de revezamento é coletiva; não representa uma marca individual.');
    if (rows.length && rows.every((row) => !row.integrantes)) lines.push('Os integrantes não foram informados pela API nos registros recuperados.');
    if (source.revezamentos?.length) for (const team of source.revezamentos) lines.push(`Equipe: ${team.equipe || 'não informada'} | Prova: ${team.prova || 'não informada'} | Categorias: ${team.categorias.join(', ') || 'não informadas'} | Marca coletiva: ${team.marca || 'não informada'} | Competição: ${team.competicao || 'não informada'} | Data: ${team.data || 'não informada'} | Posição: ${team.posicao || 'não informada'} | Integrantes da equipe: ${team.integrantes.join(', ') || 'não informados'}.`);
  }
  const displayed = operation === 'best' && lines.length ? rows.filter((row) => !stats?.escopos?.some((scope) => scope.melhor === row)) : rows;
  const resultLines = displayed.map((row) => {
    const items = Object.entries(labels).filter(([key]) => row[key] !== undefined && row[key] !== '')
      .map(([key, label]) => `${label}: ${String(row[key]).replace(/[\r\n\u2028\u2029]/g, ' ')}`);
    if (row.atleta && !row.marca) items.push('Marca: não informada');
    if (row.atleta && !row.posicao) items.push('Posição: não informada');
    if (isTeam(row) && row.integrantes) items.unshift('Resultado coletivo');
    return items.join(' | ');
  });
  if ((operation !== 'relay' || !source.revezamentos?.length) && (operation !== 'best' || !stats?.escopos?.length)) lines.push(...resultLines);
  if (source?.coberturaParcial) lines.push('A cobertura da API é parcial; não é possível afirmar que todos os registros foram consultados. Refine os filtros.');
  if (source?.apresentacaoParcial) lines.push(`A apresentação foi limitada a ${source.quantidadeNoContexto || rows.length} registros; refine os filtros para ver mais resultados.`);
  if (source?.parcial && source.coberturaParcial === undefined && source.apresentacaoParcial === undefined) lines.push('A apresentação ou a cobertura foi limitada; refine os filtros. Não é possível afirmar que todos os registros foram consultados.');
  return [explanation, ...lines].filter(Boolean).join('\n\n');
}

module.exports = { createResultsService, unavailable, clarification, baseUrl, ResultsError, sportsPresentation, sportsExplanation };
