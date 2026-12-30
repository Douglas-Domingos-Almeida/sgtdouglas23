const { normalize, knownSportsEvent } = require('./assistente-roteador');
const { createSportsCache, sportsCacheKey } = require('./assistente-cache');
const { category: categoryValue, year: yearValue, position, ranked, mark, isTeam, dateOrder, deduplicate, statistics, displayMark, formattedNumber, individualAnalysis, individualMark, bestIndividual } = require('./assistente-estatisticas');

const baseUrl = 'https://atletismomasters.com.br/wp-json/atletismo-rankings/v1/';
const rankingPublicBase = 'https://atletismomasters.com.br/ranking-brasil/';
const historicalCompetitionPath = '/ranking-brasil/resultados-historicos/';
const athleteHistoryPath = '/ranking-brasil/historico-do-atleta/';
const historicalCompetitionParams = new Set(['competicao', 'ano', 'categoria', 'prova']);
const unavailable = 'Não foi possível consultar a fonte oficial de resultados de atletismo neste momento. Tente novamente em instantes.';
const clarification = 'Para consultar resultados, informe o nome do atleta ou, para um ranking, a prova ou competição e, se possível, o ano e a categoria.';
const rankingModeClarification = 'Deseja melhor marca ou todas as marcas no Ranking Brasileiro Master?';
const presentationLabels = {
  history: 'Aqui estão os destaques do histórico esportivo, organizado por prova e categoria.',
  category: 'Aqui estão os resultados da categoria solicitada.',
  competition: 'Veja a classificação e as marcas da competição.',
  compare: 'Compare somente as marcas em condições compatíveis.',
  ranking: 'Veja as posições e marcas do ranking.',
  records: 'Veja os registros e as fontes disponíveis para recordes.'
};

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

function rankingMode(query) {
  const mode = query.tipoConsulta ?? query.tipo_consulta;
  return mode === 'melhor_marca' || mode === '1' || mode === 1 ? 1
    : mode === 'todas_marcas' || mode === '0' || mode === 0 ? 0 : null;
}

function rankingGender(value) {
  const gender = String(value || '').toUpperCase();
  return gender === 'F' ? 'W' : ['M', 'W', 'X'].includes(gender) ? gender : '';
}

function rankingCategory(value) {
  const match = String(value || '').match(/^([MWXF])\s?(\d{2,3}|XX)$/i);
  if (!match) return '';
  return `${match[1].toUpperCase() === 'F' ? 'W' : match[1].toUpperCase()}${match[2].toUpperCase()}`;
}

function rankingPublicUrl(filters = {}, mode) {
  const url = new URL(rankingPublicBase);
  const params = new URLSearchParams();
  const selectedMode = publicRankingMode(mode);
  if (selectedMode) params.set('melhor-marca', selectedMode);
  const gender = rankingGender(filters.gender) || rankingGender(filters.category?.[0]);
  if (gender) params.set('genero', gender);
  params.set('categoria', rankingCategory(filters.category) || 'todas');
  params.set('prova', filters.event || 'todas');
  params.set('ano', /^\d{4}$/.test(String(filters.year || '')) ? String(filters.year) : 'todos');
  url.search = params.toString();
  return url.href;
}

function publicRankingMode(mode) {
  return mode === 0 || mode === '0' || mode === 'todas_marcas' || mode === false ? '0'
    : mode === 1 || mode === '1' || mode === 'melhor_marca' || mode === true ? '1' : null;
}

function historicalCompetitionUrl(filters = {}) {
  const url = new URL(rankingPublicBase);
  url.pathname = historicalCompetitionPath;
  const params = new URLSearchParams();
  if (typeof filters.competition === 'string' && filters.competition.trim()) params.set('competicao', filters.competition.trim());
  else {
    if (/^\d{4}$/.test(String(filters.year || ''))) params.set('ano', String(filters.year));
    if (rankingCategory(filters.category)) params.set('categoria', rankingCategory(filters.category));
    if (typeof filters.event === 'string' && filters.event.trim()) params.set('prova', filters.event.trim());
  }
  url.search = params.toString();
  return url.href;
}

function athleteHistoryUrl(name, mode = 0) {
  if (typeof name !== 'string' || !name.trim() || /[\u0000-\u001f\u007f]/u.test(name)) return '';
  const selectedMode = publicRankingMode(mode);
  if (!selectedMode) return '';
  const url = new URL(rankingPublicBase);
  url.pathname = athleteHistoryPath;
  url.search = new URLSearchParams({ atleta: name.trim(), 'melhor-marca': selectedMode }).toString();
  return url.href;
}

function athleteHistoryMode(query = {}) {
  const mode = rankingMode(query);
  if (mode !== null) return mode;
  if (query.rankingBrasil) return null;
  return query.operation === 'best' || query.personalRecord || query.bestScope ? 1 : 0;
}

function athleteHistoryLink(query, name) {
  if (!name || query.rankingPosition || query.classification || query.athleteAmbiguous
    || ['compare', 'records', 'relay', 'count', 'evolution', 'average', 'classification'].includes(query.operation)) return '';
  const mode = athleteHistoryMode(query);
  return mode === null ? '' : athleteHistoryUrl(name, mode);
}

function isRankingPublicUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    if (url.origin !== new URL(rankingPublicBase).origin || url.username || url.password || url.hash) return false;
    if (url.pathname === new URL(rankingPublicBase).pathname) return Boolean(url.search);
    if (url.pathname === historicalCompetitionPath) return [...url.searchParams.keys()].every((key) => historicalCompetitionParams.has(key))
      && [...historicalCompetitionParams].every((key) => url.searchParams.getAll(key).length <= 1);
    if (url.pathname === athleteHistoryPath) return [...url.searchParams.keys()].every((key) => ['atleta', 'melhor-marca'].includes(key))
      && Boolean(url.searchParams.get('atleta')?.trim()) && ['0', '1'].includes(url.searchParams.get('melhor-marca'))
      && url.searchParams.getAll('atleta').length === 1 && url.searchParams.getAll('melhor-marca').length === 1;
    return false;
  } catch { return false; }
}

function rankingLinks(source) {
  if (Array.isArray(source?.rankingLinks)) return [...new Set(source.rankingLinks.filter(isRankingPublicUrl))];
  if (source?.endpoint === 'athletes/performance') {
    const url = athleteHistoryLink(source.filtros || {}, source.filtros?.athlete);
    return url ? [url] : [];
  }
  if (source?.endpoint !== 'results') return [];
  const filters = source.filtros;
  if ((filters?.competition || filters?.historicalCompetitions) && !filters.ranking && !filters.rankingBrasil) return [historicalCompetitionUrl(filters)];
  if (!(filters?.ranking || filters?.rankingBrasil || filters?.operation === 'best')) return [];
  return [rankingPublicUrl(filters, rankingMode(filters) ?? filters.best ?? (filters.operation === 'best' || filters.ranking && !filters.athlete && !filters.team && !filters.top && !filters.historical ? true : false))];
}

function rankingScope(row) {
  return { prova: row.event || row.prova || '', categoria: categoryValue(row.category || row.categoria || row.ranking_category || row.categoriaRanking) || row.category || row.categoria || '', ano: yearValue(row.year || row.ano || row.ranking_year || row.anoRanking) };
}

function rankingScopeKey(scope) { return JSON.stringify([normalize(scope.prova), scope.categoria]); }

function officialPosition(row, filters = {}) {
  if (!row) return null;
  const number = (entry) => Number.isInteger(Number(entry)) && Number(entry) > 0 && entry !== '' && entry !== null && entry !== undefined ? Number(entry) : ranked(entry);
  const category = number(row.rankingCategoria ?? row.ranking_category_position) ?? ranked(row.categoriaRankingOriginal || row.ranking_category);
  const annual = number(row.rankingAno ?? row.ranking_year_position) ?? ranked(row.anoRankingOriginal || row.ranking_year);
  const general = number(row.rankingPosicao ?? row.ranking_position) ?? number(row.rankingGeral ?? row.ranking_general) ?? number(row.rankingProva ?? row.ranking_event);
  if (filters.historical) return number(row.rankingHistorico ?? row.ranking_historical ?? row.ranking_history) ?? general;
  if (filters.year && filters.year !== 'todos') return annual ?? general;
  if (filters.category) return category ?? general;
  return general ?? annual ?? category;
}

function annualSummary(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (isTeam(row)) continue;
    const scope = rankingScope(row);
    if (!scope.ano) continue;
    const key = JSON.stringify([scope.ano, normalize(scope.prova), scope.categoria]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()].map((records) => {
    const best = bestIndividual(records);
    const first = best || records[0];
    const scope = rankingScope(first);
    return { ano: scope.ano, categoria: scope.categoria, prova: scope.prova, melhor: best || null,
      rankingAno: best?.rankingAno || best?.ranking_year_position || records.find((row) => row.rankingAno || row.ranking_year_position)?.rankingAno || '',
      rankingCategoria: best?.rankingCategoria || best?.ranking_category_position || records.find((row) => row.rankingCategoria || row.ranking_category_position)?.rankingCategoria || '' };
  }).sort((left, right) => left.ano.localeCompare(right.ano) || normalize(left.prova).localeCompare(normalize(right.prova)) || left.categoria.localeCompare(right.categoria));
}

