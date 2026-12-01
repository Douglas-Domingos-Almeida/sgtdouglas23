# Spec — Notícias

> Baseline reversa do comportamento atual; não é uma proposta de mudança.

## Objetivo

Publicar, listar, filtrar e consultar notícias, com operações editoriais autenticadas. A aplicação
também mantém fontes Markdown/editoriais legadas, mas a API e o snapshot público são as fontes de
persistência e publicação observadas.

## Contrato funcional

- Registro: `id`, `slug`, `title`, `content`, `category`, `publishedAt`, `status`; campos opcionais
  incluem resumo, autoria e metadados de capa.
- Categorias aceitas: `Notícias da UCA Master`, `Competições`, `Resultados e conquistas`,
  `Histórias de atletas`, `Eventos e comunicados`, `Atletismo Master em geral`.
- Status persistidos pela API: `published` e `scheduled`. Agendadas só são públicas quando a data
  ISO já chegou; outras situações não são publicadas.
- Título até 180 caracteres; conteúdo até 20.000; data civil `YYYY-MM-DD`; duplicidade é definida
  por título normalizado + data.
- Capa enviada como data URL aceita JPEG, PNG ou WEBP até 2 MiB.
- Leitura pública: `GET /noticias`, `GET /noticias/{id}`. Leitura editorial autenticada:
  `GET /admin/noticias`. Escrita: `POST /noticias`, `PATCH /noticias/{id}`, `DELETE /noticias/{id}`.
- Mutações requerem sessão e CSRF. Tanto `member` quanto `admin` passam pelo middleware comum.

## Critérios de aceite observados

1. Rascunhos/itens não visíveis não aparecem no endpoint público nem no snapshot.
2. Notícia agendada com data válida passa a ser elegível quando a data chega; o snapshot precisa ser
   reconstruído para refletir essa mudança.
3. API rejeita categoria, status, data ou imagem inválidos e conflito de título/data.
4. Operações anônimas de escrita falham; respostas públicas não expõem a coleção bruta.
5. A interface suporta busca, filtro de ano/categoria e página de artigo por rota hash.

## Limites e rastreabilidade

- O conteúdo Markdown pode usar `draft`; a API aceita apenas `published`/`scheduled`.
- `PUT /noticias/{id}` chega à rota CRUD genérica e não percorre a validação específica de `PATCH`;
  tratá-lo como caminho legado/não recomendado até reconciliação.
- Fontes e sincronização entre Markdown, `js/news-data.js` e API não estão especificadas.
- Evidência detalhada: [code-analysis.md](../../code-analysis.md), [server.js](../../../BackEnd/server.js),
  [public-news.js](../../../BackEnd/public-news.js), [news.js](../../../js/news.js).
