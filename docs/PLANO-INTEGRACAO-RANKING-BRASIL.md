# Plano de integração — Ranking Brasileiro Master no Assistente UCA

## Objetivo e escopo

Integrar a página [Ranking por Marcas — Atletismo Masters](https://atletismomasters.com.br/ranking-brasil/) ao Assistente UCA, reutilizando a API REST, o cliente HTTP, o cache e o roteador existentes. O usuário pode consultar nome, melhor marca, todas as marcas, prova, gênero, categoria, ano, combinações, homônimos, comparação e descoberta de provas/categorias.

Não criar outra API, cache ou cliente; não usar scraping, Tavily, MySQL, snapshot ou RAG como fonte alternativa. Preservar o guard global sem chave Gemini e os contratos atuais do chat e dos resultados de competições.

## Arquitetura existente

| Componente | Caminho | Responsabilidade |
|---|---|---|
| Roteador | `BackEnd/assistente-roteador.js` | `classify`, `sportsIntent`, `athleteName`, `eventName`, `normalize`, `redactPersonal`; nova intenção `consulta_ranking`. |
| Serviço esportivo | `BackEnd/assistente-resultados.js` | `createResultsService`, `read`, `readOnce`, `readRows`, `retrieveAthlete`, `rankingRows`, `sportsPresentation`. |
| Estatísticas | `BackEnd/assistente-estatisticas.js` | `category`, `ranked`, `mark`, `deduplicate`, `statistics`, `isTeam`. |
| Serviço de chat | `BackEnd/assistente-service.js` | `createChatService`, `validateBody`, `withSportsSource`; integração Express/Vercel, RAG e Gemini. |
| Gemini/Tavily | `BackEnd/assistente-langchain.js` | `createGeminiProvider`, `parseRankingIntent`, `createWebSearch`, `shouldSearch`. |
| Cache | `BackEnd/assistente-cache.js` | `sportsCacheKey`, `createSportsCache`; TTL padrão 300 s, prefixo próprio e fallback em memória quando Redis não está configurado. |
| Limite global | `BackEnd/assistente-rate-limit.js` | `createUpstashLimiter`; separado do cache esportivo. |
| RAG | `BackEnd/assistente-documentos.js` | `createDocumentService`; documental institucional/técnico, sem rankings dinâmicos. |
| Entradas HTTP | `BackEnd/assistente-api.js`, `api/assistente/chat.js` | Ambas usam `createChatService`; contrato `{message, history}` → `{message}` preservado. |

## Fonte e endpoints oficiais

Base: `https://atletismomasters.com.br/wp-json/atletismo-rankings/v1/`. A [raiz REST](https://atletismomasters.com.br/wp-json/atletismo-rankings/v1/) e o [JavaScript público da página](https://atletismomasters.com.br/wp-content/plugins/atletismo-rankings/assets/js/rankings.js?ver=1789823895) confirmam a mesma API já integrada.

| Endpoint | Uso |
|---|---|
| `GET filters?filter=brasil&type=geral&field=prova` | Catálogo de provas e dependências por gênero/categoria; o catálogo é dinâmico. |
| `GET filters?field=genero|categoria|ano` | Filtros oficiais; `M` masculino, `W` feminino e `X` misto. |
| `GET athletes?filter=brasil&type=historico-atleta&q=<nome>&per_page=25` | Sugestões por nome. A página oficial solicita após pelo menos dois caracteres. |
| `GET athletes/performance?filter=brasil&type=historico-atleta&athlete=<nome>&melhor_marca=0` | Descoberta de provas/categorias/anos e marcas. A API não respeitou `per_page=3` em amostra da auditoria. |
| `GET results?filter=brasil&type=geral&...&melhor_marca=1|0&per_page=1000` | Ranking geral por escopo. Não há filtro confiável por nome nesse endpoint. |
| `GET results?filter=brasil&type=resultados-historicos&competicao=<nome>` | Resultados históricos de competições; continua sendo a API de dados, não a página pública. |

### Links públicos nas respostas

- Ranking geral: `https://atletismomasters.com.br/ranking-brasil/?melhor-marca=1&genero=W&categoria=W30&prova=100m&ano=todos`. O construtor existente continua usando `URLSearchParams` e `M`/`W`/`X`.
- Resultados históricos: `https://atletismomasters.com.br/ranking-brasil/resultados-historicos/`. Quando há competição, conserva somente `competicao`, comprovada isoladamente; sem competição, pode conservar `ano`, `categoria` e `prova` quando informados. A combinação com competição não é presumida: a página pode remover filtros incompatíveis.
- Histórico individual: `https://atletismomasters.com.br/ranking-brasil/historico-do-atleta/?atleta=<nome>&melhor-marca=1|0`. O nome é o canônico resolvido pela API; `1` corresponde ao pedido de melhor marca e `0` ao histórico/todas as marcas. A consulta de dados permanece inalterada, inclusive quando recupera todas as marcas para calcular a melhor.
- O backend e o frontend aceitam somente essas rotas oficiais. Homônimos não resolvidos não geram link individual; a resposta pede esclarecimento.

### Descobertas verificadas

- O HTML inicial contém filtros e “Carregando ranking…”; não contém a tabela no HTML inicial.
- A página usa `melhor_marca=1` para melhor marca e `0` para todas; em M55/salto em distância/2026, os cinco primeiros registros de `0` foram do mesmo atleta em competições distintas.
- O feminino oficial é `W`; `F` é aceito pelo chatbot e convertido antes de enviar.
- O script oficial omite `ano` para “Todos”. `ano=todos` literal retornou vazio nos dois modos; omissão retornou dados de anos distintos.
- `page=2` repetiu os primeiros registros sem informar total/páginas. O script oficial pede 1.000 e não possui paginação própria.
- `M64`, `MXX`, `WXX` e provas como `Milha`, `Pentathrows`, `Pentatlo Indoor` e `4xMedley` são exemplos de catálogo dinâmico.
- A API pode retornar nascimento e notas livres; o chatbot não os envia ao Gemini nem os grava no cache.

## Fluxo de processamento

1. `classify` reconhece explicitamente ranking brasileiro, ranking por marcas ou nome isolado com formato nominal; preserva o ranking legado e as rotas documentais.
2. Extração determinística de atleta, prova, categoria, gênero, ano e modo; Gemini estruturado somente para linguagem ambígua, quando o modo não pode ser determinado deterministicamente.
3. Validar filtros; se o modo estiver ausente, esclarecer melhor marca versus todas as marcas.
4. Nome: consultar `athletes`, resolver nome exato/único e `athletes/performance`; descobrir escopos sem exigir categoria antecipadamente.
5. Posição no ranking: consultar `results` por escopo completo e localizar o atleta sem filtrar a lista antes de calcular posição.
6. Comparação: exigir dois atletas e prova/categoria/período/modo equivalentes; não comparar marcas individuais e coletivas.
7. Normalizar, deduplicar, manter escopos e apresentar cobertura; Gemini só pode acrescentar explicação genérica validada.

### Contrato interno

```json
{
  "intencao": "consulta_ranking",
  "atleta": null,
  "genero": null,
  "categoria": null,
  "prova": null,
  "ano": "todos",
  "tipo_consulta": null
}
```

`tipo_consulta`: `melhor_marca` ou `todas_marcas`; a camada REST envia `1` ou `0`. Gênero `F` vira `W`; `ano=todos` é somente interno e omite `ano` no HTTP. Filtros inválidos ou intenção ambígua solicitam esclarecimento.

## Estrutura e confiabilidade

- Campos oficiais: `athlete`, `athlete_id`, `category`, `event`, `year`, `mark`, `original_mark`, `mark_order`, `position`, `competition`, `ranking_competition`, `event_date`, `event_date_order`, `event_location`, `team`, `wind`, `ranking_wind`, `edition`, `is_team`, `athletes`, `record_note`.
- `position` é posição na competição; não equivale à posição do ranking geral. `ranking_category` e `ranking_year` podem ser rótulos sem `#posição`.
- Posições calculadas usam `mark_order` dentro do escopo e preservam empates; posição do atleta não encontrada no recorte não comprova ausência no ranking.
- `is_team`/`athletes` representam marca coletiva; não atribuir marca individual aos integrantes.
- `record_note` não comprova sozinho recorde brasileiro, estadual ou mundial.
- Cobertura parcial: até 1.000 recuperados e 20 apresentados; repetição não conta como novos resultados. Ausência de total não comprova integralidade.
- Orçamento inicial: até três homônimos para desambiguação, cinco escopos e dez chamadas por turno; pedir refinamento quando excedido.
- Timeout esportivo 5 s; resposta máxima 2 MiB; erros 429/502/503/504 permanecem distintos e `Retry-After` é preservado quando disponível.
- Cache: endpoint, filtros efetivos, modo e página distinguem chaves; `F`/`W` e ano `todos` são canônicos. Redis indisponível não bloqueia consulta direta; entradas expiradas não são reutilizadas.

## Arquivos e testes

Serviços modificados: `BackEnd/assistente-roteador.js`, `BackEnd/assistente-resultados.js`, `BackEnd/assistente-estatisticas.js`, `BackEnd/assistente-service.js`, `BackEnd/assistente-langchain.js` e `BackEnd/assistente-cache.js`.

Testes: `BackEnd/test/assistente-resultados.test.js`, `BackEnd/test/assistente-cache.test.js`, `BackEnd/test/assistente-langchain.test.js` e `BackEnd/test/assistente-documentos.test.js`. A suíte inclui modos M/W, `F`→`W`, ano omitido, nome somente e combinado, homônimos, categorias especiais, provas dinâmicas, posição/empate, repetição, comparação, orçamento, guard Gemini e separação RAG/Tavily.

Comandos: `npm run test:assistente`, `npm run typecheck`, `npm run docs:validar`; `npm test` compara também a baseline backend.

## Critérios de aprovação e riscos

- Nome somente descobre atleta e escopos quando há evidência; não seleciona homônimos silenciosamente.
- Melhor marca e todas as marcas permanecem distintas; `ano=todos` não produz falso vazio.
- Ranking não mistura histórico de competições, RAG, Tavily, MySQL ou snapshot.
- Dados pessoais desnecessários não entram no cache, logs ou Gemini.
- Falhas e cobertura parcial são explícitas; não afirmar exaustividade.
- Riscos externos: paginação sem total, filtros mutáveis, ausência de filtro por nome em `results` e `per_page` não respeitado em amostra de desempenho.