function mergeOfficialPosition(row, source) {
  const keys = ['rankingCategoria', 'rankingAno', 'rankingGeral', 'rankingProva', 'rankingHistorico', 'rankingPosicao', 'categoriaRanking', 'anoRanking', 'categoriaRankingOriginal', 'anoRankingOriginal'];
  return { ...row, ...Object.fromEntries(keys.filter((key) => !row[key] && source?.[key]).map((key) => [key, source[key]])) };
}

function rowScopeMatches(left, right) {
  const a = rankingScope(left); const b = rankingScope(right);
  return (!a.prova || !b.prova || normalize(a.prova) === normalize(b.prova))
    && (!a.categoria || !b.categoria || a.categoria === b.categoria)
    && (!a.ano || !b.ano || a.ano === b.ano);
}

function rankingScopes(rows) {
  const scopes = new Map();
  for (const row of rows) {
    const scope = rankingScope(row);
    if (!scope.prova) continue;
    const key = rankingScopeKey(scope);
    if (!scopes.has(key)) scopes.set(key, { prova: scope.prova, categoria: scope.categoria, anos: new Set() });
    if (scope.ano) scopes.get(key).anos.add(scope.ano);
  }
  return [...scopes.values()].map((scope) => ({ ...scope, anos: [...scope.anos].sort() }));
}

function scopeText(scopes) {
  return scopes.map((scope) => `${scope.prova}${scope.categoria ? ` ${scope.categoria}` : ''}${scope.anos?.length ? ` (${scope.anos.join(', ')})` : ''}`).join('; ');
}

function nameMatches(row, name) {
  const target = normalize(name);
  if (!target) return false;
  if (normalize(row.athlete || row.atleta || row.athlete_id || row.idAtleta) === target) return true;
  return isTeam(row) && String(row.athletes || row.atletas || row.integrantes || row.athlete || '').split(/[,;|]/).some((part) =>
    normalize(part.replace(/\s*\([MWX](?:\d{2,3}|XX)\)$/i, '')) === target);
}

function bestRankingRows(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = rankingScopeKey(rankingScope(row));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()].flatMap((group) => {
    const parsed = group.map((row) => ({ row, mark: mark(row) })).filter((entry) => entry.mark);
    if (!parsed.length) return group;
    const type = parsed[0].mark.type;
    if (parsed.some((entry) => entry.mark.type !== type)) return group;
    const best = parsed.reduce((selected, entry) => type === 'distance' ? entry.mark.number > selected.mark.number ? entry : selected
      : entry.mark.number < selected.mark.number ? entry : selected);
    return [best.row];
  });
}

