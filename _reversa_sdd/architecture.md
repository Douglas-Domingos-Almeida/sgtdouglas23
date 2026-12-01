# Arquitetura do Projeto UCA

> Visão essencial da implementação observada. Os diagramas descrevem o sistema local e o fluxo de
> publicação estática; eles não significam que todos os componentes estejam ativos no mesmo deploy.

## C4 — Contexto

```mermaid
flowchart LR
  visitante[Visitante público]
  associado[Associado]
  admin[Administrador]
  uca[Projeto UCA]
  ranking[API externa de rankings e históricos]
  vercel[Hospedagem Vercel]

  visitante -->|lê páginas e dados publicados| uca
  associado -->|consulta e administra conteúdo| uca
  admin -->|administra conteúdo e associados| uca
  uca -->|consultas diretas de rankings/históricos| ranking
  uca -->|build público: dist estático| vercel
  visitante -->|acessa snapshot somente leitura| vercel
```

O Projeto UCA reúne a interface pública, API administrativa, armazenamento de conteúdo e
importadores. O site público publicado na Vercel recebe um snapshot estático; os painéis de
resultados consultam a API externa diretamente no navegador.

## C4 — Containers

```mermaid
flowchart LR
  subgraph browser[Cliente]
    ui[HTML + JavaScript]
  end

  subgraph runtime[Runtime conectado]
    api[Node.js: Express + json-server]
    files[Diretório local de uploads]
    content[(MySQL: uca)]
    members[(MySQL: ABRAM_SC)]
  end

  subgraph publicBuild[Build público]
    vite[Vite build:public]
    dist[dist: HTML, JS, JSON e mídia]
    hosting[Vercel: arquivos estáticos]
  end

  subgraph etl[Importação histórica independente]
    py[Importadores Python]
    ods[Planilha ODS]
    results[(MySQL: atletismo_masters)]
    ext[API externa de resultados]
  end

  ui -->|API de conteúdo/auth| api
  api --> content
  api --> members
  api --> files
  vite -->|lê coleções e vídeos referenciados| content
  vite --> dist --> hosting
  hosting -->|HTML, JS e JSON estáticos| ui
  ui -->|consulta JSONs no modo snapshot| hosting
  ui -->|ranking/histórico direto| ext
  ods -->|importadores distintos| members
  ods -->|importador de atletas| results
  py -->|consulta e carga ETL| ext
  py --> results
```

### Fronteiras de dados

| Banco/armazenamento | Consumidores | Conteúdo |
|---|---|---|
| MySQL `uca` | API Node e build público | Notícias, competições, depoimentos, vídeos, fotos e metadados do schema. |
| MySQL `ABRAM_SC` | Autenticação e cadastro no backend | Tabela `Associados`, identidade por BRA/data de nascimento. |
| MySQL `atletismo_masters` | Importadores Python locais | Atletas, aliases, competições, resultados, equipes e pendências. Não é lido pelo servidor do site atual. |
| Diretório de uploads | Backend Node e build público | Arquivos de vídeo enviados, mantidos fora do repositório e copiados para `dist` quando referenciados. |
| `dist` | Hospedagem estática | Snapshot público de coleções, assets e vídeos selecionados. |

Há dois fluxos de importação relacionados à planilha de associados, mas com destinos diferentes:
o backend importa para `ABRAM_SC.Associados`; `03_importar_associados.py` importa dados de atletas
para `atletismo_masters.atleta`. Não são sincronização entre si.

## C4 — Componentes principais

```mermaid
flowchart TB
  subgraph frontend[Frontend]
    pages[Páginas e navegação]
    contentUI[Notícias, competições, depoimentos e galeria]
    authUI[js/admin-auth.js: sessão e CSRF]
    rankingsUI[js/main.js: consultas de resultados]
    pages --> contentUI
    pages --> authUI
    pages --> rankingsUI
  end

  subgraph backend[BackEnd/server.js]
    auth[Login, sessão, origem e CSRF]
    routes[Rotas de conteúdo e validação]
    store[MysqlStore: persistência]
    upload[Validação e armazenamento de vídeo]
    auth --> routes --> store
    routes --> upload
  end

  subgraph static[Build público]
    plugin[Vite plugin]
    projection[Whitelist e filtro de notícias]
    output[JSONs públicos e assets em dist]
    plugin --> projection --> output
  end

  frontend -->|HTTP| backend
  store -->|coleções MySQL| plugin
```

### Responsabilidades e dependências

