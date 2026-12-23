const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const stopWords = new Set(['atleta', 'atletas', 'competicao', 'competicoes', 'campeonato', 'campeonatos',
  'resultado', 'resultados', 'marcas', 'marca', 'desempenho', 'historico', 'ranking', 'classificacao',
  'esportivo', 'esportivos', 'prova', 'provas', 'evento', 'eventos', 'associacao', 'associacoes',
  'informacoes', 'informacao', 'todas', 'todos', 'melhor', 'melhores', 'quais', 'qual', 'quem',
  'pode', 'poderia', 'mostre', 'consultar', 'consulta', 'me', 'os', 'as', 'o', 'a', 'e', 'de',
  'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas', 'por', 'sobre', 'para', 'com',
  'ano', 'categoria', 'genero', 'masculino', 'feminino', 'misto', 'recorde', 'recordes']);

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

function athleteName(message) {
  const quoted = message.match(/["“]([^"”]{2,100})["”]/u);
  if (quoted && validName(quoted[1])) return validName(quoted[1]);
  const explicit = message.match(/(?:\b(?:nome(?:\s+(?:do|da|de))?\s+atleta|atleta(?:\s+chamad[oa])?|desempenho|hist[oó]rico|marcas?|resultados?|classifica[cç][aã]o|ranking|recordes?)\s+(?:(?:do|da|de|dos|das|para|por|sobre)\s+)?(?:o\s+atleta\s+|a\s+atleta\s+|atleta\s+)?)([^?!,;]{2,120})/iu);
  const generic = message.match(/\b(?:do atleta|da atleta|de atleta|do|da|de|sobre|para)\s+([^?!,;]{2,120})/iu);
  for (const candidate of [explicit?.[1], generic?.[1]]) {
    if (!candidate) continue;
    const cleaned = candidate.split(/,|\s+(?:(?:em|no|na|nos|nas|durante|pela|pelo|entre|ao|aos|desde|at[eé])\s+|(?:na|no|da|do)\s+(?:competi[cç][aã]o|campeonato)|(?:ano|categoria|prova|g[eê]nero|competi[cç][aã]o|campeonato|torneio|trof[eé]u|ta[cç]a|copa|nascimento|nascido|nascida|cpf|email|telefone|obteve|obter|conquistou|venceu|ganhou|teve|fez|participou|alcan[cç]ou|atingiu|ficou|registrou|apresentou|competiu|correu|tem|possui|realizou)\b)/iu)[0]
      .replace(/\s+(?:em|no|na|durante)\s*$/iu, '').trim();
    const name = validName(cleaned);
    if (name) return name;
  }
  return '';
}

function eventName(message) {
  const value = normalize(message);
  const hurdles = value.match(/\b(60|80|100|110|200|300|400)\s*(?:m|metros)?\s*(?:com\s+)?barreiras\b/);
  if (hurdles) return `${hurdles[1]}m com Barreiras`;
  const obstacle = value.match(/\b(2[ .]?000|3[ .]?000)\s*(?:m|metros)?\s*(?:com\s+)?obstaculos\b/);
  if (obstacle) return `${obstacle[1].replace(/[^0-9]/g, '')}m com Obstáculos`;
  const march = value.match(/\b(3[ .]?000|5[ .]?000|10[ .]?000|20)\s*(?:m|metros|km)?\s*marcha\b/);
  if (march) return march[1] === '20' ? '20km Marcha' : `${march[1].replace(/[^0-9]/g, '')}m Marcha`;
  for (const [name, pattern] of eventNames) if (pattern.test(value)) return name;
  return '';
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
  const previous = [...history].reverse().find((item) => item.role === 'assistant');
  const previousUser = [...history].reverse().find((item) => item.role === 'user');
  const institutional = /\b(?:institucional|institucionais|estatuto|diretoria|comunicados?|informacoes da uca|sobre a uca|contato da uca|quem e a uca|o que e a uca|documentos oficiais da uca)\b/.test(value)
    || /\b(?:historia|historico|objetivos?|missao|atividades|projetos|valores|fundacao|origem)\b/.test(value) && /\b(?:uca|entidade|equipe)\b/.test(value);
  const technical = /\b(?:regras?|regulamentos?|normas?|normativa|modalidades?|criterios?|definicao|orientacoes?|como funciona|o que e|o que sao|categorias|idade minima|faixa etaria)\b/.test(value)
    && (/\b(?:atletismo|master|prova|provas|categoria|categorias|modalidade|modalidades|competicao|competicoes|regras?|regulamentos?|normas?|normativa|criterios?|idade|faixa|pista|saltos?|lancamentos?|corridas?|barreiras|recordes?)\b/.test(value))
    || /\b(?:quais|quais sao as)\b/.test(value) && /\b(?:provas|modalidades|categorias)\b/.test(value) && /\b(?:atletismo|master|existem|existentes)\b/.test(value)
    || /\b(?:como funciona|o que e|o que sao)\b/.test(value) && /\b(?:prova|provas|modalidade|modalidades|categoria|categorias|salto|lancamento|corrida|barreiras|pista|master)\b/.test(value);
  const asksName = Boolean(previous && /(?:nome (?:completo )?do atleta|qual (?:[eé] )?(?:o nome|atleta)|qual atleta)/i.test(previous.content));
  const asksScope = Boolean(previous && /(?:informe o ano|ano ou a competi[cç][aã]o|ano ou competi[cç][aã]o|informe a competi[cç][aã]o)/i.test(previous.content));
  const asksCompetition = Boolean(previous && /competi[cç][aã]o/i.test(previous.content) && asksScope);
  const bareName = asksName && validName(message) ? validName(message) : '';
  const bareYear = /^(?:19|20)\d{2}$/.test(message.trim());
  const bareCompetition = asksCompetition && !bareYear && !/\b(?:ano|resultado|marca|ranking|classifica[cç][aã]o)\b/i.test(message)
    && (competitionName(message) || validName(message)) ? competitionName(message) || text(message) : '';
  const documentIntent = technical && /\b(?:regras?|regulamentos?|normas?|normativa|criterios?|modalidades?|como funciona|o que e|o que sao|definicao|orientacoes?|categorias|provas)\b/.test(value)
    && !/\b(?:resultados?|marcas?|desempenho|ranking|venceu|vencedor|participou|historico)\b/.test(value);
  const sports = !documentIntent && (/\b(?:resultados?|classificac(?:ao|oes)|marcas?|recordes?|desempenho|ranking|podio|medalhas?|colocacao|posicao|venceu|vencedor(?:es)?|ganhou|participacoes?|participou|participaram)\b/.test(value)
    && !/\b(?:inscricoes|inscricao|programacao|calendario|agenda|quando sera|data prevista|data de inscricao)\b/.test(value)
    || /\btempos?\b/.test(value) && (/\b(?:atleta|prova|marca|competicao|corrida)\b/.test(value) || Boolean(eventName(message)) || Boolean(athleteName(message)))
    || /\bevolucao\b/.test(value) && /\b(?:atleta|esportiva|desempenho|marcas?)\b/.test(value)
    || /\b(?:historico|historicos)\b/.test(value) && /\b(?:atleta|atletas|marcas?|provas?|esportivo|desempenho)\b/.test(value)
    || /\b(?:quem|quais atletas)\b/.test(value) && /\b(?:venceu|venceram|competiu|competiram|participou|participaram)\b/.test(value)
    || /\b(?:resultados?|classificacao|marcas?|recordes?|desempenho|ranking|historico)\b/.test(value) && /\b(?:inscricoes|calendario|programacao)\b/.test(value)
    || Boolean(bareName));
  const previousSports = previousUser && (classify(previousUser.content, []).category === 'sports'
    || validName(previousUser.content) && history.slice(0, -1).some((item) => item.role === 'assistant' && /informe.*nome|nome do atleta/i.test(item.content)));
  const followup = Boolean(previousSports && !documentIntent && (bareYear || bareCompetition || /^(?:e |mas |tambem |e quanto |qual |quais |em |no |na |nos |nas )/.test(value)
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
  const prior = followup ? classify(previousUser.content, []) : null;
  if (prior && !prior.query.athlete && validName(previousUser.content)) prior.query.athlete = validName(previousUser.content);
  const year = message.match(/\b(?:19|20)\d{2}\b/)?.[0] || '';
  const categoryMatch = message.match(/\b([MWX]\s?\d{2,3})\b/i)?.[1]?.replace(/\s/g, '').toUpperCase() || '';
  const event = eventName(message);
  const athlete = bareName || athleteName(message) || prior?.query?.athlete || '';
  const winner = /\b(?:quem venceu|quem ganhou|quem foi o vencedor|quais atletas venceram|quais atletas ganharam)\b/i.test(value);
  const classification = /\bclassificac(?:ao|oes)\b/.test(value);
  const historical = /\b(?:ranking historico|historico de rankings?|ranking de todos os anos|todos os anos|todas as edicoes|historico geral|historico de resultados)\b/.test(value);
  return {
    category,
    query: {
      athlete,
      year: year || (followup && prior?.query?.year) || '',
      event: event || prior?.query?.event || '',
      category: categoryMatch || prior?.query?.category || '',
      gender: /\bfeminino\b/i.test(message) ? 'W' : /\bmasculino\b/i.test(message) ? 'M' : /\bmisto\b/i.test(message) ? 'X' : '',
      competition: bareCompetition || competitionName(message) || prior?.query?.competition || '',
      ranking: /\branking\b/i.test(value),
      winner, classification, historical,
      best: winner || /\b(?:melhor(?:es)? marcas?|recorde|recordes|ranking|classificac(?:ao|oes))\b/i.test(value) ? true : /\btodas(?: as)? marcas?\b/i.test(value) ? false : undefined
    }
  };
}

module.exports = { classify, normalize, redactPersonal };
