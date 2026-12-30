const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const stopWords = new Set(['atleta', 'atletas', 'competicao', 'competicoes', 'campeonato', 'campeonatos',
  'resultado', 'resultados', 'marcas', 'marca', 'desempenho', 'historico', 'ranking', 'classificacao',
  'esportivo', 'esportivos', 'prova', 'provas', 'evento', 'eventos', 'associacao', 'associacoes',
  'informacoes', 'informacao', 'todas', 'todos', 'melhor', 'melhores', 'quais', 'qual', 'quem',
  'pode', 'poderia', 'mostre', 'consultar', 'consulta', 'me', 'os', 'as', 'o', 'a', 'e', 'de',
  'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas', 'por', 'sobre', 'para', 'com',
  'ano', 'categoria', 'genero', 'masculino', 'feminino', 'misto', 'recorde', 'recordes',
  'compare', 'comparar', 'comparacao', 'dois', 'duas', 'mais', 'menos', 'quantos', 'quantas',
  'quantidade', 'participaram', 'participou', 'estao', 'entre', 'primeiros', 'primeiras', 'uca', 'anual', 'anuais']);

const eventNames = [
  ['60m', /\b60\s*(?:m|metros)\b/], ['100m', /\b100\s*(?:m|metros)\b/],
  ['200m', /\b200\s*(?:m|metros)\b/], ['400m', /\b400\s*(?:m|metros)\b/],
  ['800m', /\b800\s*(?:m|metros)\b/], ['1000m', /\b1[ .]?000\s*(?:m|metros)\b/],
  ['1500m', /\b1[ .]?500\s*(?:m|metros)\b/], ['3000m', /\b3[ .]?000\s*(?:m|metros)\b/],
  ['5000m', /\b5[ .]?000\s*(?:m|metros)\b/], ['10000m', /\b10[ .]?000\s*(?:m|metros)\b/],
  ['4x100m', /\b4\s*[x×]\s*100\s*(?:m|metros)?\b/], ['4x400m', /\b4\s*[x×]\s*400\s*(?:m|metros)?\b/],
  ['Salto em Altura', /\bsalto (?:em )?altura\b/], ['Salto com Vara', /\bsalto com vara\b/],
  ['Salto em Distância', /\bsalto (?:em )?distancia\b/], ['Salto Triplo', /\bsalto triplo\b/],
  ['Arremesso de Peso', /\barremesso de peso\b/], ['Lançamento de Disco', /\blancamento de disco\b/],
  ['Lançamento de Dardo', /\blancamento de dardo\b/], ['Lançamento de Martelo', /\blancamento de martelo\b/],
  ['Lançamento de Martelete', /\blancamento de martelete\b/], ['Pentatlo', /\bpentatlo\b/],
  ['Heptatlo', /\bheptatlo\b/], ['Decatlo', /\bdecatlo\b/]
];

const rankingEvents = [
  ['Milha', /\bmilha\b/], ['2000m', /\b2[ .]?000\s*(?:m|metros)\b(?!\s+(?:com|marcha|cross))/],
  ['20km', /\b20\s*(?:km|quilometros)\b(?!\s+(?:marcha|cross))/], ['Meia Maratona', /\bmeia maratona\b/],
  ['Maratona - Equipe', /\bmaratona\s*(?:-\s*)?equipe\b/], ['Maratona', /\bmaratona\b/], ['Pentathrows', /\bpentathrows\b/],
  ['Tetrathrows', /\btetrathrows\b/], ['Pentatlo Indoor', /\bpentatlo indoor\b/],
  ['4x200m', /\b4\s*[x×]\s*200\s*(?:m|metros)?\b/], ['4xMedley', /\b4\s*[x×]\s*medley\b/],
  ['4x(100m, 200m, 400m, 800m)', /\b4\s*x\s*100m\s+200m\s+400m\s+800m\b/],
  ['8km Cross Country - Equipe', /\b8\s*(?:km|quilometros)\s*cross country\s*(?:-\s*)?equipe\b/],
  ['10km Cross Country - Equipe', /\b10\s*(?:km|quilometros)\s*cross country\s*(?:-\s*)?equipe\b/],
];

function text(value, limit = 100) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, limit) : '';
}

function redactPersonal(value) {
  return String(value || '')
    .replace(/\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g, '[dado pessoal omitido]')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[dado pessoal omitido]')
    .replace(/\b\d{2}[/-]\d{2}[/-]\d{4}\b/g, '[dado pessoal omitido]')
    .replace(/(?:\+55\s*)?(?:\(?\d{2}\)?[\s.-]*)\d{4,5}[\s.-]\d{4}\b/g, '[dado pessoal omitido]');
}