- **Frontend:** `index.html`, `js/main.js`, `js/news.js`, `js/admin-auth.js` e módulos de galeria
  consomem a API local ou os JSONs do snapshot. Rankings/históricos usam `atletismomasters.com.br`
  diretamente.
- **API:** [server.js](../BackEnd/server.js) combina Express e `json-server`; middleware controla
  sessão/CSRF, rotas validam os dados e [mysql-store.js](../BackEnd/mysql-store.js) persiste as
  coleções.
- **Persistência flexível:** `MysqlStore` guarda campos conhecidos em colunas e campos adicionais
  em `extra_json`, preservando também se o ID legado era numérico ou textual. Ex.: campos extras de
  fotos como `entity`, `distance` e `competition` são recuperados de `extra_json`.
- **Build estático:** [vite.config.js](../vite.config.js) inicializa o store, lê o MySQL, aplica
  projeções de campos em [public-snapshot.js](../scripts/public-snapshot.js) e emite arquivos para
  `dist`. `MysqlStore.initialize()` também pode criar tabelas e importar `BackEnd/db.json` se o
  marcador de migração ainda não existir; portanto, o build não é estritamente somente leitura.
  Não é um proxy online para a API.
- **ETL:** scripts Python consultam a API externa e persistem em `atletismo_masters`; a carga não é
  chamada pelo runtime Node.

## Modelo de dados

### Conteúdo (`uca`)

As cinco coleções são independentes, identificadas por `id`; não há relacionamentos FK entre elas.
Colunas de domínio mapeadas diretamente:

```mermaid
erDiagram
  NOTICIAS {
    string id PK
    string id_type
    string slug
    string title
    string publishedAt
    string status
    string content
    string extra_json
  }
  COMPETICOES {
    string id PK
    string id_type
    string name
    string category
    string enrollmentStatus
    string expectedDate
    string extra_json
  }
  DEPOIMENTOS {
    string id PK
    string id_type
    string source
    string subject
    string quote
    string publicationDate
    string extra_json
  }
  VIDEOS {
    string id PK
    string id_type
    string title
    string url
    string createdAt
    string extra_json
  }
  FOTOS {
    string id PK
    string id_type
    string event
    string date
    string image
    string createdAt
    string extra_json
  }
  SCHEMA_METADATA {
    string meta_key PK
    string meta_value
  }
```

`id_type` preserva o tipo original do ID; cada coleção também tem `extra_json` para propriedades não
mapeadas em colunas. `schema_metadata` registra a migração inicial do JSON legado. Fotos guardam
`entity`, `distance` e `competition` em `extra_json`, não em colunas dedicadas.

### Autenticação (`ABRAM_SC`)

```mermaid
erDiagram
  ASSOCIADOS {
    int linha_planilha PK
    string BRA
    string Nome
    string D_NASC
    string UF
  }
```

O servidor consulta o registro para validar o login e deriva o papel do BRA; não há FK entre esta
tabela e as coleções de conteúdo.

### Resultados históricos (`atletismo_masters`)

