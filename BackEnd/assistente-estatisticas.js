const { normalize } = require('./assistente-roteador');

function text(value) { return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''; }

function position(value) {
  const match = text(value).match(/(?:^|#|\(\s*#?)(\d+)(?=\s*[\])ºª°]|$|[-–])/u);
  return match ? Number(match[1]) : null;
}

function ranked(value) {
  const match = text(value).match(/#(\d+)\s*\)?/u);
  return match ? Number(match[1]) : null;
}

function category(value) { return text(value).match(/\b[MWX]\d{2,3}\b/iu)?.[0]?.toUpperCase() || ''; }
function year(value) { return text(value).match(/\b(?:19|20)\d{2}\b/u)?.[0] || ''; }

function kind(event) {
  const name = normalize(event);
  if (/\b(?:pentatlo|heptatlo|decatlo|pontos)\b/.test(name)) return null;
  if (/\b(?:salto|saltos|arremesso|lancamento|lancamentos|peso|disco|dardo|martelo|martelete)\b/.test(name)) return 'distance';
  if (/\b(?:marcha|barreiras|obstaculos|corrida|revezamento|cross|maratona|metros)\b/.test(name) || /^\d+\s*m$/.test(name)
    || /^\d+\s*x\s*\d+/.test(name) || /^\d+\s*(?:km|k)\b/.test(name)) return 'time';
  return null;
}

function markNumber(value, event) {
  let raw = text(value);
  if (!raw || /^(?:dns|dnf|dq|dsq|nm|n\/a|[-–—]+|s\/m|sem marca)$/iu.test(raw)) return null;
  raw = raw.replace(/\s*\([+-]?\d+[.,]\d+\s*(?:m\/s)?\)$/iu, '').trim();
  raw = raw.replace(/(?:\s*(?:metros?|m|segundos?|s|pts|pontos))$/iu, '').trim();
  if (/^[+-]?\d+(?:[.,]\d+)?$/.test(raw)) {
    const number = Number(raw.replace(',', '.'));
    return Number.isFinite(number) && number >= 0 ? number : null;
  }
  if (!/^\d{1,2}:\d{1,2}(?::\d{1,2})?(?:[.,]\d{1,3})?$/.test(raw)) return null;
  const parts = raw.replace(',', '.').split(':').map(Number);
  if (parts.slice(1).some((part) => part >= 60)) return null;
  const number = parts.reduce((total, part) => total * 60 + part, 0);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function mark(row) {
  const event = row.prova || row.event;
  const type = kind(event);
  if (!type) return null;
  const number = markNumber(row.marcaOriginal ?? row.original_mark ?? row.marca ?? row.mark, event);
  if (number === null) return null;
  return { number, type };
}

function comparable(row) {
  const event = normalize(row.prova || row.event);
  const category = categoryOf(row);
  const environment = normalize(row.ambiente || row.environment);
  const timing = normalize(row.cronometragem || row.timing);
  return [event, category, isTeam(row) ? 'team' : 'individual', environment, timing].join('|');
}

function categoryOf(row) { return category(row.categoria || row.category || row.categoriaRanking || row.ranking_category); }
function rowYear(row) { return year(row.ano || row.year || row.anoRanking || row.ranking_year); }
function isTeam(row) { return Number(row.is_team ?? row.coletivo) > 0 || Boolean(Array.isArray(row.atletas || row.athletes) ? (row.atletas || row.athletes).length : row.atletas || row.athletes); }
function athleteName(row) { return text(row.atleta || row.athlete || row.athlete_id); }
function competition(row) { return text(row.competicao || row.competition || row.ranking_competition); }

function identity(row) {
  const explicit = text(row.id ?? row.result_id ?? row.performance_id ?? row.record_id);
  if (explicit) return `id:${explicit}`;
  return JSON.stringify([athleteName(row), text(row.prova || row.event), categoryOf(row), rowYear(row), competition(row),
    text(row.data || row.event_date_order || row.event_date), text(row.marcaOriginal || row.original_mark || row.marca || row.mark),
    text(row.posicao || row.position || row.position_number), text(row.equipe || row.team), text(row.vento || row.wind), isTeam(row),
    text(row.atletas || row.athletes), text(row.ranking_category || row.categoriaRankingOriginal), text(row.ranking_year || row.anoRankingOriginal)]);
}

function deduplicate(rows) {
  const seen = new Set();
  return rows.filter((row) => {
    const key = identity(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function dateOrder(row) {
  const raw = text(row.dataOrdenacao || row.event_date_order || row.data || row.event_date);
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

function groupKey(row) { return comparable(row); }
function bestIn(rows) {
  const valid = rows.map((row) => ({ row, mark: mark(row) })).filter((entry) => entry.mark);
  if (!valid.length) return null;
  const type = valid[0].mark.type;
  if (valid.some((entry) => entry.mark.type !== type)) return null;
  return valid.reduce((best, entry) => type === 'distance' ? entry.mark.number > best.mark.number ? entry : best
    : entry.mark.number < best.mark.number ? entry : best);
}

function groups(rows, key) {
  const grouped = new Map();
  for (const row of rows) {
    const group = key(row);
    if (!group) continue;
    if (!grouped.has(group)) grouped.set(group, []);
    grouped.get(group).push(row);
  }
  return [...grouped.values()];
}

function summarize(rows) {
  const groupsByScope = groups(rows, groupKey);
  const scopes = groupsByScope.filter((group) => group.some((row) => mark(row))).map((group) => {
    const best = bestIn(group);
    const valid = group.filter((row) => mark(row)).sort((left, right) => dateOrder(left).localeCompare(dateOrder(right)));
    const dates = valid.filter((row) => dateOrder(row));
    const competitions = [...new Set(group.map((row) => {
      const name = normalize(competition(row));
      return name ? JSON.stringify([name, rowYear(row), text(row.edicao || row.edition)]) : '';
    }).filter(Boolean))];
    const average = valid.length > 1 ? valid.reduce((sum, row) => sum + mark(row).number, 0) / valid.length : null;
    const first = dates[0] && mark(dates[0]);
    const last = dates.at(-1) && mark(dates.at(-1));
    return {
      prova: group[0].prova || group[0].event, categoria: categoryOf(group[0]), coletivo: isTeam(group[0]),
      tipo: best.mark.type, melhor: best.row, media: average, quantidadeResultados: group.length, quantidadeCompeticoes: competitions.length,
      evolucao: valid, variacao: first && last && dates.length > 1 ? (last.number - first.number) : null,
      melhorPosicao: group.map((row) => position(row.posicao || row.position || row.position_number)).filter(Number.isInteger).sort((a, b) => a - b)[0] ?? null
    };
  });
  return scopes;
}

function statistics(rows, query = {}) {
  const unique = deduplicate(rows);
  const scopes = summarize(unique);
  const bestBy = (key) => groups(unique, key).map((group) => ({ chave: key(group[0]), melhor: bestIn(group)?.row || null })).filter((entry) => entry.melhor);
  const allCompetitions = [...new Set(unique.map((row) => competition(row) ? JSON.stringify([normalize(competition(row)), rowYear(row), text(row.edicao || row.edition)]) : '').filter(Boolean))];
  const allYears = [...new Set(unique.map(rowYear).filter(Boolean))];
  const byAthlete = new Map();
  for (const row of unique) {
    const names = isTeam(row) ? text(row.atletas || row.athletes || row.integrantes).split(/,\s*/).map((name) => name.replace(/\s*\([MWX]\d{2,3}\)$/iu, '').trim()).filter(Boolean) : [athleteName(row)].filter(Boolean);
    for (const name of names) {
      if (!byAthlete.has(name)) byAthlete.set(name, []);
      byAthlete.get(name).push(row);
    }
  }
  const participacoes = [...byAthlete.entries()].map(([atleta, records]) => ({
    atleta, quantidadeCompeticoes: [...new Set(records.map((row) => competition(row) ? JSON.stringify([normalize(competition(row)), rowYear(row), text(row.edicao || row.edition)]) : '').filter(Boolean))].length,
    quantidadeResultados: records.length
  })).sort((left, right) => right.quantidadeCompeticoes - left.quantidadeCompeticoes || left.atleta.localeCompare(right.atleta, 'pt-BR'));
  const melhorias = [];
  for (const [atleta, records] of byAthlete) {
    for (const group of groups(records.filter((row) => !isTeam(row)), groupKey)) {
      const valid = group.filter((row) => mark(row) && dateOrder(row)).sort((left, right) => dateOrder(left).localeCompare(dateOrder(right)));
      if (valid.length < 2) continue;
      const first = valid[0]; const last = valid.at(-1); const initial = mark(first); const final = mark(last);
      if (initial.type !== final.type) continue;
      const difference = final.number - initial.number;
      if (initial.type === 'distance' ? difference > 0 : difference < 0) melhorias.push({ atleta, prova: first.prova || first.event, categoria: categoryOf(first), inicio: first, fim: last, variacao: difference });
    }
  }
  return {
    quantidadeResultados: unique.length, quantidadeCompeticoes: allCompetitions.length, quantidadeAtletas: byAthlete.size,
    anos: allYears.sort(), escopos: scopes, participacoes, melhorias,
    melhorPorAno: bestBy((row) => rowYear(row) && `${rowYear(row)}|${comparable(row)}`),
    melhorPorCategoria: bestBy((row) => categoryOf(row) && `${categoryOf(row)}|${comparable(row)}`),
    melhorPorCompeticao: bestBy((row) => competition(row) && `${normalize(competition(row))}|${rowYear(row)}|${comparable(row)}`)
  };
}

function displayMark(row) { return text(row.marca || row.mark); }
function formattedNumber(number, type) {
  if (!Number.isFinite(number)) return '';
  if (type === 'distance') return `${number.toFixed(2).replace('.', ',')} metros`;
  const rounded = Math.round(number * 100);
  if (rounded < 6000) return `${(rounded / 100).toFixed(2).replace('.', ',')} s`;
  const minutes = Math.floor(rounded / 6000);
  return `${minutes}:${((rounded % 6000) / 100).toFixed(2).padStart(5, '0').replace('.', ',')}`;
}

module.exports = { category, year, position, ranked, kind, mark, markNumber, isTeam, athleteName, competition, rowYear, dateOrder, deduplicate, statistics, displayMark, formattedNumber };