function validName(value) {
  const name = text(value, 100).replace(/[?!,;:]+$/g, '').replace(/(?<!\b[\p{L}])\.$/u, '').trim();
  const parts = name.split(' ');
  if (parts.length < 2 || parts.length > 8 || !/^[\p{L}][\p{L}.'’ -]*$/u.test(name)) return '';
  if (stopWords.has(normalize(parts[0]))) return '';
  if (/\b(?:determinado|determinada|algum|alguma|qualquer|exemplo|fulano|cicrano|beltrano|placeholder|nome)\b/i.test(name)) return '';
  return name;
}

function singleAthlete(value) {
  const name = text(value, 100).replace(/[?!,;:.]+$/g, '').trim();
  if (!/^[\p{L}]{2,40}$/u.test(name) || stopWords.has(normalize(name))
    || /^(?:brasileir[oa]s?|mundia(?:l|is)|estadua(?:l|is)|oficiais|hist[oó]ric[ao]s?|pessoal|individual|coletiv[ao]|anual|geral|atual|nacional|internacional|masculin[ao]|feminin[ao]|competiu|participou|melhorou|venceu|ganhou|cbat|wma|uca|world|athletics)$/iu.test(name)) return '';
  return name;
}

function athleteName(message) {
  const quoted = message.match(/["“]([^"”]{2,100})["”]/u);
  if (quoted && (validName(quoted[1]) || singleAthlete(quoted[1]))) return validName(quoted[1]) || singleAthlete(quoted[1]);
  const explicit = message.match(/(?:\b(?:nome(?:\s+(?:do|da|de))?\s+atleta|atleta(?:\s+chamad[oa])?|desempenho|hist[oó]rico|marcas?|resultados?|classifica[cç][aã]o|ranking|recordes?)\s+(?:(?:do|da|de|dos|das|para|por|sobre)\s+)?(?:o\s+atleta\s+|a\s+atleta\s+|atleta\s+)?)([^?!,;]{2,120})/iu);
  const count = message.match(/\b(?:quantas|quantos|quantidade de|numero de)\s+competi[cç][oõ]es\s+(?:(?:do|da|de|dos|das)\s+)?(?:atleta\s+)?([^?!,;]{2,120})/iu);
  const generic = [...message.matchAll(/\b(?:do atleta|da atleta|de atleta|do|da|de|sobre|para)\s+(?=([^?!,;]{2,120}))/giu)].map((match) => match[1]);
  for (const candidate of [count?.[1], explicit?.[1], ...generic]) {
    if (!candidate) continue;
    if (candidate === explicit?.[1] && /^(?:brasileir[oa]s?|master|nacional|geral|por marcas|de marcas|anual)\b/iu.test(candidate)) continue;
    const cleaned = candidate.replace(/^(?:hist[oó]ric[ao]s?|pessoal|individual|oficial|oficiais|mundia(?:l|is)|brasileir[oa]s?|estadua(?:l|is))\s+(?:(?:do|da|de|dos|das)\s+)?/iu, '')
      .split(/,|\s+(?:(?:em|no|na|nos|nas|durante|pela|pelo|entre|ao|aos|desde|at[eé])\s+|por\s+(?:ano|temporada|categoria|prova|competi[cç][aã]o)|(?:na|no|da|do)\s+(?:competi[cç][aã]o|campeonato)|(?:ano|categoria|prova|g[eê]nero|competi[cç][aã]o|campeonato|torneio|trof[eé]u|ta[cç]a|copa|nascimento|nascido|nascida|cpf|email|telefone|obteve|obter|conquistou|venceu|ganhou|teve|fez|participou|alcan[cç]ou|atingiu|ficou|registrou|apresentou|competiu|correu|tem|possui|realizou)\b)/iu)[0]
      .replace(/\s+(?:em|no|na|durante)\s*$/iu, '').trim();
    const event = eventName(candidate);
    const eventText = normalize(event);
    if (event && (normalize(cleaned) === eventText.split(' ')[0] || normalize(cleaned).startsWith(`${eventText} `))) continue;
    const name = validName(cleaned) || singleAthlete(cleaned);
    if (name) return name;
  }
  return '';
}

function explicitSportsResume(message) {
  return /\b(?:volt(?:ando|ar)|retom(?:ando|ar))\b.{0,35}\b(?:resultados?|marcas?|hist[oó]rico|ranking|desempenho|atletismo|atleta|esportes|assunto esportivo)\b/i.test(normalize(message));
}

function possessiveSports(message) {
  return /\b(?:meu|minha|meus|minhas)\b/i.test(message)
    && /\b(?:hist[oó]rico|desempenho|resultados?|marcas?|ranking|prova|competi[cç][aã]o|recorde|classifica[cç][aã]o|evolu[cç][aã]o)\b/i.test(message);
}

function sportsContext(history, allowTopicChange = false) {
  for (let index = history.length - 1; index >= 0; index--) {
    if (history[index].role !== 'user') continue;
    const route = classify(history[index].content, history.slice(0, index));
    if (route.category === 'sports') return route;
    if (!allowTopicChange && (route.category !== 'general' || !/^(?:e |mas |tambem |e quanto |qual |quais |em |no |na |nos |nas )/.test(normalize(history[index].content))
      && !/^(?:19|20)\d{2}$/.test(history[index].content.trim()))) return null;
  }
  return null;
}

function comparisonAthletes(message) {
  const quoted = [...message.matchAll(/["“]([^"”]{2,100})["”]/gu)].map((match) => validName(match[1])).filter(Boolean);
  if (quoted.length >= 2) return quoted.slice(0, 2);
  const match = message.match(/\b(?:entre|comparar|compare|compara[cç][aã]o(?:\s+entre)?|versus|vs)\s+(.+)/iu);
  if (!match) return [];
  const subject = match[1].replace(/^(?:(?:os|as)\s+)?(?:resultados?|desempenho|marcas?)\s+(?:(?:de|do|da|dos|das)\s+)?/iu, '');
  const split = subject.split(/\s+(?:e|versus|vs|contra|com)\s+|;|,/iu);
  if (split.length < 2) return [];
  const clean = (part) => part.trim().split(/\s+(?:nos?|nas?|em|durante|no ano|na categoria|na prova|no salto|nos resultados|em resultados)\b/iu)[0]
    .replace(/[?.!]+$/u, '').trim();
  const names = split.slice(0, 2).map((part) => validName(clean(part))).filter(Boolean);
  return names.length === 2 ? names : [];
}

function sportsIntent(message) {
  const value = normalize(message);
  const comparison = /\b(?:compare|comparar|comparacao|versus|vs|contra)\b/.test(value);
  const comparisonScope = comparison && /\b(?:entre\s+(?:as\s+|diferentes\s+)?competicoes|compar(?:e|ar)\s+(?:as\s+)?competicoes|por\s+competicao)\b/.test(value) ? 'competitions' : undefined;
  const relay = /\b(?:revezamento|revezamentos|revezamento[s]?|equipe[s]? de revezamento|integrantes?|integrou|integraram|participou da equipe)\b/.test(value)
    || /\b4\s*x\s*(?:100|400)\b/.test(value);
  const count = /\b(?:quantos|quantas|quantidade|mais competicoes|mais competicao|participou de mais|participaram de mais|numero de competicoes|total de competicoes)\b/.test(value);
  const improvement = /\b(?:melhoraram|melhorou|evoluiu|evoluiram|evolucao|progrediu|progrediram|variacao|melhoria)\b/.test(value);
  const average = /\b(?:media|medias)\b/.test(value);
  const history = /\b(?:historico|trajetoria|ao longo|todos os anos|todas as edicoes)\b/.test(value);
  const best = /\b(?:melhor(?:es)? (?:marcas?|resultados?)|maior marca|menor tempo|melhor desempenho)\b/.test(value);
  const bestScope = best && /\b(?:historica|historico|geral)\b/.test(value) ? 'historical'
    : best && /\b(?:por categoria|na categoria|categoria)\b/.test(value) ? 'category'
    : best && /\b(?:por (?:ano|temporada)|ano a ano|em cada ano|anual|anuais)\b/.test(value) ? 'annual' : undefined;
  const ranking = /\b(?:ranking|rankings)\b/.test(value);
  const classification = /\bclassificac(?:ao|oes)\b/.test(value);
  const records = /\b(?:recorde|recordes)\b/.test(value);
  const personalRecord = /\brecorde pessoal\b/.test(value);
  const groupBy = /\b(?:por (?:ano|temporada)|ano a ano|em cada ano)\b/.test(value) || best && /\b(?:anual|anuais)\b/.test(value) ? 'year' : /\bpor categoria\b/.test(value) ? 'category'
    : /\bpor competicao\b/.test(value) ? 'competition' : undefined;
  const team = /\b(?:uca|uca master|equipe uca|da uca|pela uca)\b/.test(value) && /\b(?:atletas?|equipe|ranking|resultados?|marcas?|competicoes?|participaram|participou|classificacao|desempenho|historico)\b/.test(value);
  const top = value.match(/\b(?:top|primeiros|primeiras)\s+(\d{1,3})\b/)?.[1]
    || value.match(/\b(\d{1,3})\s+primeiros?\b/)?.[1]
    || (/\b(?:dez|10)\s+primeiros?\b/.test(value) ? '10' : '');
  const operation = comparison ? 'compare' : relay ? 'relay' : count ? 'count' : average ? 'average'
    : improvement ? 'evolution' : ranking ? 'ranking' : best && athleteName(message) || personalRecord && athleteName(message) ? 'best' : history ? 'history' : classification ? 'classification'
    : records ? 'records' : best ? 'best' : undefined;
  return { operation, comparison, comparisonScope, relay, count, improvement, average, history, best, bestScope, ranking, classification, records, personalRecord, groupBy, team, top: top ? Number(top) : undefined };
}

function eventName(message) {
  const value = normalize(message);
  for (const [name, pattern] of rankingEvents) if (pattern.test(value)) return name;
  const hurdles = value.match(/\b(60|80|100|110|200|300|400)\s*(?:m|metros)?\s*(?:com\s+)?barreiras\b/);
  if (hurdles) return `${hurdles[1]}m com Barreiras`;
  const obstacle = value.match(/\b(2[ .]?000|3[ .]?000)\s*(?:m|metros)?\s*(?:com\s+)?obstaculos\b/);
  if (obstacle) return `${obstacle[1].replace(/[^0-9]/g, '')}m com Obstáculos`;
  const march = value.match(/\b(3[ .]?000|5[ .]?000|10[ .]?000|20)\s*(?:m|metros|km)?\s*marcha\b/);
  if (march) return march[1] === '20' ? '20km Marcha' : `${march[1].replace(/[^0-9]/g, '')}m Marcha`;
  for (const [name, pattern] of eventNames) if (pattern.test(value)) return name;
  return '';
}

function rankingScope(message) {
  return /\branking\s+(?:(?:brasileir[oa]|brasil|nacional|master)|(?:por|de)\s+marcas?)\b/i.test(normalize(message))
    || /\b(?:quais|liste|mostre)\b.*\b(?:provas|categorias)\b/i.test(message) && !/\batletismo master\b/i.test(message) && Boolean(bareAthlete(athleteName(message)));
}

function allEvents(message) {
  return /\b(?:tod[ao]s?(?: as)? provas|todas as modalidades|prova\s*[:=]?\s*(?:todas|todos)|provas?\s+todas?)\b/iu.test(normalize(message));
}

function bareAthlete(message) {
  const clean = text(message).replace(/[?.!]+$/u, '').trim();
  if (!validName(clean)) return '';
  const parts = clean.split(' ');
  const connectors = new Set(['da', 'de', 'do', 'dos', 'das', 'e']);
  const capitalized = parts.filter((part) => /^\p{Lu}/u.test(part) && !connectors.has(part.toLowerCase()));
  if (capitalized.length < 2 || parts.some((part) => !/^\p{Lu}/u.test(part) && !connectors.has(part.toLowerCase()))
    || /^(?:estadual|trof[eé]u|campeonato|ta[cç]a|copa|ranking|resultados?|atleta|prova)\b/iu.test(clean)) return '';
  return clean;
}

function rankingMode(message) {
  const value = normalize(message);
  const all = /\b(?:todas?(?: as)? marcas?|todas?(?: as)? marcas? registradas?|todos os resultados|registros completos)\b/.test(value) || /^(?:todas?|todos)$/i.test(value);
  const best = /\b(?:melhor(?:es)? marcas?|marca mais alta|maior marca|menor tempo|melhor desempenho)\b/.test(value)
    || /^(?:melhor|a melhor)$/i.test(value);
  return all && best ? null : all ? 'todas_marcas' : best ? 'melhor_marca' : null;
}

function rankingGender(message) {
  const value = normalize(message);
  if (/\bfeminino\b|\bfeminina\b|\bgenero\s+f\b|\bsexo\s+f\b/.test(value)) return 'W';
  if (/\bmasculino\b|\bmasculina\b|\bgenero\s+m\b|\bsexo\s+m\b/.test(value)) return 'M';
  if (/\bmisto\b|\bmista\b|\bgenero\s+x\b|\bsexo\s+x\b/.test(value)) return 'X';
  const category = message.match(/\b([MWXF])\s?(?:\d{2,3}|XX)\b/i)?.[1]?.toUpperCase();
  return category === 'F' ? 'W' : category || '';
}

function rankingCategory(message) {
  const match = message.match(/\b([MWXF])\s?(\d{2,3}|XX)\b/i);
  if (!match) return '';
  const gender = match[1].toUpperCase() === 'F' ? 'W' : match[1].toUpperCase();
  return `${gender}${match[2].toUpperCase()}`;
}

function rankingEvent(message) {
  if (allEvents(message)) return '';
  const known = eventName(message);
  if (known) return known;
  const explicit = message.match(/\bprova\s*[:=]\s*([^;!?]+)|\bna prova\s+([^;!?]+)/iu);
  if (!explicit) return '';
  const raw = (explicit[1] || explicit[2]).split(/\s+(?:em|no ano|categoria|g[eê]nero|melhor|todas?)\b|\s*,/iu)[0].trim();
  return raw && !/^(?:brasileir[oa]|ranking|master)$/i.test(raw) ? text(raw) : '';
}

function knownSportsEvent(name) {
  return eventNames.some(([event]) => normalize(event) === normalize(name))
    || /\b(?:\d+m com (?:Barreiras|Obstáculos)|\d+(?:m|km) Marcha)\b/i.test(name);
}

function rankingAthlete(message) {
  const colon = message.split(':').at(-1).trim();
  const direct = bareAthlete(colon);
  if (direct) return direct;
  const explicit = message.match(/\b(?:nome(?:\s+do)?\s+atleta|atleta(?:\s+chamad[oa])?)\s*[:=]?\s+([^;!?]+)/iu);
  if (explicit) {
    const candidate = explicit[1].split(/\s+(?:na prova|no salto|em|categoria|ano|g[eê]nero|melhor|todas?)\b|\s*,/iu)[0].trim();
    const name = validName(candidate);
    if (name) return name;
  }
  return athleteName(message);
}

function competitionName(message) {
  const match = message.match(/\b(?:competi[cç][aã]o|campeonato|torneio|trof[eé]u|ta[cç]a|copa)\s+([^?!.;]{2,100})/iu);
  if (!match) return '';
  const raw = match[1].split(/\s+(?:em|no|na|nos|nas|durante|categoria|prova|ano|atleta|com|para)\b/iu)[0].trim();
  const value = /^(?:competi[cç][aã]o)$/i.test(match[0].split(' ')[0]) ? raw.replace(/^(?:de|do|da)\s+/i, '') : raw;
  const normalized = normalize(value);
  if (!value || stopWords.has(normalized.split(' ')[0]) || /^(?:de|do|da|dos|das|de atletas|de competicoes|uma|um|alguma|algum|qualquer|determinada|determinado|exemplo|x|xyz)$/.test(normalized)) return '';
  if (/^(?:trof[eé]u|ta[cç]a|copa|campeonato|torneio)$/i.test(match[0].split(' ')[0])) return text(`${match[0].split(' ')[0]} ${value}`, 100);
  return text(value, 100);
}

function classify(message, history = []) {
  const value = normalize(message);
  const intent = sportsIntent(message);
  const previous = [...history].reverse().find((item) => item.role === 'assistant');
  const previousUser = [...history].reverse().find((item) => item.role === 'user');
  const asksName = Boolean(previous && /(?:nome (?:completo )?do atleta|nome completo|qual (?:[eé] )?(?:o nome|atleta)|qual atleta)/i.test(previous.content));
  const followupCue = /^(?:e |mas |tambem |e quanto |qual |quais |em |no |na |nos |nas )/.test(value)
    || /^(?:19|20)\d{2}$/.test(message.trim());
  const resumeSports = explicitSportsResume(message);
  const possessive = possessiveSports(message);
  const contextual = (followupCue || resumeSports || possessive) && previousUser ? sportsContext(history, resumeSports) : null;
  const narrowSportsFollowup = (/^(?:e |mas |tambem |e quanto |em |no |na |nos |nas )/.test(value)
    || /^(?:qual|quais)\s+(?:categoria|prova|ano)\b/.test(value) && !/\b(?:atletismo|master|regras?|regulamentos?|normas?|documentos?)\b/.test(value))
    && /\b(?:categoria|prova|ano)\b/.test(value);
  const rankingFollowup = Boolean(previousUser && (!/\bhist[oó]rico\b/iu.test(message) || intent.ranking) && (rankingScope(previousUser.content) || bareAthlete(previousUser.content) || contextual?.query?.rankingBrasil)
    && (previous && /melhor marca ou todas as marcas|qual atleta|informe.*(?:prova|categoria|ano)|refine.*(?:prova|categoria)/i.test(previous.content)
      || resumeSports || /^(?:todas?|todos|melhor|e |mas |tambem |em |no |na |nos |nas )/i.test(message) || /^(?:19|20)\d{2}$/.test(message.trim())));
  const namedRanking = Boolean(athleteName(message) && !competitionName(message) && (intent.ranking
    || (intent.classification || /\b(?:posi[cç][aã]o|posi[cç][oõ]es|coloca[cç][aã]o|lugar)\b/iu.test(message)) && Boolean(rankingEvent(message))
    || intent.best && !intent.personalRecord && !/\b(?:hist[oó]ric[ao]s?|pessoal|individual)\b/iu.test(message)
      && (/\bpor prova\b/iu.test(message) || /\bmelhores resultados\b/iu.test(message) && Boolean(rankingEvent(message)) && /\b(?:por ano|ano a ano|em cada ano)\b/iu.test(message))));
  const ranking = rankingScope(message) || rankingFollowup || namedRanking || Boolean(bareAthlete(message)) && !asksName;
  if (ranking) {
    const prior = rankingFollowup ? contextual || classify(previousUser.content, []) : null;
    const names = comparisonAthletes(message);
    const currentMode = rankingMode(message);
    const currentYear = message.match(/\b(?:19|20)\d{2}\b/)?.[0] || '';
    const allYears = /\b(?:todos os anos|todas as edicoes|todo o periodo|todos os periodos|ano todos|ano todas)\b/i.test(value);
    const currentEvent = rankingEvent(message);
    const currentCategory = rankingCategory(message);
    const currentGender = rankingGender(message);
    const currentAthlete = names.length ? names[0] : rankingAthlete(message) || bareAthlete(message);
    const position = /\b(?:posi[cç][aã]o|posi[cç][oõ]es|coloca[cç][aã]o|classifica[cç][aã]o|lugar|ranking (?:do|de|da) atleta)\b/iu.test(message)
      || intent.ranking && Boolean(currentAthlete) && (Boolean(currentEvent) || !rankingScope(message))
      || intent.best && Boolean(currentAthlete) && (/\bpor prova\b/iu.test(message)
        || /\bmelhores resultados\b/iu.test(message) && Boolean(currentEvent) && /\b(?:por ano|ano a ano|em cada ano)\b/iu.test(message));
    const mode = currentMode || prior?.query?.tipoConsulta || (position && currentAthlete && currentEvent || namedRanking && !rankingScope(message) ? 'melhor_marca' : null);
    return {
      category: 'sports',
      query: {
        intencao: 'consulta_ranking', rankingBrasil: true,
        athlete: currentAthlete || prior?.query?.athlete || '',
        athletes: names.length ? names : prior?.query?.athletes,
        year: currentYear || (allYears ? 'todos' : !resumeSports ? prior?.query?.year : undefined) || 'todos',
        event: currentEvent || prior?.query?.event || '',
        category: currentCategory || (!resumeSports ? prior?.query?.category : '') || '',
        gender: currentGender || (!resumeSports ? prior?.query?.gender : '') || '',
        tipoConsulta: mode || prior?.query?.tipoConsulta || null,
        atleta: currentAthlete || prior?.query?.athlete || null,
        genero: currentGender || prior?.query?.gender || null,
        categoria: currentCategory || (!resumeSports ? prior?.query?.category : '') || null,
        prova: currentEvent || prior?.query?.event || null,
        ano: currentYear || (allYears ? 'todos' : !resumeSports ? prior?.query?.year : undefined) || 'todos',
        tipo_consulta: mode || prior?.query?.tipoConsulta || null,
        rankingAmbiguous: !currentMode && /\b(?:qual foi a marca|qual a marca|quais foram as marcas|quais marcas)\b/i.test(value),
        rankingPosition: position || Boolean(!resumeSports && prior?.query?.rankingPosition),
        operation: intent.comparison ? 'compare' : intent.ranking || intent.classification || position ? 'ranking' : prior?.query?.operation || (intent.best ? 'best' : undefined),
        ranking: intent.ranking || position || Boolean(prior?.query?.ranking), comparisonScope: intent.comparisonScope || prior?.query?.comparisonScope,
        groupBy: intent.bestScope === 'historical' ? undefined : intent.groupBy || prior?.query?.groupBy,
        ...(intent.bestScope ? { bestScope: intent.bestScope } : {}),
        ...(allEvents(message) ? { allEvents: true } : {}),
        best: mode ? mode === 'melhor_marca' : prior?.query?.best
      }
    };
  }
  const institutional = /\b(?:institucional|institucionais|estatuto|diretoria|comunicados?|informacoes da uca|sobre a uca|contato da uca|quem e a uca|o que e a uca|documentos oficiais da uca)\b/.test(value)
    || /\b(?:historia|historico|objetivos?|missao|atividades|projetos|valores|fundacao|origem)\b/.test(value) && /\b(?:uca|entidade|equipe)\b/.test(value);
  const documentaryEntity = /\b(?:cbat|wma|world athletics|uca)\b/.test(value);
  const documentaryCue = /\b(?:documentos?|catalogo|pendentes?|indexad[ao]s?|indisponivel|handbook|regra|regras|regulamento|regulamentos|norma|normas|alteracao|alteracoes|mudanca|mudancas|adocao|adotou|adotadas?|automaticamente|obrigada|obrigado|chamada|protestos?|apelacoes?|disposicoes?|edicao|capa|vigencia|vigente|integral|integrais|completo|completas?|comparacao|diferenca|equivalencia|hierarquia)\b/.test(value);
  const technical = /\b(?:regras?|regulamentos?|normas?|normativa|modalidades?|criterios?|requisitos?|homologacao|homologacoes|procedimento|procedimentos|definicao|orientacoes?|como funciona|o que e|o que sao|categorias?|idade minima|faixa etaria)\b/.test(value)
    && (/\b(?:atletismo|master|prova|provas|categoria|categorias|modalidade|modalidades|competicao|competicoes|regras?|regulamentos?|normas?|normativa|criterios?|idade|faixa|pista|saltos?|lancamentos?|corridas?|barreiras|recordes?)\b/.test(value))
    || /\b(?:quais|quais sao as)\b/.test(value) && /\b(?:provas|modalidades|categorias)\b/.test(value) && /\b(?:atletismo|master|existem|existentes)\b/.test(value)
    || /\b(?:como funciona|o que e|o que sao)\b/.test(value) && /\b(?:prova|provas|modalidade|modalidades|categoria|categorias|salto|lancamento|corrida|barreiras|pista|master)\b/.test(value)
    || /\bprazo\b/.test(value) && /\b(?:72 horas|homologacao|norma|prova|competicao)\b/.test(value)
    || /\b72 horas\b/.test(value) && /\b(?:contagem|comeca|inicia|prazo)\b/.test(value)
    || documentaryEntity && documentaryCue
    || /\b(?:documentos?|fontes?)\b/.test(value) && /\b(?:catalogo|pendentes?|indexad[ao]s?|indisponiveis?)\b/.test(value);
  const asksScope = Boolean(previous && /(?:informe o ano|ano ou a competi[cç][aã]o|ano ou competi[cç][aã]o|informe a competi[cç][aã]o)/i.test(previous.content));
  const asksCompetition = Boolean(previous && /competi[cç][aã]o/i.test(previous.content) && asksScope);
  const bareName = asksName ? validName(message) || singleAthlete(message) : '';
  const bareYear = /^(?:19|20)\d{2}$/.test(message.trim());
  const bareCompetition = asksCompetition && !bareYear && !/\b(?:ano|resultado|marca|ranking|classifica[cç][aã]o)\b/i.test(message)
    && (competitionName(message) || validName(message)) ? competitionName(message) || text(message) : '';
  const documentIntent = technical && (/\b(?:regras?|regulamentos?|normas?|normativa|criterios?|requisitos?|homologacao|homologacoes|procedimento|procedimentos|modalidades?|como funciona|o que e|o que sao|definicao|orientacoes?|categorias?|provas|prazo|72 horas)\b/.test(value)
    || documentaryEntity && documentaryCue || /\b(?:documentos?|fontes?)\b/.test(value) && /\b(?:catalogo|pendentes?|indexad[ao]s?|indisponiveis?)\b/.test(value))
    && !/\b(?:resultados?|marcas?|desempenho|ranking|venceu|vencedor|participou|historico)\b/.test(value)
    && !(contextual?.category === 'sports' && narrowSportsFollowup
      && !/\b(?:regras?|regulamentos?|normas?|como funciona|o que e|o que sao|documentos?)\b/.test(value));
  const sports = !documentIntent && (intent.operation && (intent.relay || intent.comparison || intent.count || intent.average || intent.improvement) || /\b(?:resultados?|classificac(?:ao|oes)|marcas?|recordes?|desempenho|ranking|podio|medalhas?|colocacao|posicao|venceu|vencedor(?:es)?|ganhou|participacoes?|participou|participaram)\b/.test(value)
    && !/\b(?:inscricoes|inscricao|programacao|calendario|agenda|quando sera|data prevista|data de inscricao)\b/.test(value)
    || /\btempos?\b/.test(value) && (/\b(?:atleta|prova|marca|competicao|corrida)\b/.test(value) || Boolean(eventName(message)) || Boolean(athleteName(message)))
    || /\bevolucao\b/.test(value) && /\b(?:atleta|esportiva|desempenho|marcas?)\b/.test(value)
    || /\b(?:historico|historicos)\b/.test(value) && /\b(?:atleta|atletas|marcas?|provas?|esportivo|desempenho)\b/.test(value)
    || intent.history && !technical && Boolean(athleteName(message))
    || /\b(?:quem|quais atletas)\b/.test(value) && /\b(?:venceu|venceram|competiu|competiram|participou|participaram)\b/.test(value)
    || /\b(?:resultados?|classificacao|marcas?|recordes?|desempenho|ranking|historico)\b/.test(value) && /\b(?:inscricoes|calendario|programacao)\b/.test(value)
    || Boolean(bareName));
  const previousSports = previousUser && (classify(previousUser.content, []).category === 'sports' || Boolean(contextual)
    || validName(previousUser.content) && history.slice(0, -1).some((item) => item.role === 'assistant' && /informe.*nome|nome do atleta/i.test(item.content)));
  const followup = Boolean(previousSports && !documentIntent && (resumeSports || possessive || bareYear || bareCompetition || /^(?:e |mas |tambem |e quanto |qual |quais |em |no |na |nos |nas )/.test(value)
    && /\b(?:ano|marca|marcas|historico|desempenho|resultado|resultados|ranking|prova|categoria|recorde|evolucao|(?:19|20)\d{2})\b/.test(value)));
  const previousDocument = previousUser && ['institutional', 'technical'].includes(classify(previousUser.content, []).category);
  const documentFollowup = previousDocument && /^(?:e |mas |tambem |e quanto |qual |quais |como |onde |isso |e sobre )/.test(value) && !sports && !followup;
  const calendar = /\b(?:calendario|agenda|programacao|inscricao|inscricoes|data prevista|quando sera|local da competicao)\b/.test(value);
  const associations = /\b(?:associacao|associacoes|associado|associados|filiada|filiadas|vinculo|cadastro|cadastral|bra)\b/.test(value);
  const category = sports || followup ? 'sports'
    : institutional ? 'institutional'
    : technical ? 'technical'
    : calendar ? 'calendar'
    : associations ? 'associations'
    : documentFollowup ? classify(previousUser.content, []).category
    : 'general';
  const prior = followup ? contextual || classify(previousUser.content, []) : null;
  if (prior && !prior.query.athlete && validName(previousUser.content)) prior.query.athlete = validName(previousUser.content);
  const year = message.match(/\b(?:19|20)\d{2}\b/)?.[0] || '';
  const categoryMatch = rankingCategory(message);
  const event = eventName(message);
  const explicitAthlete = bareName || athleteName(message);
  const inherit = !explicitAthlete || normalize(explicitAthlete) === normalize(prior?.query?.athlete);
  const ambiguousAthlete = Boolean(possessive && !explicitAthlete && prior?.query?.athletes?.length > 1);
  const athlete = explicitAthlete || (ambiguousAthlete ? '' : prior?.query?.athlete) || '';
  const winner = /\b(?:quem venceu|quem ganhou|quem foi o vencedor|quais atletas venceram|quais atletas ganharam)\b/i.test(value);
  const classification = /\bclassificac(?:ao|oes)\b/.test(value);
  const historical = /\b(?:ranking historico|historico de rankings?|ranking de todos os anos|todos os anos|todas as edicoes|historico geral|historico de resultados)\b/.test(value);
  const historicalCompetitions = /\b(?:resultados?\s+hist[oó]ric[oa]s?|hist[oó]rico\s+(?:de\s+)?resultados?)\b/i.test(message)
    && /\bcompeti[cç][oõ]es\b/i.test(message);
  const priorIntent = followup ? { ...sportsIntent(previousUser.content), operation: contextual?.query?.operation || sportsIntent(previousUser.content).operation } : {};
  const athletes = comparisonAthletes(message);
  const operation = intent.operation || (intent.groupBy === 'year' && athlete && /\bresultados?\b/.test(value) ? 'history' : inherit ? priorIntent.operation : undefined);
  const currentCompetition = bareCompetition || competitionName(message);
  const broadHistory = operation === 'history' && !categoryMatch && !event && !year && !currentCompetition;
  const competition = currentCompetition || (inherit && !resumeSports && !broadHistory ? prior?.query?.competition : '') || '';
  const presentation = !intent.ranking && !prior?.query?.rankingBrasil && competition && !intent.comparison && !intent.history
    ? 'competition' : undefined;
  const personalRecord = intent.personalRecord || Boolean(priorIntent.personalRecord && !intent.operation);
  const team = intent.team ? 'UCA' : !resumeSports && !broadHistory ? prior?.query?.team || '' : '';
  const top = intent.top || (!resumeSports && !broadHistory ? prior?.query?.top : undefined);
  const explicitBest = /\b(?:quem possui|quem tem|qual atleta tem|quais atletas tem|quem obteve)\b/.test(value) && intent.best;
  return {
    category,
    query: {
      athlete: athletes.length ? athletes[0] : intent.comparison && intent.comparisonScope !== 'competitions' ? '' : athlete,
      athletes: athletes.length ? athletes : undefined,
      year: year || (followup && inherit && !resumeSports && !broadHistory && prior?.query?.year) || '',
      event: event || (inherit && !broadHistory ? prior?.query?.event : '') || '',
      category: categoryMatch || (inherit && !resumeSports && !broadHistory ? prior?.query?.category : '') || '',
      gender: rankingGender(message) || (inherit && !resumeSports && !broadHistory ? prior?.query?.gender : '') || '',
      competition,
      ranking: intent.ranking || Boolean(inherit && prior?.query?.ranking),
      winner, classification: classification || intent.classification, historical: historical || Boolean(intent.history && intent.ranking),
      operation, groupBy: intent.bestScope === 'historical' ? undefined : intent.groupBy || (inherit && !resumeSports ? priorIntent.groupBy : undefined), comparisonScope: intent.comparisonScope || (inherit ? priorIntent.comparisonScope : undefined), team, top, explicitBest,
      ...(intent.bestScope ? { bestScope: intent.bestScope } : {}),
      ...(allEvents(message) ? { allEvents: true } : {}),
      ...(ambiguousAthlete ? { athleteAmbiguous: true } : {}),
      ...(presentation ? { presentation } : {}),
      ...(personalRecord ? { personalRecord: true } : {}),
      ...(historicalCompetitions ? { historicalCompetitions: true } : {}),
      best: winner || intent.best || personalRecord || /\b(?:recorde|recordes|ranking|classificac(?:ao|oes))\b/i.test(value) ? true : /\btodas(?: as)? marcas?\b/i.test(value) ? false : undefined
    }
  };
}

module.exports = { classify, normalize, redactPersonal, knownSportsEvent };