```mermaid
erDiagram
  ATLETA ||--o{ ATLETA_ALIAS : possui
  COMPETICAO ||--o{ EDICAO : tem
  EDICAO ||--o{ SESSAO_PROVA : contem
  PROVA ||--o{ SESSAO_PROVA : classifica
  CATEGORIA ||--o{ SESSAO_PROVA : segmenta
  SESSAO_PROVA ||--o{ RESULTADO : registra
  SESSAO_PROVA ||--o{ EQUIPE : recebe
  ORGANIZACAO o|--o{ EQUIPE : identifica
  EQUIPE ||--o{ EQUIPE_COMPOSICAO : composta
  ATLETA ||--o{ EQUIPE_COMPOSICAO : integra
  ATLETA o|--o{ RESULTADO : participa
  EQUIPE o|--o{ RESULTADO : participa
  ORGANIZACAO o|--o{ RESULTADO : origem
  SESSAO_PROVA o|--o{ STG_RESULTADOS_PENDENTES : contextualiza
  RESULTADO o|--o{ STG_RESULTADOS_PENDENTES : origem
  EQUIPE o|--o{ STG_RESULTADOS_PENDENTES : origem
  ATLETA o|--o{ STG_RESULTADOS_PENDENTES : resolucao
  STG_RESULTADOS_PENDENTES ||--o{ STG_PENDENCIA_CANDIDATO : sugere
  ATLETA ||--o{ STG_PENDENCIA_CANDIDATO : candidato

  ATLETA {
    string codigo_bra PK
    string nome_completo
    string nome_normalizado
    date data_nascimento
    string uf
    boolean socio_ativo
  }
  ATLETA_ALIAS {
    string nome_variacao PK
    string codigo_bra FK
  }
  COMPETICAO {
    int id_competicao PK
    string nome_competicao
    string classificacao
    string frequencia
  }
  EDICAO {
    int id_edicao PK
    int id_competicao FK
    int ano
    string numero_edicao
  }
  CATEGORIA {
    int id_categoria PK
    string codigo
  }
  PROVA {
    int id_prova PK
    string nome_prova
    string tipo_prova
    string tipo_medida
  }
  SESSAO_PROVA {
    int id_sessao PK
    int id_edicao FK
    int id_prova FK
    int id_categoria FK
    string fase
  }
  ORGANIZACAO {
    int id_organizacao PK
    string nome_organizacao
  }
  EQUIPE {
    int id_equipe PK
    int id_sessao FK
    int id_organizacao FK
    string chave_fonte
  }
  EQUIPE_COMPOSICAO {
    int id_equipe PK, FK
    int ordem PK
    string codigo_bra FK
  }
  RESULTADO {
    int id_resultado PK
    string source_key
    int id_sessao FK
    string tipo_participante
    string codigo_bra FK
    int id_equipe FK
    string marca
  }
  STG_RESULTADOS_PENDENTES {
    int id_pendencia PK
    string source_key
    string motivo
    string status
    string codigo_bra_resolvido FK
  }
  STG_PENDENCIA_CANDIDATO {
    int id_pendencia PK, FK
    string codigo_bra PK, FK
    string criterio
  }
  CODIGO_PROVISORIO_SEQ {
    int id PK
  }
  VW_RESULTADOS_COMPLETOS {
    int id_resultado
    string tipo_participante
    string codigo_bra
    string nome_completo
    string nome_competicao
    int ano
    string categoria
    string nome_prova
    string marca
  }
```

As triggers de `resultado` exigem exatamente um participante (atleta ou equipe) e compatibilidade
entre o participante e `tipo_prova`; `REVEZAMENTO` requer equipe e `INDIVIDUAL` requer atleta.
`MISTO` é aceito pelo enum, mas a regra observada não o restringe aos mesmos dois ramos. A view
`vw_resultados_completos` une resultados individuais e de equipe; `codigo_provisorio_seq` existe,
mas o importador atual não o usa para criar atletas sem BRA.

## Integrações e fluxos de dados

| Origem | Destino | Protocolo/artefato | Observação |
|---|---|---|---|
| Navegador | API Node | HTTP JSON | Conteúdo e operações administrativas; mutações exigem sessão e CSRF. |
| API Node | `uca` | MySQL | Persistência do conteúdo e do estado da aplicação. |
| API Node | `ABRAM_SC` | MySQL | Login e cadastro de associados. |
| API Node | Diretório local | Arquivos | Vídeos enviados; valida formato, cabeçalho e tamanho. |
| Vite `build:public` | `uca` + uploads | Leitura no build | Produz JSONs whitelisted e copia vídeos referenciados. |
| `dist` | Vercel | Arquivos estáticos | Snapshot somente leitura; exige novo build para atualizar. |
| Navegador | API externa de atletismo | HTTPS/JSON | Rankings e históricos, sem passar pelo backend atual. |
| Importadores Python | API externa | HTTPS/JSON | Coleta paginada por filtros e contrato validado. |
| ODS/backend importer | `ABRAM_SC` | Importação local | Fonte do login; não sincroniza atualizações automaticamente. |
| ODS/Python importer | `atletismo_masters` | Importação local | Cadastro separado de atletas históricos. |
| Importador de resultados | `atletismo_masters` | MySQL/transação | Reconcilia resultados e registra casos incertos em staging. |

## Limites arquiteturais

- Não há integração entre o schema `atletismo_masters` e o runtime web ativo.
- O build público conecta-se ao MySQL durante a geração e pode executar a migração inicial do JSON;
  não é independente da fonte de dados nem estritamente somente leitura no momento do build.
- Uploads estão fora do repositório; cópia de `dist` sem os arquivos de origem não substitui o
  armazenamento persistente da API.
- A autenticação usa dados pessoais e uma credencial administrativa fixa derivada do BRA; proteger
  a origem e o CSRF não torna essa credencial adequada para exposição pública.
- O README instrui gerar `dist` localmente e publicar a pasta; `vercel.json` configura um build
  remoto com o mesmo comando. O ambiente remoto precisaria de acesso ao MySQL e ao diretório de
  uploads usado no build, sem que essa configuração esteja descrita nos arquivos inspecionados.