function createResultsService({ fetchImpl = fetch, now = () => new Date(), timeoutMs = 5000, maximumBytes = 2 * 1024 * 1024, maximumRows = 1000, contextRows = 20, cache = createSportsCache(), logger = console } = {}) {
  const pending = new Map();
  async function read(path, params, signal, budget) {
    const target = new URL(path, baseUrl);
    if (target.origin !== new URL(baseUrl).origin || !['filters', 'results', 'athletes', 'athletes/performance'].includes(path)) throw new Error('invalid results endpoint');
    for (const [key, entry] of Object.entries({ filter: 'brasil', ...params })) if (entry !== undefined && entry !== '') target.searchParams.set(key, String(entry));
    const key = sportsCacheKey(path, Object.fromEntries(target.searchParams));
    if (pending.has(key)) return pending.get(key);
    if (budget && ++budget.calls > budget.maximum) throw new ResultsError('limit', 'ranking call budget exceeded', 429);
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

  function format(rows, query, endpoint, total, metadata, rankingPool, athleteLinkEligible = true) {
    const all = deduplicate(rows);
    const sanitizedAll = all.map(safeRow).filter(Boolean);
    const sanitized = sanitizedAll.slice(0, contextRows);
    const count = all.length;
    if (count && !sanitized.length) throw new ResultsError('contract', 'invalid results fields', 502);
    const coverageCount = rankingPool ? deduplicate(rankingPool).length : count;
    const coveragePartial = Boolean(metadata?.partial || coverageCount >= maximumRows && (!Number.isInteger(total) || total > coverageCount) || (Number.isInteger(total) && total > coverageCount));
    const presentationPartial = count > sanitized.length;
    const truncated = coveragePartial || presentationPartial;
    const stats = statistics(sanitizedAll, query);
    if (query.operation === 'count' && query.athlete) {
      stats.quantidadeAtletas = 1;
      stats.participacoes = stats.participacoes.filter((entry) => normalize(entry.atleta) === normalize(query.athlete));
    }
    const ranking = rankingRows(rankingPool ? rankingPool.map(safeRow).filter(Boolean) : sanitizedAll, query);
    const analysis = query.operation === 'best' && query.athlete && !query.groupBy ? individualAnalysis(sanitizedAll, query.athlete) : undefined;
    const links = endpoint === 'athletes/performance' && athleteLinkEligible ? [athleteHistoryLink(query, query.athlete)].filter(Boolean)
      : endpoint === 'results' && (query.competition || query.historicalCompetitions) && !query.ranking && !query.rankingBrasil ? [historicalCompetitionUrl(query)]
      : endpoint === 'results' && (query.ranking || query.rankingBrasil || query.operation === 'best') && !query.competition
        ? [rankingPublicUrl(query, rankingMode(query) ?? query.best ?? apiBest(query))] : [];
    return {
      status: sanitized.length ? 'found' : 'empty', fonte: baseUrl, endpoint, consultadoEm: new Date(metadata.fetchedAt).toISOString(),
      filtros: query, quantidadeRetornada: count, quantidadeNoContexto: sanitized.length, parcial: truncated,
      limiteApresentacao: contextRows,
      coberturaParcial: coveragePartial, apresentacaoParcial: presentationPartial, resultados: sanitized,
      ...(metadata?.paginasConsultadas ? { paginasConsultadas: metadata.paginasConsultadas } : {}),
      ...(Number.isInteger(total) ? { totalInformado: total } : {}),
      ...(metadata?.limiteChamadas ? { limiteChamadas: true } : {}),
      ...(links.length || endpoint === 'athletes/performance' && !athleteLinkEligible ? { rankingLinks: links } : {}),
      ...(analysis ? { analiseIndividual: analysis } : {}),
      ...(query.athlete && (query.operation === 'history' && query.groupBy === 'year' || query.bestScope === 'historical') ? { resumoAnual: annualSummary(sanitizedAll) } : {}),
      ...(query.rankingBrasil ? { escopos: rankingScopes(sanitizedAll), ...(query.athlete ? { melhores: bestRankingRows(sanitizedAll) } : {}) } : {}),
      ...(query.rankingBrasil && query.rankingPosition && query.athlete ? { posicoesOficiais: sanitizedAll.filter((row) => officialPosition(row)) } : {}),
      ...(query.operation || query.team || query.ranking || query.best ? { estatisticas: stats } : {}),
      ...(ranking.length ? { ranking } : {}), ...(query.operation === 'relay' ? { revezamentos: relayTeams(sanitizedAll) } : {}), cache: metadata.cache
    };
  }

  async function readRows(path, params, signal, budget) {
    const first = await read(path, params, signal, budget);
    const rows = [...first.body.data];
    const meta = first.body.meta;
    const total = Number(meta.total);
    const pages = Number(meta.total_pages || meta.pages);
    const size = Number(meta.per_page) || rows.length;
    const announced = Number.isInteger(pages) && pages > 0 ? pages : Number.isInteger(total) && total > 0 && size > 0 ? Math.ceil(total / size) : 0;
    const nextPage = (current, page) => Number(current.next_page) > page ? Number(current.next_page) : current.has_more === true ? page + 1 : 0;
    const finish = (partial = false, limiteChamadas = false) => ({ ...first, body: { ...first.body, data: rows.slice(0, maximumRows) },
      paginasConsultadas: page, partial, ...(limiteChamadas ? { limiteChamadas: true } : {}) });
    let page = 1; let current = meta; let next = nextPage(current, page) || (announced > page ? page + 1 : 0);
    const seen = new Set([JSON.stringify(first.body.data)]);
    while (next && rows.length < maximumRows) {
      if (page >= 10 || budget && budget.calls >= budget.maximum) return finish(true, true);
      const response = await read(path, { ...params, page: next }, signal, budget);
      const signature = JSON.stringify(response.body.data);
      if (!response.body.data.length || seen.has(signature)) return finish(true);
      seen.add(signature); rows.push(...response.body.data); page = next; current = response.body.meta;
      next = nextPage(current, page) || (announced > page ? page + 1 : 0);
      if (Number(current.total) > 0 && rows.length >= Number(current.total)) break;
    }
    const partial = rows.length >= maximumRows && (!Number.isInteger(total) || total > rows.length)
      || Number.isInteger(total) && total > rows.length || announced > page || Boolean(next && rows.length >= maximumRows);
    return finish(partial);
  }

  return async (query) => {
    const budget = { calls: 0, maximum: 10 };
    if (query.intencao === 'consulta_ranking' || query.rankingBrasil) query = {
      ...query, rankingBrasil: true, athlete: query.athlete || query.atleta, event: query.event || query.prova,
      category: query.category || query.categoria, gender: query.gender || query.genero, year: query.year || query.ano,
      tipoConsulta: query.tipoConsulta ?? query.tipo_consulta
    };
    const filters = {
      athlete: value(query.athlete, 100), year: /^\d{4}$/.test(query.year || '') || query.rankingBrasil && query.year === 'todos' ? query.year : '',
      event: value(query.event, 100), category: rankingCategory(query.category),
      gender: rankingGender(query.gender), competition: value(query.competition, 100),
      best: query.best === true ? true : query.best === false ? false : undefined,
      ...(query.athletes?.length ? { athletes: query.athletes.slice(0, 2).map((name) => value(name, 100)).filter(Boolean) } : {}),
      ...(query.team ? { team: value(query.team, 100) } : {}),
      ...(query.operation ? { operation: query.operation } : {}),
      ...(query.presentation ? { presentation: query.presentation } : {}),
      ...(query.athleteAmbiguous ? { athleteAmbiguous: true } : {}),
      ...(query.groupBy ? { groupBy: query.groupBy } : {}),
      ...(query.bestScope ? { bestScope: query.bestScope } : {}),
      ...(query.personalRecord ? { personalRecord: true } : {}),
      ...(query.comparisonScope ? { comparisonScope: query.comparisonScope } : {}),
      ...(query.ranking ? { ranking: true } : {}), ...(query.historical ? { historical: true } : {}),
      ...(query.historicalCompetitions ? { historicalCompetitions: true } : {}),
      ...(query.classification ? { classification: true } : {}),
      ...(Number.isInteger(query.top) && query.top > 0 && query.top <= 100 ? { top: query.top } : {}),
      ...(query.rankingBrasil ? { rankingBrasil: true, tipoConsulta: query.tipoConsulta || null, rankingPosition: Boolean(query.rankingPosition) } : {})
    };
    const signal = AbortSignal.timeout(timeoutMs);
    if (filters.athleteAmbiguous) return { status: 'clarify', message: 'Há mais de um atleta no contexto conversacional. Informe o nome completo do atleta que você deseja consultar.' };
    if (query.rankingBrasil) return retrieveRanking(filters, query, signal);
    if (query.operation === 'compare' && query.comparisonScope === 'competitions') {
      if (!filters.athlete || !filters.event) return { status: 'clarify', message: 'Informe o atleta e a prova para comparar os resultados entre competições.' };
      return retrieveAthlete(filters, query, signal, budget);
    }
    if (query.operation === 'compare' && (!filters.athletes || filters.athletes.length !== 2)) return { status: 'clarify', message: 'Informe os nomes dos dois atletas para comparar, por exemplo: compare João Silva e Maria Souza.' };
    if (query.operation === 'compare' && filters.athletes) {
      if (!filters.event) return { status: 'clarify', message: 'Informe a prova para comparar os dois atletas sem misturar modalidades.' };
      const comparisons = [];
      for (const name of filters.athletes) {
        const individual = await retrieveAthlete({ ...filters, athlete: name, athletes: undefined }, query, signal, budget);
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
    if (!filters.athlete && !filters.event && !filters.competition && !filters.team && !(['count', 'evolution'].includes(query.operation) && filters.year)
      && !(filters.ranking && query.allEvents)) return { status: 'clarify', message: clarification };
    if (!filters.athlete && !filters.year && !filters.competition && !query.historical && !query.explicitBest && !filters.team && (query.ranking || query.winner || query.classification)) return { status: 'clarify', message: 'Informe o ano ou a competição para consultar essa classificação. Se deseja pesquisar todos os anos, peça explicitamente um ranking histórico.' };
    if (filters.athlete && query.classification && !filters.year && !filters.competition) return { status: 'clarify', message: 'Informe o ano ou a competição para consultar a classificação desse atleta.' };
    if (filters.athlete) {
      return retrieveAthlete(filters, query, signal, budget);
    }
    if (filters.team && !filters.event && !filters.competition && !filters.year) filters.year = String(new Date(now()).getFullYear());
    const type = filters.competition && !query.ranking ? 'resultados-historicos' : 'geral';
    const params = { type, ano: filters.year, prova: filters.event, categoria: filters.category, genero: filters.gender,
      competicao: filters.competition, melhor_marca: apiBest(query), per_page: maximumRows };
    if (filters.ranking && query.groupBy === 'year' && !filters.year) {
      const annual = await annualRanking(filters, query, signal, { calls: 0, maximum: 10 });
      return annual;
    }
    const result = await readRows('results', params, signal, budget);
    const pool = result.body.data.filter((row) => matchesFilters(row, filters.team && query.ranking ? { ...filters, team: '' } : filters));
    const rows = filters.team && query.ranking ? pool.filter((row) => matchesFilters(row, filters)) : pool;
    return format(rows, filters, 'results', result.body.meta.total, result, filters.team && query.ranking ? pool : undefined);

    async function retrieveAthlete(filters, query, signal, budget) {
      const namesRead = await read('athletes', { type: 'historico-atleta', q: filters.athlete, per_page: 25 }, signal, budget);
      const names = namesRead.body.data.map(option).filter(Boolean);
      const unique = [...new Set(names)];
      const exact = unique.find((name) => name === filters.athlete) || unique.find((name) => normalize(name) === normalize(filters.athlete));
      const athleteLinkEligible = (name) => unique.filter((entry) => normalize(entry) === normalize(name)).length === 1;
      if (!unique.length) return { status: 'empty', fonte: baseUrl, consultadoEm: new Date(namesRead.fetchedAt).toISOString(), filtros: filters, resultados: [], cache: namesRead.cache };
      if (!exact && unique.length !== 1) {
        const hasScope = filters.event || filters.year || filters.category || filters.competition;
        if (hasScope && unique.length <= 3) {
          const matches = [];
          for (const name of unique) {
            const candidate = await readRows('athletes/performance', { type: 'historico-atleta', athlete: name, melhor_marca: apiBest(query), per_page: maximumRows }, signal, budget);
            const rows = candidate.body.data.filter((row) => matchesFilters(row, filters)
              && (normalize(row.athlete || row.athlete_id) === normalize(name) || isTeam(row) && normalize(row.athletes || row.athlete).includes(normalize(name))));
            if (rows.length) matches.push({ name, rows, candidate });
          }
          if (matches.length === 1) {
            filters.athlete = matches[0].name;
            return format(matches[0].rows, filters, 'athletes/performance', matches[0].candidate.body.meta.total, matches[0].candidate, undefined, athleteLinkEligible(filters.athlete));
          }
        }
        return { status: 'ambiguous', candidates: unique.slice(0, 8), fonte: baseUrl, consultadoEm: new Date(namesRead.fetchedAt).toISOString(), cache: namesRead.cache };
      }
      filters.athlete = exact || unique[0];
      const result = await readRows('athletes/performance', {
        type: 'historico-atleta', athlete: filters.athlete, melhor_marca: apiBest(query), per_page: maximumRows
      }, signal, budget);
      const rows = result.body.data.filter((row) => matchesFilters(row, filters) && (query.operation !== 'compare' || !isTeam(row)));
      if (query.operation === 'classification' || query.classification) rows.sort((a, b) => (position(a.position || a.position_number) ?? Infinity) - (position(b.position || b.position_number) ?? Infinity));
      else if (query.operation === 'history') rows.sort(query.groupBy === 'year' ? yearHistoryRows : chronologicalRows);
      else rows.sort((a, b) => dateOrder(b).localeCompare(dateOrder(a)));
      return format(rows, filters, 'athletes/performance', result.body.meta.total, result, undefined, athleteLinkEligible(filters.athlete));
    }

    async function retrieveRanking(filters, query, signal) {
      const budget = { calls: 0, maximum: 10 };
      const mode = rankingMode(query);
      const gender = filters.gender || (filters.category ? rankingGender(filters.category[0]) : '');
      const effective = { ...filters, gender, year: filters.year === 'todos' ? '' : filters.year };
      const clarify = (message, source) => ({ status: 'clarify', message, ...(source ? { fonte: source.fonte, consultadoEm: source.consultadoEm, cache: source.cache,
        ...(source.rankingLinks?.length ? { rankingLinks: source.rankingLinks } : {}) } : {}) });
      if (query.tipoConsulta && mode === null) return clarify(rankingModeClarification);
      if (filters.category && gender && filters.category[0] !== gender) return clarify('O gênero informado não corresponde à categoria. Informe um gênero e uma categoria compatíveis.');
      try {
        if (filters.athletes?.length === 2 && query.operation === 'compare') {
          if (mode === null) return clarify(rankingModeClarification);
          if (!filters.event) return clarify('Informe a prova para comparar os dois atletas sem misturar modalidades.');
          const comparisons = [];
          for (const name of filters.athletes) {
            const individual = await retrieveAthlete({ ...effective, athlete: name, athletes: undefined }, { ...query, ranking: false, operation: 'compare' }, signal, budget);
            if (individual.status !== 'found') return individual;
            comparisons.push(individual);
          }
          const rows = comparisons.flatMap((entry) => mode === 1 ? bestRankingRows(entry.resultados) : entry.resultados);
          return { ...comparisons[0], filtros: { ...effective, operation: 'compare' }, resultados: rows, quantidadeRetornada: rows.length, quantidadeNoContexto: rows.length,
            parcial: comparisons.some((entry) => entry.parcial), estatisticas: statistics(rows, effective), comparacao: comparisons.map((entry) => ({
              atleta: entry.filtros.athlete, resultados: mode === 1 ? bestRankingRows(entry.resultados) : entry.resultados, estatisticas: statistics(mode === 1 ? bestRankingRows(entry.resultados) : entry.resultados, effective), fonte: entry.fonte, consultadoEm: entry.consultadoEm, cache: entry.cache
            })) };
        }
        if (filters.athlete) {
          const discovered = await retrieveAthlete(query.rankingPosition ? { ...effective, year: '' } : effective, { ...query, ranking: false, operation: undefined,
            ...(query.groupBy === 'year' || query.rankingPosition ? { tipoConsulta: 'todas_marcas' } : {}) }, signal, budget);
          if (discovered.status !== 'found') return discovered;
          const scopes = discovered.escopos || rankingScopes(discovered.resultados);
          if (mode === null) return clarify(`${scopes.length ? `Encontrei estes escopos: ${scopeText(scopes)}. ` : ''}${rankingModeClarification}`, discovered);
          if (query.rankingPosition) {
            const selected = scopes.filter((scope) => (!filters.event || normalize(scope.prova) === normalize(filters.event)) && (!filters.category || scope.categoria === filters.category)
              && (!effective.year || !scope.anos?.length || scope.anos.includes(effective.year)));
            if (!selected.length) return clarify('Não foi possível confirmar a posição no ranking para o escopo informado. Refine a prova e a categoria.', discovered);
            if (selected.length > 5) return clarify('Encontrei mais de cinco escopos. Informe a prova e a categoria para confirmar a posição no ranking brasileiro.', discovered);
            const results = [];
            const attempts = [];
            const positionResult = (result, scoped) => {
              const general = result.ranking || [];
              const matched = general.filter((row) => nameMatches(row, filters.athlete)).map((row) => {
                const evidence = (discovered.posicoesOficiais || []).find((entry) => rowScopeMatches(entry, row) && (row.marca === entry.marca || !row.marca || !entry.marca))
                  || (discovered.posicoesOficiais || []).find((entry) => rowScopeMatches(entry, row));
                const merged = mergeOfficialPosition(row, evidence);
                const official = officialPosition(merged, scoped);
                return { ...merged, posicaoRanking: official, origemRanking: official ? 'API' : 'não informado pela API' };
              });
              if (matched.length) return { ...result, resultados: matched, ranking: matched, quantidadeNoContexto: matched.length };
              const fallback = (discovered.posicoesOficiais || []).filter((row) => rowScopeMatches(row, scoped));
              if (!fallback.length) return result;
              const rankedRows = fallback.map((row) => ({ ...row, posicaoRanking: officialPosition(row, scoped), origemRanking: officialPosition(row, scoped) ? 'API' : 'não informado pela API' }));
              return { ...result, status: 'found', resultados: rankedRows, ranking: rankedRows, quantidadeRetornada: rankedRows.length, quantidadeNoContexto: rankedRows.length };
            };
            for (const scope of selected) {
              const scoped = { ...effective, event: scope.prova, category: scope.categoria || effective.category, gender: rankingGender(scope.categoria?.[0]) || effective.gender };
              if (query.groupBy === 'year' && (!filters.year || filters.year === 'todos')) {
                const years = scope.anos || [];
                if (!years.length) continue;
                const limited = years.slice(0, Math.max(0, budget.maximum - budget.calls));
                if (limited.length < years.length) budget.calls = budget.maximum;
                for (const year of limited) {
                  const result = await generalRanking({ ...scoped, year }, mode, signal, budget, true);
                  attempts.push(result);
                  const positioned = positionResult(result, { ...scoped, year });
                  if (positioned.ranking?.some((row) => nameMatches(row, filters.athlete))) results.push(positioned);
                }
                if (limited.length < years.length) results.push({ parcial: true, coberturaParcial: true, ranking: [], resultados: [], rankingLinks: [rankingPublicUrl(scoped, mode)] });
              } else {
                const result = await generalRanking(scoped, mode, signal, budget, true);
                attempts.push(result);
                const positioned = positionResult(result, scoped);
                if (positioned.ranking?.some((row) => nameMatches(row, filters.athlete))) results.push(positioned);
              }
            }
            if (!results.some((result) => result.ranking?.length)) return clarify('Não foi possível confirmar a posição do atleta no recorte recuperado. Refine a prova, a categoria ou o ano.',
              { ...discovered, rankingLinks: query.groupBy === 'year' && (!filters.year || filters.year === 'todos')
                ? selected.map((scope) => rankingPublicUrl({ ...effective, event: scope.prova, category: scope.categoria || effective.category, gender: rankingGender(scope.categoria?.[0]) || effective.gender, year: 'todos' }, mode))
                : [...new Set(attempts.flatMap((result) => result.rankingLinks || []))] });
            const combined = results.flatMap((result) => result.ranking);
            if (query.groupBy === 'year') combined.sort(yearHistoryRows);
            const found = results.find((result) => result.ranking?.length);
            const annualLinks = query.groupBy === 'year' && (!filters.year || filters.year === 'todos')
              ? selected.map((scope) => rankingPublicUrl({ ...effective, event: scope.prova, category: scope.categoria || effective.category, gender: rankingGender(scope.categoria?.[0]) || effective.gender, year: 'todos' }, mode)) : null;
            return { ...found, filtros: { ...found.filtros, year: filters.year || 'todos', groupBy: query.groupBy }, resultados: combined.slice(0, contextRows), ranking: combined, quantidadeNoContexto: Math.min(combined.length, contextRows),
              rankingLinks: annualLinks || [...new Set(results.flatMap((result) => result.rankingLinks || []))],
              parcial: results.some((result) => result.parcial) || attempts.some((result) => result.parcial), coberturaParcial: results.some((result) => result.coberturaParcial) || attempts.some((result) => result.coberturaParcial),
              apresentacaoParcial: combined.length > contextRows || results.some((result) => result.apresentacaoParcial) || attempts.some((result) => result.apresentacaoParcial) };
          }
          if (mode === 1) {
            let selected = discovered.melhores || bestRankingRows(discovered.resultados);
            if (!filters.event) {
              const unresolved = scopes.filter((scope) => scope.prova && (discovered.melhores || discovered.resultados).some((row) => {
                const current = rankingScope(row);
                return current.prova === scope.prova && current.categoria === scope.categoria && !mark(row);
              }));
              if (unresolved.length > 5) return clarify('Encontrei mais de cinco escopos sem marca comparável. Informe a prova e a categoria para confirmar a melhor marca.', discovered);
              for (const scope of unresolved) {
                const result = await retrieveAthlete({ ...effective, event: scope.prova, category: scope.categoria || effective.category }, { ...query, event: scope.prova, category: scope.categoria || effective.category, ranking: false, operation: undefined }, signal, budget);
                if (result.status === 'found') selected = [...selected.filter((row) => rankingScopeKey(rankingScope(row)) !== rankingScopeKey(scope)), ...result.resultados];
              }
            }
            return { ...discovered, resultados: selected.slice(0, contextRows), quantidadeNoContexto: Math.min(selected.length, contextRows), apresentacaoParcial: selected.length > contextRows || discovered.apresentacaoParcial };
          }
          return discovered;
        }
        if (mode === null) return clarify(rankingModeClarification);
        if (!filters.event) {
          if (filters.category || filters.gender) {
            const result = await read('filters', { type: 'geral', field: 'prova', genero: effective.gender, categoria: effective.category }, signal, budget);
            const available = result.body.data.map(option).filter(Boolean);
            if (available.length && !query.allEvents) return clarify(`Informe a prova para consultar o ranking. Provas disponíveis: ${available.slice(0, 20).join(', ')}.`, { fonte: baseUrl, consultadoEm: new Date(result.fetchedAt).toISOString(), cache: result.cache });
          }
          if (!query.allEvents) return clarify('Informe o nome do atleta ou a prova para consultar o Ranking Brasileiro Master.');
        }
        if (query.groupBy === 'year' && !effective.year) return annualRanking(effective, { ...query, ranking: true, tipoConsulta: mode === 1 ? 'melhor_marca' : 'todas_marcas' }, signal, budget, mode);
        return generalRanking(effective, mode, signal, budget);
      } catch (error) {
        if (error?.kind === 'limit') return clarify('O limite de consultas do turno foi atingido. Refine a prova, a categoria ou o ano para continuar.');
        throw error;
      }
    }

    async function generalRanking(filters, mode, signal, budget, trustedEvent = false) {
      let event = filters.event;
      if (event && !trustedEvent && !knownSportsEvent(event)) {
        const catalog = await read('filters', { type: 'geral', field: 'prova', genero: filters.gender, categoria: filters.category }, signal, budget);
        const values = catalog.body.data.map((item) => typeof item === 'object' && item !== null ? value(item.value || item.label) : value(item)).filter(Boolean);
        const found = values.find((entry) => normalize(entry) === normalize(event));
        if (!found) return { status: 'clarify', message: 'Não encontrei essa prova no catálogo oficial para os filtros informados. Confira a prova, a categoria e o gênero.' };
        event = found;
      }
      const params = { type: 'geral', ano: filters.year === 'todos' ? '' : filters.year, prova: event, categoria: filters.category, genero: filters.gender, melhor_marca: mode, per_page: maximumRows };
      const result = await readRows('results', params, signal, budget);
      const rows = result.body.data.filter((row) => matchesFilters(row, { ...filters, event }));
      return format(rows, { ...filters, event, ranking: true, rankingBrasil: true, tipoConsulta: mode === 1 ? 'melhor_marca' : 'todas_marcas', operation: 'ranking' }, 'results', result.body.meta.total, result);
    }

    async function annualRanking(filters, query, signal, budget, mode = rankingMode(query) ?? (query.best === false ? 0 : 1)) {
      const result = await read('filters', { type: 'geral', field: 'ano', genero: filters.gender, categoria: filters.category, prova: filters.event }, signal, budget);
      const years = [...new Set(result.body.data.map(option).map((entry) => yearValue(entry)).filter(Boolean))].sort();
      const available = years.slice(0, Math.max(0, budget.maximum - budget.calls));
      if (!available.length) {
        const empty = await generalRanking({ ...filters, year: '' }, mode, signal, budget);
        return { ...empty, filtros: { ...empty.filtros, groupBy: 'year', year: 'todos' }, rankingLinks: [rankingPublicUrl(filters, mode)] };
      }
      const results = [];
      for (const year of available) results.push(await generalRanking({ ...filters, year }, mode, signal, budget, true));
      const rows = results.flatMap((entry) => entry.resultados);
      const ranking = results.flatMap((entry) => entry.ranking || []);
      const publicUrl = rankingPublicUrl({ ...filters, year: 'todos' }, mode);
      return { ...results[0], status: rows.length ? 'found' : 'empty', filtros: { ...filters, ranking: true, rankingBrasil: Boolean(query.rankingBrasil), operation: 'ranking', groupBy: 'year', year: 'todos', tipoConsulta: mode === 1 ? 'melhor_marca' : 'todas_marcas' },
        resultados: rows.slice(0, contextRows), ranking, quantidadeRetornada: results.reduce((count, entry) => count + entry.quantidadeRetornada, 0), quantidadeNoContexto: Math.min(rows.length, contextRows),
        coberturaParcial: available.length < years.length || results.some((entry) => entry.coberturaParcial),
        parcial: available.length < years.length || results.some((entry) => entry.parcial) || rows.length > contextRows,
        apresentacaoParcial: rows.length > contextRows || results.some((entry) => entry.apresentacaoParcial), rankingLinks: [publicUrl] };
    }
  };
}

function apiBest(query) {
  if (query.rankingPosition) return 0;
  if (query.rankingBrasil && query.tipoConsulta === 'melhor_marca' && query.athlete && query.event) return 1;
  return query.ranking && !query.athlete && !query.team && !query.top && !query.historical && (!query.operation || query.operation === 'ranking') ? query.best === false ? 0 : 1
    : query.operation === 'best' && !query.athlete ? query.best === false ? 0 : 1 : 0;
}

function rankingRows(rows, query) {
  if (!query.ranking) return [];
  if (query.rankingBrasil) {
    const groups = new Map();
    for (const row of rows) {
      const key = rankingScopeKey(rankingScope(row));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    return [...groups.values()].flatMap((group) => {
      const order = (row) => row.marcaOrdenacao === undefined || row.marcaOrdenacao === '' ? mark(row)?.number : Number(String(row.marcaOrdenacao).replace(',', '.'));
      const type = group.map(mark).find(Boolean)?.type;
      const ordered = group.every((row) => Number.isFinite(order(row))) && type ? [...group].sort((a, b) => type === 'distance' ? order(b) - order(a) : order(a) - order(b)) : group;
      let previous; let rank = 0;
      const seen = new Set();
      return ordered.map((row, index) => {
        if (query.tipoConsulta === 'melhor_marca' && row.atleta && seen.has(normalize(row.atleta))) return null;
        if (row.atleta) seen.add(normalize(row.atleta));
        const current = order(row);
        if (Number.isFinite(current) && current !== previous) { rank = index + 1; previous = current; }
        else if (!Number.isFinite(current)) rank = 0;
        return { ...row, posicaoRanking: rank || null, origemRanking: rank ? 'calculado entre os resultados recuperados' : 'não informado pela API' };
      }).filter(Boolean);
    });
  }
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

const explanationWords = new Set(('confira consulte veja abaixo estes esses os as registros dados resultados oficiais encontrados recuperados para a consulta solicitada filtros informados lista mostra o que foi retornado pela fonte segue de e em com mais detalhes se precisar pode refinar sua pesquisa melhor marca demais comparacao evolucao media quantidade competicoes equipe revezamento integrantes resultados historico ranking classificacao registrada prova categoria informadas esta apresentada nos consultados no sistema individuais por sao comparados separados coletivos diferentes nao entre si aqui estao destaques do da esportivo organizado resumo principais posicoes fontes disponiveis recordes').split(' '));

const sportsLabels = { atleta: 'Atleta', prova: 'Prova', categoria: 'Categoria', marca: 'Marca', posicao: 'Posição',
  competicao: 'Competição', ano: 'Ano', data: 'Data', local: 'Local', equipe: 'Equipe', vento: 'Vento',
  categoriaRanking: 'Categoria do ranking', rankingCategoria: 'Ranking na categoria', anoRanking: 'Ano do ranking',
  rankingAno: 'Ranking no ano', rankingGeral: 'Ranking geral', rankingProva: 'Ranking da prova',
  rankingHistorico: 'Ranking histórico', pontos: 'Pontos', ranking: 'Ranking',
  recorde: 'Nota de recorde da API', entidade: 'Entidade informada pela API', origem: 'Origem do registro', fonteRegistro: 'Fonte do registro', atleta_1: 'Atleta 1', marca_1: 'Marca 1', atleta_2: 'Atleta 2',
  marca_2: 'Marca 2', atleta_3: 'Atleta 3', marca_3: 'Marca 3', integrantes: 'Integrantes da equipe' };

function chronologicalRows(left, right) {
  const event = normalize(left.prova || left.event).localeCompare(normalize(right.prova || right.event), 'pt-BR');
  const category = categoryValue(left.categoria || left.category || left.ranking_category).localeCompare(categoryValue(right.categoria || right.category || right.ranking_category), 'pt-BR');
  const first = dateOrder(left); const second = dateOrder(right);
  return event || category || (first ? second ? first.localeCompare(second) : -1 : second ? 1 : 0);
}

function historyYear(row) {
  return yearValue(row.ano || row.year || row.anoRanking || row.ranking_year) || dateOrder(row).slice(0, 4);
}

function yearHistoryRows(left, right) {
  const first = historyYear(left); const second = historyYear(right);
  return (first ? second ? first.localeCompare(second) : -1 : second ? 1 : 0) || chronologicalRows(left, right);
}

function presentationKind(source) {
  const filters = source?.filtros || {};
  if (filters.rankingBrasil && !['compare', 'history'].includes(filters.operation)) return 'ranking';
  if (filters.presentation === 'competition' || filters.competition && !['compare', 'history'].includes(filters.operation) && !filters.ranking) return 'competition';
  if (filters.operation === 'history') return 'history';
  if (filters.operation === 'records') return 'records';
  if (filters.operation === 'compare') return 'compare';
  if (filters.operation === 'ranking' || filters.ranking) return 'ranking';
  if (filters.category && !filters.operation) return 'category';
  return '';
}

function sportsEmpty(source = {}, query = {}) {
  const filters = { ...query, ...source.filtros };
  if (filters.category) return `Não encontrei resultados na categoria ${filters.category} para os filtros informados.`;
  if (filters.operation === 'history') return 'Não encontrei registros para o histórico do atleta nos filtros informados.';
  if (filters.operation === 'records') return 'Não encontrei registros de recordes para os filtros informados. Não posso confirmar um recorde sem evidência.';
  if (filters.competition) return `Não encontrei resultados para a competição ${filters.competition} nos filtros informados.`;
  return 'Não encontrei resultados na fonte oficial de atletismo para os filtros informados. Confira o nome do atleta, a prova, a competição ou o ano e tente novamente.';
}

function sportsExplanation(answer, source) {
  const individual = Boolean(source?.analiseIndividual);
  const kind = presentationKind(source);
  const fallback = individual ? source.filtros?.category ? `Aqui estão os melhores resultados recuperados na categoria ${source.filtros.category}.`
    : 'Aqui estão os melhores resultados individuais por prova, com base nos registros oficiais recuperados.'
    : presentationLabels[kind] || 'Confira os registros oficiais encontrados para os filtros informados.';
  if (typeof answer !== 'string') return fallback;
  try {
    const parsed = JSON.parse(answer);
    if (!parsed || Array.isArray(parsed) || Object.keys(parsed).length !== 1 || typeof parsed.explicacao !== 'string') return fallback;
    const explanation = parsed.explicacao.trim();
    if (!explanation || explanation.length > 240 || /[\d\n\r<>]/.test(explanation)) return fallback;
    const words = normalize(explanation).split(' ');
    if (words.length < 3 || words.some((word) => !explanationWords.has(word))) return fallback;
    if (individual && /^confira os registros oficiais\b/i.test(explanation)) return fallback;
    if (kind && /^confira os registros oficiais\b/i.test(explanation)) return fallback;
    return explanation;
  } catch { return fallback; }
}

function individualResults(source, query = {}) {
  const filters = { ...query, ...source?.filtros };
  if (source?.analiseIndividual || filters.operation !== 'best' || !filters.athlete || filters.groupBy || !Array.isArray(source?.resultados)) return source;
  return { ...source, filtros: filters, analiseIndividual: individualAnalysis(source.resultados, filters.athlete),
    ...(filters.bestScope === 'historical' && !source.resumoAnual ? { resumoAnual: annualSummary(source.resultados) } : {}) };
}

function samePresentationResult(left, right) {
  if (!left || !right) return false;
  if (left.id && right.id) return String(left.id) === String(right.id);
  const fields = ['prova', 'categoria', 'competicao', 'ano', 'vento', 'posicao', 'equipe', 'ambiente', 'cronometragem'];
  const mark = (row) => normalize(row.marcaOriginal ?? row.marca ?? '');
  const date = (row) => dateOrder(row) || normalize(row.data || row.dataOrdenacao || '');
  return mark(left) === mark(right) && date(left) === date(right)
    && fields.every((key) => normalize(left[key] || '') === normalize(right[key] || ''));
}

function individualPresentation(source, answer) {
  const analysis = source.analiseIndividual;
  if (source.filtros?.bestScope === 'historical') return historicalPresentation(source, answer);
  const athlete = source.filtros?.athlete || analysis.atleta;
  const lines = [];
  if (athlete) lines.push(`Melhores resultados — ${athlete}${analysis.provas.length === 1 ? ` — ${analysis.provas[0].prova}` : ''}`);
  const explanation = sportsExplanation(answer, source);
  if (!athlete || !source.filtros?.event || explanation !== sportsExplanation(undefined, source)) lines.push(explanation);
  const requested = source.filtros?.category;
  if (source.filtros?.personalRecord) lines.push('Recorde pessoal é tratado aqui como a melhor marca individual recuperada; não é uma afirmação de recorde oficial.');
  if (analysis.provas.length > 1) lines.push('As provas diferentes não são comparadas entre si.');
  if (!analysis.categoriaMaisRecente && !requested) lines.push('A categoria atual não pôde ser confirmada pelos resultados individuais recuperados.');
  const conditions = (entry) => [entry.ambiente, entry.cronometragem].filter(Boolean).join(' | ');
  const details = (row) => individualDetails(row);
  const markLine = (entry, title, prova) => {
    const row = entry.resultado;
    const suffix = conditions(entry);
    const display = readableMark(row);
    const points = row.pontos ? ` | Pontuação: ${row.pontos}` : '';
    return `${title} — ${prova}: ${display}${suffix ? ` (${suffix})` : ''}${points}${details(row) ? `\n${details(row)}` : ''}`;
  };
  const summaries = [];
  for (const event of analysis.provas) {
    if (!event.historicas.length) lines.push(`Não há marca comparável suficiente para ${event.prova} nos registros recuperados.`);
    if (!requested) for (const entry of event.historicas) {
      const current = event.categoriaAtual.some((item) => samePresentationResult(entry.resultado, item.resultado));
      lines.push(markLine(entry, current ? `Melhor marca histórica e na categoria ${analysis.categoriaMaisRecente.categoria}` : 'Melhor marca histórica', event.prova));
    }
    for (const entry of event.categoriaAtual) {
      if (requested ? categoryValue(entry.resultado.categoria) === requested : !event.historicas.some((item) => samePresentationResult(entry.resultado, item.resultado))) {
        lines.push(markLine(entry, `Melhor marca na categoria ${analysis.categoriaMaisRecente.categoria}`, event.prova));
      }
    }
    const historical = event.historicas.length === 1 ? event.historicas[0].resultado : null;
    const current = event.categoriaAtual.length === 1 ? event.categoriaAtual[0].resultado : null;
    if (historical && current && !requested && samePresentationResult(historical, current)) {
      summaries.push(`A melhor marca histórica também é a melhor marca recuperada na categoria ${analysis.categoriaMaisRecente.categoria} em ${event.prova}.`);
    } else {
      const eventPhrase = /^salto\b/i.test(event.prova) ? `no ${event.prova.toLocaleLowerCase('pt-BR')}` : `na prova de ${event.prova}`;
      if (historical && !requested) summaries.push(`A melhor marca histórica${athlete ? ` de ${athlete}` : ''} ${eventPhrase} é de ${readableMark(historical)}${historical.categoria ? `, obtida na categoria ${historical.categoria}` : ''}${historyYear(historical) ? `, em ${historyYear(historical)}` : ''}.`);
      if (current && (!requested || !source.filtros?.year)) summaries.push(`Na categoria ${analysis.categoriaMaisRecente.categoria}, a melhor marca recuperada${analysis.provas.length > 1 ? ` em ${event.prova}` : ''} é de ${readableMark(current)}${historyYear(current) ? `, obtida em ${historyYear(current)}` : ''}.`);
    }
  }
  if (summaries.length) lines.push(`Resumo dos desempenhos\n${summaries.join('\n')}`);
  const scope = analysis.provas[0];
  const single = analysis.provas.length === 1 && scope.historicas.length === 1 && scope.categoriaAtual.length <= 1;
  if (single && scope.historicas[0]?.resultado) {
    const best = scope.historicas[0].resultado;
    const others = (source.resultados || []).filter((row) => !isTeam(row) && normalize(row.prova) === normalize(scope.prova) && !samePresentationResult(row, best));
    if (others.length && source.filtros?.year) lines.push(`Outros resultados encontrados em ${source.filtros.year}:\n${others.map((row) => `- ${row.competicao || 'Competição não informada'}: ${displayMark(row) || 'marca não informada'}${readableWind(row.vento) ? `; vento: ${readableWind(row.vento)}` : ''}.`).join('\n')}`);
  }
  if (analysis.coletivos.length) {
    lines.push('Resultados coletivos (não entram na comparação individual):');
    for (const row of analysis.coletivos.slice(0, source.quantidadeNoContexto || 20)) {
      const items = Object.entries(sportsLabels).filter(([key]) => row[key] !== undefined && row[key] !== '')
        .map(([key, label]) => `${label}: ${String(row[key]).replace(/[\r\n\u2028\u2029]/g, ' ')}`);
      if (items.length) lines.push(`Resultado coletivo | ${items.join(' | ')}`);
    }
    if (analysis.coletivos.length > (source.quantidadeNoContexto || 20)) lines.push('A apresentação dos resultados coletivos foi limitada; refine os filtros para ver mais.');
  }
  if (source.coberturaParcial) lines.push('A cobertura da API é parcial; não é possível afirmar que todos os registros foram consultados. Refine os filtros.');
  if (source.apresentacaoParcial) lines.push(`A apresentação foi limitada a ${source.quantidadeNoContexto || 0} registros; a seleção considerou os registros recuperados antes desse limite.`);
  return lines.filter(Boolean).join('\n\n');
}

function individualDetails(row) {
  const lines = [];
  if (row.categoria) lines.push(`Categoria: ${row.categoria}`);
  const fields = ['competicao', 'data', 'posicao', 'equipe', 'vento', 'local', 'rankingAno', 'rankingCategoria', 'rankingHistorico', 'rankingGeral', 'rankingProva'];
  for (const key of fields) {
    const raw = row[key];
    if (raw === undefined || raw === '') continue;
    const formatted = key === 'vento' ? readableWind(raw) : key === 'posicao' ? String(raw).replace(/^(\d+)-f$/i, '$1º lugar') : String(raw).replace(/[\r\n\u2028\u2029]/g, ' ');
    if (formatted) lines.push(`- ${sportsLabels[key]}: ${formatted}`);
  }
  return lines.join('\n');
}

function readableMark(row) {
  if (!row) return 'não informada';
  const parsed = individualMark(row);
  if (parsed?.type === 'distance') return `${parsed.number.toFixed(2).replace('.', ',')} m`;
  if (parsed?.type === 'time') return formattedNumber(parsed.number, parsed.type);
  if (parsed?.type === 'points') return `${parsed.number} pontos`;
  return displayMark(row) || 'não informada';
}

function readableWind(value) {
  return /^[+-]?\d+[.,]\d+(?:\s*m\/s)?$/i.test(String(value || '')) ? `${String(value).replace(/\s*m\/s$/i, '')} m/s` : '';
}

function historicalPresentation(source, answer) {
  const analysis = source.analiseIndividual;
  const lines = [];
  for (const event of analysis.provas) {
    const historical = event.historicas.map((entry) => entry.resultado).filter(Boolean);
    if (!historical.length) { lines.push(`Melhor marca histórica — ${event.prova}: não confirmada.`); continue; }
    const global = bestIndividual(historical);
    const title = `Melhor marca histórica — ${source.filtros?.athlete || analysis.atleta || 'Atleta não informado'}`;
    const fields = [`Prova: ${event.prova}`, `Categoria: ${global.categoria || 'não informada'}`,
      `Competição: ${global.competicao || 'não informada'}`, `Data: ${global.data || 'não informada'}`];
    const wind = readableWind(global.vento);
    if (wind) fields.push(`Vento: ${wind}`);
    lines.push(title, readableMark(global), fields.join('\n'));
    const latest = (source.resumoAnual || annualSummary(source.resultados || [])).filter((entry) => normalize(entry.prova) === normalize(event.prova) && entry.melhor && (!source.filtros?.category || entry.categoria === source.filtros.category)).at(-1);
    if (latest && !samePresentationResult(latest.melhor, global)) {
      const row = latest.melhor;
      const latestFields = [`Categoria: ${row.categoria || 'não informada'}`,
        `Competição: ${row.competicao || 'não informada'}`, `Data: ${row.data || 'não informada'}`];
      const latestWind = readableWind(row.vento);
      if (latestWind) latestFields.push(`Vento: ${latestWind}`);
      lines.push(`Melhor marca em ${latest.ano}`, readableMark(row), latestFields.join('\n'));
    }
  }
  if (!analysis.provas.length) lines.push('Não há marca individual comparável suficiente nos registros recuperados.');
  if (analysis.coletivos.length) lines.push('Resultados coletivos não entram na seleção da melhor marca individual.');
  lines.push(...coveragePresentation(source, source.resultados || []));
  return lines.filter(Boolean).join('\n\n');
}

function rowPresentation(row, options = {}) {
  const items = [];
  const fields = options.history ? ['data', 'ano', 'marca', 'posicao', 'competicao', 'equipe', 'vento', 'local', 'integrantes',
    ...Object.keys(sportsLabels).filter((key) => !['atleta', 'prova', 'categoria', 'data', 'ano', 'marca', 'posicao', 'competicao', 'equipe', 'vento', 'local', 'integrantes'].includes(key))]
    : options.competition ? ['atleta', 'prova', 'categoria', 'marca', 'posicao', 'competicao', 'ano', 'data', 'equipe', 'local', 'integrantes']
    : Object.keys(sportsLabels);
  if (options.history && row.atleta && row.atleta !== options.athlete) items.push(`${sportsLabels.atleta}: ${String(row.atleta).replace(/[\r\n\u2028\u2029]/g, ' ')}`);
  for (const key of fields) if (row[key] !== undefined && row[key] !== '') items.push(`${sportsLabels[key]}: ${String(row[key]).replace(/[\r\n\u2028\u2029]/g, ' ')}`);
  if (options.history && !row.data && !row.dataOrdenacao) items.push('Data: não informada');
  if (options.competition && !row.marca) items.push('Marca: não informada');
  if (options.competition && !row.posicao) items.push('Posição: não informada');
  if (row.coletivo && row.integrantes) items.unshift('Resultado coletivo');
  return items.join(' | ');
}

function groupedHistory(rows, athlete = '', byYear = false) {
  if (byYear) {
    const years = new Map();
    for (const row of [...rows].sort(yearHistoryRows)) {
      const year = historyYear(row) || 'Ano não informado';
      if (!years.has(year)) years.set(year, []);
      years.get(year).push(row);
    }
    return [...years.entries()].map(([year, records]) => {
      const individual = records.filter((row) => !isTeam(row));
      const collective = records.filter(isTeam);
      return [`Ano ${year}`, ...(individual.length ? ['Resultados individuais:', ...groupedHistory(individual, athlete)] : []),
        ...(collective.length ? ['Resultados coletivos:', ...groupedHistory(collective, athlete)] : [])].join('\n\n');
    });
  }
  const groups = new Map();
  for (const row of [...rows].sort(chronologicalRows)) {
    const event = row.prova || 'Prova não informada'; const category = row.categoria || 'Categoria não informada';
    const key = JSON.stringify([normalize(event), category]);
    if (!groups.has(key)) groups.set(key, { event, category, rows: [] });
    groups.get(key).rows.push(row);
  }
  return [...groups.values()].map((group) => {
    const names = [...new Set(group.rows.map((row) => row.atleta).filter(Boolean))];
    const name = names.length === 1 && group.rows.every((row) => !row.coletivo || row.atleta) ? names[0] : athlete || '';
    return `${name ? `${name} — ` : ''}${group.event} — ${group.category}\n${group.rows.map((row) => `- ${rowPresentation(row, { history: true, athlete: name })}`).join('\n')}`;
  });
}

function annualSummaryPresentation(source) {
  const entries = source.resumoAnual || (source.filtros?.groupBy === 'year' ? annualSummary(source.resultados || []) : []);
  if (!entries.length) return [];
  return ['Resumo anual', ...entries.map((entry) => {
    const row = entry.melhor || {};
    return [`Ano: ${entry.ano}`, `Prova: ${entry.prova || 'não informada'}`, `Categoria: ${entry.categoria || 'não informada'}`,
      `Melhor marca: ${readableMark(entry.melhor)}`, `Competição: ${row.competicao || 'não informada'}`, `Data: ${row.data || 'não informada'}`,
      `Posição no ranking: ${entry.rankingAno || officialPosition(row, { year: entry.ano }) || 'não confirmada'}`,
      ...(entry.rankingCategoria ? [`Ranking na categoria: ${entry.rankingCategoria}`] : [])].join(' | ');
  })];
}

function recordEvidencePresentation(evidence = []) {
  const items = evidence.filter((item) => typeof item === 'string' && item.trim() || item && typeof item.citation === 'string' && item.citation.trim());
  const publishers = new Set();
  const responsible = new Set();
  const citations = [];
  for (const item of items) {
    let citation = typeof item === 'string' ? item : item.citation;
    const publisher = typeof item === 'string' ? '' : item.publisher;
    if (publisher && !publishers.has(publisher)) publishers.add(publisher);
    if (item.responsible && !responsible.has(item.responsible)) responsible.add(item.responsible);
    if (publisher && citation.startsWith(`Entidade: ${publisher} — `)) citation = citation.slice(`Entidade: ${publisher} — `.length);
    citations.push(citation);
  }
  const lines = [];
  for (const publisher of publishers) lines.push(`Entidade: ${publisher} (publicadora do documento).`);
  lines.push(responsible.size ? `Entidade responsável pelo reconhecimento do recorde: ${[...responsible].join(', ')} (conforme documento recuperado).`
    : 'Não foi possível confirmar a entidade responsável pelo reconhecimento do recorde nos dados recuperados.');
  if (citations.length) lines.push(`Fontes documentais recuperadas (não confirmam marcas esportivas):\n${citations.map((item, index) => `[${index + 1}] ${item}`).join('\n')}`);
  else lines.push('Não foi possível confirmar uma fonte documental verificável nos dados recuperados.');
  return lines;
}

function coveragePresentation(source, rows = []) {
  const lines = [];
  if (source?.coberturaParcial) lines.push('A cobertura da API é parcial; não é possível afirmar que todos os registros foram consultados. Refine os filtros.');
  if (source?.apresentacaoParcial) lines.push(`A apresentação foi limitada a ${source.quantidadeNoContexto || rows.length} registros; refine os filtros para ver mais resultados.`);
  if (source?.coberturaParcial || source?.apresentacaoParcial) {
    const pages = source.paginasConsultadas;
    const count = source.quantidadeRetornada ?? rows.length;
    lines.push(`Cobertura consultada: ${pages ? `${pages} página${pages === 1 ? '' : 's'}, ` : ''}${count} registro${count === 1 ? '' : 's'} recuperado${count === 1 ? '' : 's'}${Number.isInteger(source.totalInformado) ? ` de ${source.totalInformado} informados pela API` : '; total da API não informado'}.`);
    if (source.limiteChamadas) lines.push('O limite de 10 chamadas por turno foi atingido; a cobertura pode estar incompleta.');
  }
  if (source?.parcial && source.coberturaParcial === undefined && source.apresentacaoParcial === undefined) lines.push('A apresentação ou a cobertura foi limitada; refine os filtros. Não é possível afirmar que todos os registros foram consultados.');
  return lines;
}

function rankingPresentation(source, answer) {
  const lines = [sportsExplanation(answer, source), `RANKING BRASILEIRO MASTER — ${source.filtros?.tipoConsulta === 'melhor_marca' ? 'MELHOR MARCA' : source.filtros?.tipoConsulta === 'todas_marcas' ? 'TODAS AS MARCAS' : 'CONSULTA'}`];
  if (source.escopos?.length) lines.push(`Escopos recuperados: ${scopeText(source.escopos)}.`);
  const rankingRows = source.ranking?.length ? source.ranking : source.resultados || [];
  const rows = rankingRows.slice(0, source.limiteApresentacao || 20);
  let previousYear;
  for (const row of rows) {
    const currentYear = historyYear(row);
    if (source.filtros?.groupBy === 'year' && currentYear && currentYear !== previousYear) {
      lines.push(`ANO — ${currentYear}`);
      previousYear = currentYear;
    }
    const parts = [];
    if (source.ranking?.length) parts.push(`Posição no ranking: ${row.posicaoRanking ?? 'não confirmada'}`);
    for (const [key, label] of Object.entries(sportsLabels)) if (row[key] !== undefined && row[key] !== '') parts.push(`${label}: ${String(row[key]).replace(/[\r\n\u2028\u2029]/g, ' ')}`);
    if (!row.categoria) parts.push(`Categoria: ${source.filtros?.category || 'não informada'}`);
    if (!row.ano) parts.push(`Ano: ${source.filtros?.year && source.filtros.year !== 'todos' ? source.filtros.year : 'não informado'}`);
    if (row.coletivo && row.integrantes) parts.unshift('Resultado coletivo');
    if (row.atleta && !row.marca) parts.push('Marca: não informada');
    if (parts.length) lines.push(parts.join(' | '));
  }
  lines.push(...coveragePresentation(source, rows));
  return lines.filter(Boolean).join('\n\n');
}

function sportsPresentation(source, answer) {
  source = individualResults(source);
  if (source?.filtros?.rankingBrasil && !['compare', 'history'].includes(source.filtros.operation)) return rankingPresentation(source, answer);
  if (source?.analiseIndividual) return individualPresentation(source, answer);
  const explanation = sportsExplanation(answer, source);
  const rawRows = Array.isArray(source?.resultados) ? source.resultados : [];
  const rows = source?.filtros?.category ? rawRows.filter((row) => categoryValue(row.categoria) === source.filtros.category) : rawRows;
  const labels = sportsLabels;
  const operation = source?.filtros?.operation;
  const stats = source?.estatisticas;
  const lines = [];
  if (presentationKind(source) === 'history') {
    if (source.filtros?.groupBy === 'year') lines.push(...annualSummaryPresentation(source));
    lines.push(...groupedHistory(rows, source.filtros?.athlete, source.filtros?.groupBy === 'year'));
    if (!rows.length) lines.push('Não encontrei registros para o histórico do atleta nos filtros informados.');
    return [explanation, ...lines, ...coveragePresentation(source, rows)].filter(Boolean).join('\n\n');
  }
  if (presentationKind(source) === 'competition') {
    const ordered = [...rows].sort((left, right) => (position(left.posicao) ?? Infinity) - (position(right.posicao) ?? Infinity));
    lines.push(`Classificação da competição${source.filtros?.competition ? ` ${source.filtros.competition}` : ''}:`);
    lines.push(...ordered.map((row) => rowPresentation(row, { competition: true })));
    return [explanation, ...lines, ...coveragePresentation(source, rows)].filter(Boolean).join('\n\n');
  }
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
    for (const row of source.ranking.slice(0, source.limiteApresentacao || 20)) lines.push(`${row.posicaoRanking ?? 'Posição não informada'} — ${row.atleta || 'Atleta não informado'} | ${row.prova || 'Prova não informada'} | ${row.categoria || source.filtros?.category || 'Categoria não informada'} | ${row.ano || source.filtros?.year || 'Ano não informado'} | ${row.marca || 'Marca não informada'} (${row.origemRanking})${row.equipeRanking && source.filtros?.team && normalize(row.equipeRanking) !== normalize(source.filtros.team) ? `; marca do ranking pela equipe ${row.equipeRanking}; resultado da ${source.filtros.team}: ${row.marcaEquipe || 'não informado'}` : ''}.`);
  }
  if (operation === 'best' && !stats?.escopos?.length) lines.push('Não há marcas válidas comparáveis suficientes para identificar a melhor marca.');
  if (operation === 'best' && !source.filtros?.groupBy && stats?.escopos?.length > 1) {
    for (const scope of stats.escopos) lines.push(`Melhor marca — ${scope.prova}${scope.categoria ? ` ${scope.categoria}` : ''}: ${displayMark(scope.melhor)}.`);
  }
  if (operation === 'records') {
    lines.push('A nota de recorde da API não confirma, por si só, recorde estadual, brasileiro ou mundial.');
    const entities = [...new Set(rows.map((row) => row.entidade).filter(Boolean))];
    if (entities.length === 1) lines.push(`Entidade informada pela API: ${entities[0]}. Essa informação não comprova responsabilidade pelo reconhecimento.`);
    lines.push(...recordEvidencePresentation(source.evidenciaDocumental));
  }
  if (operation === 'relay') {
    lines.push('A marca de revezamento é coletiva; não representa uma marca individual.');
    if (rows.length && rows.every((row) => !row.integrantes)) lines.push('Os integrantes não foram informados pela API nos registros recuperados.');
    if (source.revezamentos?.length) for (const team of source.revezamentos) lines.push(`Equipe: ${team.equipe || 'não informada'} | Prova: ${team.prova || 'não informada'} | Categorias: ${team.categorias.join(', ') || 'não informadas'} | Marca coletiva: ${team.marca || 'não informada'} | Competição: ${team.competicao || 'não informada'} | Data: ${team.data || 'não informada'} | Posição: ${team.posicao || 'não informada'} | Integrantes da equipe: ${team.integrantes.join(', ') || 'não informados'}.`);
  }
  const displayed = operation === 'best' && lines.length ? rows.filter((row) => !stats?.escopos?.some((scope) => scope.melhor === row)) : rows;
  const resultLines = displayed.map((row) => {
    const items = Object.entries(labels).filter(([key]) => row[key] !== undefined && row[key] !== '' && (key !== 'recorde' || operation === 'records')
      && (key !== 'entidade' || operation !== 'records' || new Set(rows.map((item) => item.entidade).filter(Boolean)).size !== 1))
      .map(([key, label]) => `${label}: ${String(row[key]).replace(/[\r\n\u2028\u2029]/g, ' ')}`);
    if (row.atleta && !row.marca) items.push('Marca: não informada');
    if (row.atleta && !row.posicao) items.push('Posição: não informada');
    if (isTeam(row) && row.integrantes) items.unshift('Resultado coletivo');
    return items.join(' | ');
  });
  if ((operation !== 'relay' || !source.revezamentos?.length) && (operation !== 'best' || !stats?.escopos?.length)) lines.push(...resultLines);
  lines.push(...coveragePresentation(source, rows));
  return [explanation, ...lines].filter(Boolean).join('\n\n');
}

module.exports = { createResultsService, unavailable, clarification, baseUrl, rankingPublicUrl, historicalCompetitionUrl, athleteHistoryUrl, rankingLinks, ResultsError, sportsPresentation, sportsExplanation, individualResults, sportsEmpty, recordEvidencePresentation };
