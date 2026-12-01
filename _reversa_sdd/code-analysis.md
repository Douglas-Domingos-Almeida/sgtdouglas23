# Análise do código — Projeto UCA

> Fase: Escavação | Documentação: essencial | Organização: por módulo
> Progresso do Archaeologist: 5 de 8 módulos analisados.

## Módulo `noticias`

**Confiança geral: 🟢 confirmada.** O fluxo editorial e de exibição está implementado no navegador, com persistência na API Express e uma cópia editorial em Markdown.

### Objetivo e arquivos principais

O módulo publica notícias na página inicial e na listagem, permite consultar o artigo completo e oferece cadastro, edição e exclusão na área administrativa.

- `js/news.js` — carregamento, validação de apresentação, busca/filtros, carrossel, renderização e formulário editorial.
- `js/news-data.js` e `conteudo/noticias/*.md` — matérias estáticas embutidas e fontes Markdown legadas.
- `BackEnd/server.js` — endpoints públicos e operações administrativas de notícias.
- `BackEnd/public-news.js` — regras de visibilidade e seleção dos campos expostos.
- `BackEnd/mysql-store.js` — esquema e persistência MySQL da coleção `noticias`.
- `scripts/public-snapshot.js` — filtragem e projeção da coleção no snapshot público.
- `index.html` e `html/index.html` — formulário e filtros da interface.

### Fluxo de controle

1. `initialize` carrega as matérias Markdown (ou seus conteúdos embutidos), consulta a coleção da API e combina os registros. Seleciona as matérias prontas e publicamente disponíveis, verifica se as capas podem ser carregadas, ordena por data e atualiza carrossel, listagem e filtros (`js/news.js:743`, `js/news.js:1479`).
2. A página inicial exibe até oito itens e o carrossel aceita navegação por controles, teclado e toque. A listagem aplica busca textual, ano e categoria; a rota por hash monta o artigo e links relacionados (`js/news.js:619`, `js/news.js:1182`, `js/news.js:1210`, `js/news.js:1314`).
3. O formulário administrativo cria ou atualiza uma notícia. A imagem é validada no navegador, convertida em data URL e enviada como `POST /noticias` ou `PATCH /noticias/:id`; exclusão usa `DELETE /noticias/:id`. A interface bloqueia controles durante a operação e apresenta mensagens de sucesso/erro (`js/news.js:773`, `js/news.js:820`, `js/news.js:1049`, `js/news.js:1092`).
4. As mutações passam pelo middleware de sessão e CSRF da API. O endpoint público de lista/detalhe remove itens ainda não publicáveis; a consulta administrativa exige uma sessão com papel `admin` ou `member` (`BackEnd/server.js:338`, `BackEnd/server.js:585`, `BackEnd/server.js:600`).
5. O snapshot público aplica a mesma regra de visibilidade às notícias e limita cada registro à lista explícita de campos públicos (`scripts/public-snapshot.js:20`, `BackEnd/public-news.js:1`).

### Regras e algoritmos

| Regra | Evidência | Confiança |
|---|---|---|
| Categorias válidas: Notícias da UCA Master, Competições, Resultados e conquistas, Histórias de atletas, Eventos e comunicados e Atletismo Master em geral. | `BackEnd/server.js:21` | 🟢 |
| A API aceita estados `published` e `scheduled`; uma notícia agendada só fica pública quando a data ISO é válida e menor ou igual à data atual. | `BackEnd/server.js:661`, `BackEnd/public-news.js:4` | 🟢 |
| Cadastro exige `id`, `slug`, `title`, `content`, `category`, `publishedAt` e `status`. A data deve ser uma data civil válida no formato `YYYY-MM-DD`. | `BackEnd/server.js:695` | 🟢 |
| Título deve ter até 180 caracteres e conteúdo até 20.000; atualização permite somente campos editoriais em allowlist. | `BackEnd/server.js:630`, `index.html:375`, `index.html:381` | 🟢 |
| Não se permite duplicar a combinação de título normalizado (sem acentos, minúsculo e aparado) e data de publicação. | `BackEnd/server.js:75`, `BackEnd/server.js:672`, `BackEnd/server.js:724` | 🟢 |
| Capas recebidas como data URL aceitam JPG, PNG ou WEBP até 2 MiB; o navegador também valida extensão, MIME e conteúdo decodificável. | `BackEnd/server.js:705`, `js/news.js:773` | 🟢 |
| O parser de conteúdo monta elementos DOM para parágrafos, títulos, listas e citações; texto é inserido como texto, e links só são criados para `http:`, `https:` ou `mailto:`. | `js/news.js:261` | 🟢 |
| A interface reavalia notícias agendadas a cada 60 segundos. | `js/news.js:1527` | 🟢 |
| Os arquivos Markdown examinados contêm registros `draft` e marcadores `PENDENTE_CONFIRMAR`; o código os trata como prévias editoriais. O renderizador da interface inclui rascunhos na home/listagem, enquanto a API pública os exclui. | `conteudo/noticias/Noticia(1).md:1`, `js/news.js:1184`, `js/news.js:1231`, `BackEnd/public-news.js:4` | 🟢 |

### Dados

#### Entidade `Noticia`

| Campo | Tipo observado | Obrigatório no cadastro | Observações |
|---|---|---:|---|
| `id` | string | sim | Identificador; o armazenamento preserva o tipo original via `id_type`. |
| `slug` | string | sim | Slug criado no cliente a partir do título e de parte do identificador. |
| `title` | string | sim | Máximo de 180 caracteres. |
| `content` | string | sim | Texto/Markdown; máximo de 20.000 caracteres na API. |
| `category` | string | sim | Um dos seis valores aceitos pelo backend. |
| `publishedAt` | string de data | sim | `YYYY-MM-DD` na API; o conteúdo legado também aceita `DD/MM/YYYY`. |
| `status` | string | sim | `published` ou `scheduled` na API; fontes Markdown legadas também usam `draft`. |
| `excerpt` | string | não | O cliente produz resumo de até 240 caracteres ao salvar. |
| `author` | string | não | Novos registros recebem `UCA Master`. |
| `coverImage` | string | não | URL/caminho ou data URL de imagem. |
| `imageAlt` | string | não | Texto alternativo. |
| `imageCaption` | string | não | Legenda de até 240 caracteres. |
| `imageCredit` | string | não | Crédito fotográfico. |

### Dependências e limites observados

- `UcaAdminAuth` fornece requisições com sessão/CSRF; `UCAUtils` normaliza texto e gera slugs.
- `MysqlStore` persiste a coleção `noticias`; há campos relacionais e `extra_json` para propriedades adicionais (`BackEnd/mysql-store.js:8`, `BackEnd/mysql-store.js:31`).
- O conteúdo Markdown é interpretado por um parser próprio, não por um renderizador Markdown externo.
- Os testes cobrem a separação entre resposta pública e dados brutos, bem como a ocultação de rascunhos (`BackEnd/test/server.test.js:452`, `scripts/public-snapshot.test.js:35`).

### Pontos a confirmar nas próximas etapas

- A relação entre os oito arquivos Markdown, o mapa embutido em `js/news-data.js` e o processo que os sincroniza com o backend não está documentada no fluxo analisado.
- A distinção de acesso entre usuário `member` e `admin` para as demais mutações genéricas da coleção é determinada pelo middleware compartilhado, que permite ambos os papéis; regra editorial mais restrita não foi encontrada neste módulo.

## Módulo `competicoes`

**Confiança geral: 🟢 confirmada.** O mesmo conjunto de registros alimenta dois carrosséis públicos por categoria e a interface administrativa de cadastro, edição e exclusão.

### Objetivo e arquivos principais

- `js/competitions.js` — carrega os registros, renderiza os carrosséis e a lista administrativa, controla movimento e formulário.
- `BackEnd/server.js` — valida mutações, aplica unicidade e encaminha operações CRUD.
- `BackEnd/mysql-store.js` — esquema e persistência da coleção `competicoes`.
- `index.html` — campos administrativos, filtros e regiões dos carrosséis Nacional/Internacional.
- `BackEnd/test/server.test.js` e `scripts/competition-carousel.test.js` — testes da API e do comportamento visual.

### Fluxo de controle

1. `loadCompetitions` consulta `GET /competicoes`; com resposta válida, atualiza os carrosséis e a lista administrativa. Em erro, desativa filtros e informa a falha tanto na administração quanto nas áreas públicas (`js/competitions.js:342`).
2. `renderCarousels` distribui os registros em Nacional e Internacional, mostra o estado vazio para categorias sem itens e inicializa cada carrossel no primeiro registro (`js/competitions.js:284`).
3. `updateCarousel` calcula a distância circular de cada cartão ao índice ativo; limita a pilha visual, atualiza `aria-hidden`, z-index e o painel de detalhes. A navegação manual usa índice modular e aceita botões, setas e gesto horizontal (`js/competitions.js:199`, `js/competitions.js:272`, `js/competitions.js:620`).
4. A rotação automática aguarda um segundo e só progride quando habilitada, visível, sem hover e com a página visível. O estado inicial respeita `prefers-reduced-motion`; `IntersectionObserver` controla visibilidade, e a animação pode ser pausada/retomada mantendo o tempo restante (`js/competitions.js:245`, `js/competitions.js:592`, `js/competitions.js:634`).
5. O formulário exige nome e imagem, valida limites e coerência de datas, converte JPG/PNG para data URL e envia `POST` ou `PUT`. A edição preserva a imagem existente se não for removida/substituída. A lista administrativa filtra por categoria; excluir exige confirmação e envia `DELETE` (`js/competitions.js:368`, `js/competitions.js:403`, `js/competitions.js:465`, `js/competitions.js:539`).
6. No backend, `POST`, `PUT` e `PATCH` recebem validação específica antes do CRUD compartilhado. Leitura pública usa o CRUD genérico; mutações dependem do middleware comum de sessão e CSRF (`BackEnd/server.js:338`, `BackEnd/server.js:758`, `BackEnd/server.js:815`).

### Regras e algoritmos

| Regra | Evidência | Confiança |
|---|---|---|
| Categorias são `Nacional` e `Internacional`; inscrições aceitam `open` e `closed`. | `BackEnd/server.js:27` | 🟢 |
| Nome é obrigatório, aparado e limitado a 100 caracteres; descrição pode ser vazia e tem limite de 500. Campos extras são rejeitados. | `BackEnd/server.js:88`, `index.html:446`, `index.html:488` | 🟢 |
| Categoria e status devem pertencer aos conjuntos permitidos. | `BackEnd/server.js:98` | 🟢 |
| Datas previstas podem estar ausentes. Se `expectedEndDate` for enviado, as datas inicial e final devem ser preenchidas juntas, válidas em `YYYY-MM-DD`, e a final não pode anteceder a inicial. Payloads legados sem `expectedEndDate` ainda são aceitos. | `BackEnd/server.js:113`, `BackEnd/test/server.test.js:397` | 🟢 |
| Imagem é obrigatória na API; aceita data URL PNG/JPEG até 2 MiB e a assinatura binária deve corresponder ao formato declarado. | `BackEnd/server.js:117`, `BackEnd/test/server.test.js:340` | 🟢 |
| Não se permite nome normalizado duplicado dentro da mesma categoria; identificadores existentes não podem ser alterados em `PUT`/`PATCH`. | `BackEnd/server.js:790`, `BackEnd/server.js:802` | 🟢 |
| Autoplay roda a cada 1.000 ms e pausa sem itens suficientes, fora da viewport, em hover, quando o documento está oculto ou quando movimento reduzido é ativado. | `js/competitions.js:245`, `js/competitions.js:634` | 🟢 |
| A rotação visual é cíclica; os cartões a mais de duas posições recebem estado `outside`, e o painel detalhado acompanha o cartão ativo. | `js/competitions.js:199` | 🟢 |

### Dados

#### Entidade `Competicao`

| Campo | Tipo observado | Obrigatório | Observações |
|---|---|---:|---|
| `id` | string | sim | UUID no cliente, com fallback baseado em tempo/aleatoriedade. |
| `name` | string | sim | Até 100 caracteres. |
| `category` | enum | sim | `Nacional` ou `Internacional`. |
| `enrollmentStatus` | enum | sim | `open` ou `closed`. |
| `expectedDate` | string de data | não | `YYYY-MM-DD`; se preenchida, requer `expectedEndDate`. |
| `expectedEndDate` | string de data | não | `YYYY-MM-DD`; nunca anterior a `expectedDate`. |
| `description` | string | não | Até 500 caracteres. |
| `image` | string/data URL | sim | PNG ou JPEG válido, até 2 MiB. |

### Dependências, testes e limites observados

- `UcaAdminAuth` executa requisições com credenciais/CSRF; o `MysqlStore` persiste dados e indexa a categoria (`BackEnd/mysql-store.js:8`, `BackEnd/mysql-store.js:60`).
- O teste de API verifica formatos de imagem, tamanho, datas opcionais/em par e CRUD. Os testes do carrossel cobrem navegação cíclica, categorias vazias, foco/estado acessível, autoplay, pausa, visibilidade e movimento reduzido (`BackEnd/test/server.test.js:340`, `scripts/competition-carousel.test.js:140`).
- O middleware compartilhado permite mutações a `admin` e `member`; um teste confirma explicitamente o cadastro de competição por um membro autenticado (`BackEnd/server.js:338`, `BackEnd/test/server.test.js:248`).
- A interface renderiza os itens recebidos por categoria sem filtrar datas passadas; o campo é apresentado como “Data Prevista”, mas não há regra de expiração observada neste módulo.

## Módulo `depoimentos`

**Confiança geral: 🟢 confirmada.** Depoimentos são lidos e escritos pela API, apresentados em cartões e detalhes; comentários na página de detalhe são apenas locais à sessão do navegador.

### Objetivo e arquivos principais

- `js/main.js` — carrega e renderiza depoimentos, implementa busca, edição/exclusão, cadastro, detalhe, compartilhamento e comentários locais.
- `index.html` — cartões, formulários de cadastro/edição e página de detalhe.
- `BackEnd/server.js` — CRUD genérico da coleção, protegido para mutações pelo middleware de sessão/CSRF.
- `BackEnd/mysql-store.js` — esquema e criação/persistência da coleção.
- `scripts/public-snapshot.js` — projeção dos campos públicos no snapshot.

### Fluxo de controle

1. No carregamento do DOM, `initTestimonialActions` consulta `GET /depoimentos`, verifica que cada registro tenha ID, autoria, assunto, citação e data, e preenche cartões. Se a API falhar, informa que o backend está indisponível e mantém um cartão de fallback; cadastro/alteração ficam inabilitados (`js/main.js:34`, `js/main.js:368`).
2. A busca normaliza o texto e exige que todos os termos digitados apareçam entre autoria, assunto, citação ou data. Cartões são ligados a `#depoimento/:id`; o roteador resolve o ID e abre o detalhe (`js/main.js:60`, `js/main.js:161`, `js/main.js:3628`).
3. O cadastro preenche a data corrente no formulário, valida autoria/assunto/citação no navegador e envia `POST /depoimentos`; a API MySQL gera UUID quando o payload não traz ID. Edição envia `PATCH` com os campos editáveis; exclusão usa `DELETE` após confirmação no diálogo (`js/main.js:305`, `js/main.js:330`, `js/main.js:251`, `BackEnd/mysql-store.js:240`).
4. A rota de cadastro exige sessão autenticada via `requireRegistration`; mutações no servidor passam pela verificação comum de sessão/CSRF. O endpoint genérico não aplica validação específica de campos ou limites para depoimentos (`js/main.js:3609`, `js/admin-auth.js:305`, `BackEnd/server.js:338`, `BackEnd/server.js:815`).
5. O detalhe monta autoria, data, assunto e citação com nós de texto, cria URLs de compartilhamento para WhatsApp/Facebook e apresenta comentários pré-definidos. Novos comentários ficam em `testimonialCommentsById` na memória do navegador, sem chamada à API nem persistência (`js/main.js:399`, `js/main.js:444`, `js/main.js:486`).

### Regras e algoritmos

| Regra | Evidência | Confiança |
|---|---|---|
| A autoria/fonte, assunto e citação são obrigatórios no formulário; a citação tem limite de 3.000 caracteres no HTML. | `index.html:192`, `index.html:201`, `index.html:207` | 🟢 |
| A data de publicação é preenchida como data local atual em ISO para a API e exibida como `DD/MM/AAAA`. | `js/main.js:305`, `js/main.js:438` | 🟢 |
| A API genérica valida que o corpo seja objeto, mas não valida esquema, obrigatoriedade, data ou tamanho específicos de depoimentos; o cliente rejeita registros incompletos ao carregar. | `BackEnd/server.js:815`, `js/main.js:373` | 🟢 |
| O snapshot expõe apenas `id`, `source`, `subject`, `quote` e `publicationDate`. | `scripts/public-snapshot.js:9` | 🟢 |
| Comentários não são persistidos: a lista começa com valores de referência e os novos comentários só alteram o mapa em memória. | `js/main.js:10`, `js/main.js:399`, `js/main.js:496` | 🟢 |
| Usuários anônimos não podem criar, editar ou excluir pela API; o teste de servidor cobre operações anônimas de depoimento. | `BackEnd/server.js:338`, `BackEnd/test/server.test.js:165` | 🟢 |

### Dados

#### Entidade `Depoimento`

| Campo | Tipo observado | Obrigatório no cliente | Observações |
|---|---|---:|---|
| `id` | string ou number legado | sim | UUID gerado pelo `MysqlStore` se ausente em novo registro. |
| `source` | string | sim | Autoria ou fonte. |
| `subject` | string | sim | Tema/assunto e título do detalhe. |
| `quote` | string | sim | Texto do depoimento; formulário limita a 3.000 caracteres. |
| `publicationDate` | string | sim | Data ISO persistida; interface apresenta como `DD/MM/AAAA`. |

Comentários de detalhe usam `{ name, date, message }`, mas são dados efêmeros e não integram a entidade persistida.

### Dependências, testes e lacunas

- `UcaAdminAuth` fornece leitura autenticada e mutações com sessão/CSRF; o `MysqlStore` persiste os cinco campos de depoimento.
- O snapshot tem teste para projeção de campos; não foi encontrado teste dedicado a validação de domínio ou persistência dos comentários.
- A validação de depoimentos é mais forte no navegador que na API. Limites e obrigatoriedade do formulário não são replicados na rota genérica do servidor.

## Módulo `videos`

**Confiança geral: 🟢 confirmada.** A área de vídeos combina uma seleção editorial local com registros criados pela comunidade, provenientes de links externos ou de uploads armazenados fora do repositório.

### Objetivo e arquivos principais

- `js/main.js` — carrega o slider, alterna itens, renderiza YouTube/HTML video, mostra registros da API e envia novos registros.
- `js/video-slider-data.js` — cinco itens editoriais locais e seus metadados, posters e URLs.
- `BackEnd/server.js` — leitura/criação da coleção, upload, entrega dos arquivos e integração com o armazenamento.
- `BackEnd/video-validation.js` — validação dos links e dos metadados.
- `BackEnd/video-uploads.js` — diretório, nome, MIME e conteúdo de arquivos enviados.
- `BackEnd/mysql-store.js` — persistência e transação dos metadados de upload.
- `scripts/public-snapshot.js` — projeção dos metadados e coleta dos arquivos enviados para o snapshot.
- `index.html` — slider e formulário de cadastro; `BackEnd/test/video.test.js` cobre validação, API e upload.

### Fluxo de controle

1. `initJuntosPodemosVideos` valida a presença dos elementos esperados e dos dados editoriais locais. Se estes faltarem, mostra o estado vazio/erro e encerra (`js/main.js:1172`).
2. `loadRegisteredVideos` consulta `GET /videos`, valida a lista, converte cada registro para o formato do slider e concatena os itens cadastrados após os locais. Mantém o item ativo quando possível e recarrega a lista após o evento `uca-videos-change` (`js/main.js:1497`, `js/main.js:1639`).
3. `updateSlide` escolhe o player HTML para vídeos locais/MP4 e um link externo seguro para YouTube. Os botões e gestos mudam o índice circular; transições são enfileiradas e desativadas quando há movimento reduzido ou a página fica oculta (`js/main.js:1283`, `js/main.js:1386`).
4. O formulário seleciona entre link e upload. Para links, envia `POST /videos`; para arquivo, usa o helper de upload com progresso em `POST /videos/upload`. Após sucesso, limpa o formulário e dispara o evento que atualiza o slider (`js/main.js:1673`, `js/main.js:1740`).
5. A API lista os vídeos por `createdAt` decrescente. Upload valida os campos, o tamanho, a extensão/MIME e assinatura do conteúdo; salva arquivo com nome UUID no diretório configurado e persiste metadados em transação. Se a operação falhar antes da conclusão, remove o arquivo temporário/final (`BackEnd/server.js:409`, `BackEnd/server.js:552`, `BackEnd/mysql-store.js:250`).
6. Arquivos enviados são acessíveis apenas por caminho UUID v4 com extensão permitida; a resposta define MIME, `X-Content-Type-Options: nosniff` e CSP sandbox. O build público valida o nome e copia cada arquivo referenciado uma única vez (`BackEnd/server.js:394`, `BackEnd/video-uploads.js:5`, `scripts/public-snapshot.js:38`).

### Regras e algoritmos

| Regra | Evidência | Confiança |
|---|---|---|
| Links cadastrados devem ser HTTPS públicos, sem credenciais, IP ou localhost; aceitam URLs reconhecidas do YouTube ou caminhos `.mp4`. | `BackEnd/video-validation.js:12` | 🟢 |
| Título obrigatório até 200 caracteres; descrição string até 1.000 caracteres; URL até 2.048. Campos não permitidos no payload são rejeitados. | `BackEnd/video-validation.js:4`, `BackEnd/video-validation.js:12` | 🟢 |
| Upload aceita MP4, WebM e MOV entre 1 byte e 50 MiB, valida MIME/assinatura de arquivo e rejeita conteúdo que não corresponda à extensão. | `BackEnd/video-uploads.js:5`, `BackEnd/video-uploads.js:25` | 🟢 |
| Link e upload exigem sessão e CSRF; listagem é pública. | `BackEnd/server.js:338`, `BackEnd/server.js:552`, `BackEnd/test/video.test.js:104` | 🟢 |
| A coleção de API tem `GET` e `POST`; não foram observadas rotas de edição/exclusão nem controles correspondentes no formulário. | `BackEnd/server.js:552`, `js/main.js:1725` | 🟢 |
| O snapshot mantém apenas `id`, `title`, `url`, `description` e `createdAt`; vídeos enviados são copiados por nome UUID validado e deduplicados. | `scripts/public-snapshot.js:12`, `scripts/public-snapshot.js:38` | 🟢 |
| O slider combina vídeos locais estáticos e registros de API; os dados locais fornecem categoria, duração, tom, arquivo e poster, enquanto a entidade persistida usa somente os cinco campos da API. | `js/video-slider-data.js:3`, `js/main.js:1652` | 🟢 |

### Dados

#### Entidade persistida `Video`

| Campo | Tipo observado | Obrigatório | Observações |
|---|---|---:|---|
| `id` | string | sim | UUID gerado pelo servidor para cadastro/upload. |
| `title` | string | sim | Até 200 caracteres. |
| `url` | string | sim | URL HTTPS de YouTube/MP4 ou caminho `/video-files/<uuid>.<ext>`. |
| `description` | string | sim no payload | Pode ser vazia; até 1.000 caracteres. |
| `createdAt` | string ISO | sim | Gerado pelo servidor. |

#### Metadados locais `EditorialVideo`

`id`, `title`, `category`, `description`, `duration`, `tone`, `filename`, `posterFilename`, `src`, `poster`, `type` e `kind`. A coleção é congelada no cliente e seus arquivos vêm de `Videos/` e `examples/assets/editorial-video/`.

### Dependências, testes e lacunas

- `UcaAdminAuth` fornece sessão/CSRF, API URL e upload com progresso. Os arquivos enviados vão para `UCA_VIDEO_STORAGE_DIR` ou para uma pasta por usuário/sistema operacional, fora da raiz do projeto (`BackEnd/video-uploads.js:13`).
- Os testes cobrem links permitidos/negados, integridade da transação, sessão/CSRF, limite de 50 MiB, assinaturas MP4/WebM/MOV, publicação e entrega parcial do arquivo (`BackEnd/test/video.test.js:50`, `BackEnd/test/video.test.js:79`, `BackEnd/test/video.test.js:104`).
- `html/index.html` contém uma apresentação antiga de vídeos sem os seletores exigidos pelo slider dinâmico. Como também carrega `main.js`, a inicialização do slider retorna após registrar erro de elementos ausentes; a apresentação permanece estática.

## Módulo `fotos`

**Confiança geral: 🟢 confirmada.** A galeria pública é preenchida pela API e tem carrossel automático; a área administrativa mantém cadastro, edição e exclusão de imagens em data URL.

### Objetivo e arquivos principais

- `js/main.js` — carrega fotos na galeria, controla seleção manual/automática, estados de movimento e formulário administrativo.
- `index.html` — campos de cadastro, lista de administração e estrutura do carrossel.
- `BackEnd/server.js` — CRUD específico de `/fotos`, autorização compartilhada e validação.
- `BackEnd/image-storage.js` — leitura/validação da imagem enviada como data URL.
- `BackEnd/mysql-store.js` — esquema MySQL, incluindo imagem em coluna `LONGTEXT`.
- `scripts/public-snapshot.js` — projeção dos campos incluídos no snapshot público.
- `BackEnd/test/video.test.js` — testes da API e dos fluxos de foto.

### Fluxo de controle

1. `initGalleryCarousel` coleta cartões existentes e configura uma galeria com duas camadas de fundo. Seleção atualiza textos e metadados; a transição automática aguarda o período de retenção e anima a imagem ativa até ocupar o estágio (`js/main.js:2110`, `js/main.js:2267`, `js/main.js:2423`).
2. O autoplay fica ativo apenas quando a galeria está visível, a página está visível, não há hover/foco/arraste e o usuário não solicita movimento reduzido. Navegação por teclado, scroll e gesto atualiza o cartão ativo; `ResizeObserver` recalcula dimensões (`js/main.js:2631`, `js/main.js:2738`).
3. `loadPhotos` consulta a API pública, ordena por `createdAt` crescente e adiciona registros ao carrossel. `addPhoto` valida os campos e a data, impede repetição de IDs e atualiza o estado vazio. Imagens que falham preservam o fundo anterior e geram mensagem de status (`js/main.js:2791`, `js/main.js:2845`).
4. A inclusão no formulário lê o arquivo como data URL, envia `POST /fotos` e emite `uca-photo-added`; assim, a galeria pode atualizar sem recarregar a página. Edição usa `PUT` e exclusão usa `DELETE`; após essas operações, a página recarrega e guarda a mensagem de confirmação em `sessionStorage` (`js/main.js:1845`, `js/main.js:1958`, `js/main.js:2000`).
5. O backend valida corpo, campos, par opcional de prova/competição, ano e imagem antes de criar/atualizar. A imagem permanece como data URL na coleção MySQL; `PUT` pode omitir imagem para preservá-la. `GET /fotos` retorna projeção explícita e ordena por criação (`BackEnd/server.js:462`, `BackEnd/server.js:483`, `BackEnd/server.js:505`).

### Regras e algoritmos

| Regra | Evidência | Confiança |
|---|---|---|
| `entity` e `event` são obrigatórios, aparados e limitados a 200 caracteres; `date` é ano de quatro dígitos, diferente de `0000`. | `BackEnd/server.js:495`, `index.html:261` | 🟢 |
| `distance` e `competition` são opcionais na API, mas devem aparecer juntos; cada um tem limite de 200 caracteres. O formulário de novo cadastro os apresenta como obrigatórios. | `BackEnd/server.js:499`, `index.html:271` | 🟢 |
| Imagens aceitam JPEG, PNG ou WEBP, com verificação da assinatura binária e limite de 2 MiB. | `BackEnd/server.js:505`, `BackEnd/image-storage.js:11` | 🟢 |
| Criar, editar e excluir exige sessão e CSRF; leitura da coleção permanece pública. | `BackEnd/server.js:338`, `BackEnd/server.js:483`, `BackEnd/test/video.test.js:183` | 🟢 |
| A API ordena registros do mais antigo para o mais recente; a galeria cliente repete a ordenação por `createdAt`. | `BackEnd/server.js:485`, `js/main.js:2853` | 🟢 |
| O carrossel mantém o tempo de espera restante ao pausar, cancela ciclos interrompidos e impede autoplay fora da viewport, durante interação ou com movimento reduzido. | `js/main.js:2322`, `js/main.js:2371`, `js/main.js:2738` | 🟢 |
| Existe um destaque editorial legado que altera a apresentação quando um cartão corresponde a um identificador, ano e padrão de texto específicos. | `js/main.js:2096` | 🟢 |

### Dados

#### Entidade `Foto`

| Campo | Tipo observado | Obrigatório | Observações |
|---|---|---:|---|
| `id` | string | sim | Gerado pelo armazenamento se ausente. |
| `entity` | string | sim | Atleta/equipe; até 200 caracteres. |
| `event` | string | sim | Título da conquista; até 200 caracteres. |
| `distance` | string | não na API | Até 200 caracteres; enviado junto com `competition`. |
| `competition` | string | não na API | Até 200 caracteres; enviado junto com `distance`. |
| `date` | string de ano | sim | Quatro dígitos, diferente de `0000`. |
| `image` | data URL | sim em criação | JPEG/PNG/WEBP, até 2 MiB. |
| `createdAt` | string ISO | sim | Preenchido no servidor. |

### Dependências, testes e limites observados

- `UcaAdminAuth` fornece leitura pública e mutações com sessão/CSRF. O snapshot inclui `id`, `entity`, `event`, `distance`, `competition`, `date`, `image` e `createdAt` (`scripts/public-snapshot.js:15`).
- Os testes cobrem autorização/CSRF, validação do ano e campos, assinatura/tamanho da imagem, preservação da imagem e data de criação ao editar, exclusão seletiva e erro 404 (`BackEnd/test/video.test.js:183`, `BackEnd/test/video.test.js:222`).
- O cliente aceita `date` como ano ou data ISO completa ao construir um cartão; o endpoint de gravação é mais estrito e aceita somente ano. A lista HTML da galeria não contém cartões com `data-photo-id`; a galeria é preenchida pela API.

## Módulo `autenticacao-e-associados`

**Confiança geral: 🟢 confirmada.** O acesso é validado diretamente contra a tabela MySQL de associados. A interface e a API compartilham uma sessão temporária, enquanto a administração pode inserir novos membros na mesma tabela.

### Objetivo e arquivos principais

- `index.html` — diálogo de acesso, instruções para solicitar acesso e formulário administrativo de novos membros.
- `js/admin-auth.js` — consulta e renovação da sessão, login, logout e submissão de novos associados.
- `js/main.js` e `js/news.js` — protegem as rotas de cadastro no cliente por meio de `UcaAdminAuth.requireRegistration`.
- `BackEnd/associados-auth.js` — confere as credenciais na tabela `ABRAM_SC.Associados`.
- `BackEnd/associados-registration.js` — valida e insere registros de associados.
- `BackEnd/server.js` — login, sessão, cookie, CSRF, autorização de mutações e endpoint `POST /associados`.
- `BackEnd/scripts/import-associados.js` e `BackEnd/scripts/read-associados-ods.py` — importação da planilha ODS para MySQL.
- `README.md` — configuração, operação e limitações de segurança documentadas.
- `BackEnd/test/associados-auth.test.js`, `BackEnd/test/associados-registration.test.js` e `BackEnd/test/server.test.js` — testes unitários e de integração.

### Fluxo de controle

1. A importação lê a aba original do ODS por um script Python, exige quatro colunas textuais e cria `ABRAM_SC.Associados` se a tabela ainda não existir. O comando interrompe se a tabela já existir, preserva a ordem da planilha em `linha_planilha` e desfaz a carga transacional se uma inserção falhar (`BackEnd/scripts/import-associados.js:7`, `BackEnd/scripts/read-associados-ods.py:25`).
2. No formulário, o login é a data de nascimento e a senha é o BRA; ambos devem corresponder exatamente aos valores de `D. NASC` e `BRA` no MySQL. A consulta é sensível a caixa e espaços, limita a leitura a dois resultados e autentica apenas quando encontra exatamente um registro (`index.html:90`, `BackEnd/associados-auth.js:1`).
3. O papel é derivado do BRA armazenado: o valor administrativo reservado resulta em `admin`, os demais em `member`. Não há seleção de papel no formulário de cadastro (`BackEnd/associados-auth.js:12`, `BackEnd/associados-registration.js:13`).
4. No login válido, a API cria token aleatório de sessão e token CSRF. O token de sessão é indexado no servidor pelo hash SHA-256; o cookie é `HttpOnly`, `SameSite=Strict`, tem validade de oito horas e recebe `Secure` quando habilitado. Em produção, `AUTH_COOKIE_SECURE=true` é obrigatório (`BackEnd/server.js:31`, `BackEnd/server.js:68`, `BackEnd/server.js:145`, `BackEnd/server.js:300`).
5. Após cada login, a interface apresenta novamente o formulário vazio. A sessão acumula os identificadores dos membros já validados e rejeita uma repetição com `409`; um novo membro validado substitui a identidade/role da sessão atual sem reiniciar sua validade (`BackEnd/server.js:292`, `BackEnd/server.js:311`, `js/admin-auth.js:558`).
6. Qualquer membro autenticado pode acessar os cadastros de conteúdo, sujeitos à sessão e ao CSRF. Somente `admin` pode usar `POST /associados`; a lista de associados não é exposta por um endpoint público (`BackEnd/server.js:338`, `BackEnd/server.js:368`, `js/admin-auth.js:236`).
7. O logout remove a sessão do mapa em memória e expira o cookie. Como as sessões não são persistidas, reiniciar o processo também as invalida (`BackEnd/server.js:327`, `BackEnd/server.js:390`).

### Regras e algoritmos

| Regra | Evidência | Confiança |
|---|---|---|
| Login compara `D. NASC` e `BRA` com igualdade binária e aceita somente um registro correspondente. | `BackEnd/associados-auth.js:1`, `BackEnd/test/associados-auth.test.js:14` | 🟢 |
| A data de nascimento deve estar no formato `DD/MM/AAAA`, ser uma data civil válida, não ser futura e não ser anterior a 1900. | `BackEnd/associados-registration.js:19` | 🟢 |
| O cadastro aceita apenas `name`, `birthDate`, `bra` e `state`; rejeita campos extras, BRA reservado, caracteres de controle e UF não reconhecida. | `BackEnd/associados-registration.js:3`, `BackEnd/associados-registration.js:13` | 🟢 |
| BRA duplicado é detectado ignorando caixa e espaços externos; a inserção ocorre em transação e recebe o próximo `linha_planilha`. | `BackEnd/associados-registration.js:34` | 🟢 |
| Mutações requerem papel reconhecido, origem configurada e token CSRF comparado em tempo constante; login limita tentativas por endereço de origem. | `BackEnd/server.js:179`, `BackEnd/server.js:190`, `BackEnd/server.js:253`, `BackEnd/server.js:348` | 🟢 |
| O README identifica data de nascimento e BRA como credenciais não secretas e recomenda não expor esse modelo à internet até substituí-lo por senhas individuais fortes. | `README.md:168` | 🟢 |

### Dados

#### Entidade persistida `Associado`

| Campo | Tipo observado | Obrigatório | Observações |
|---|---|---:|---|
| `linha_planilha` | inteiro sem sinal | sim | Chave primária e posição importada; novos registros usam o maior valor mais um. |
| `BRA` | texto | sim | Participa da autenticação e determina o papel administrativo reservado. |
| `Nome` | texto | sim | Nome do associado. |
| `D. NASC` | texto | sim | Participa da autenticação; formato esperado `DD/MM/AAAA`. |
| `UF` | texto | sim | Sigla estadual validada no cadastro. |

### Dependências, testes e limites observados

- O ODS é uma fonte inicial de importação, não uma sincronização contínua. O README informa que atualizações posteriores da planilha não são refletidas automaticamente e que o arquivo contém dados pessoais (`README.md:49`, `README.md:164`).
- O README informa que contas SQLite antigas não autenticam mais e que troca de senha/gerenciamento de usuários foram desativados. `BackEnd/server.js` responde `410` para essas rotas, embora `auth-store.js`, `admin-config.js` e scripts antigos ainda existam; não fazem parte do caminho de autenticação usado pelo servidor atual (`BackEnd/server.js:338`, `BackEnd/auth-store.js:1`, `BackEnd/admin-config.js:48`, `BackEnd/scripts/bootstrap-admin.js:1`).
- Os testes unitários cobrem comparação exata, duplicidade, validação do cadastro e rollback. `BackEnd/test/server.test.js` ainda espera criação de contas SQLite, alteração de senha e CRUD de usuários, incompatíveis com as rotas atuais que respondem `410`; esses testes de integração precisam ser reconciliados antes de servirem como evidência do fluxo ativo (`BackEnd/test/server.test.js:219`, `BackEnd/test/server.test.js:286`, `BackEnd/server.js:338`).
- A autenticação usa dados da planilha importada como credenciais, sem senha individual por associado. O aviso de risco está explícito no README; não é recomendável publicar o acesso atual na internet (`README.md:168`).

## Módulo `resultados-historicos-e-importacao`

**Confiança geral: 🟢 confirmada.** A página pública consulta rankings e históricos diretamente em uma API externa. Separadamente, scripts Python importam associados e resultados históricos em um schema MySQL local normalizado, com uma tabela de pendências para decisões que não podem ser inferidas com segurança.

### Objetivo e arquivos principais

- `index.html` — navegação e estrutura das telas Ranking, Histórico e Complemento.
- `js/main.js` — filtros, consulta da API de rankings, resultados em tabelas, busca de histórico e impressão.
- `css/style-modern.css` — apresentação responsiva e estados da página de atletas.
- `atletismo_importacao.py` — normalização de nomes e conexão restrita ao MySQL local.
- `03_importar_associados.py` — leitura/validação da planilha ODS e carga do cadastro de atletas.
- `04_importar_resultados.py` — coleta, reconciliação e carga transacional de resultados históricos.
- `01_criar_banco_relacionado.sql` — tabelas, chaves, triggers e view de resultados completos.
- `02_validar_relacionamentos.sql` e `05_migrar_ajustes_3fn.sql` — conferência de FKs e migração de schema existente.
- `docs/modelo-logico.mmd` — diagrama lógico do banco.
- `test_importar_associados.py` e `test_importar_resultados.py` — testes unitários dos importadores.
- `README.md` e `requirements-atletismo.txt` — comandos operacionais e dependências Python.

### Fluxo de controle

1. A navegação pública leva às rotas `#resultado-ranking`, `#resultado-historico` e `#resultado-complemento`. A página carrega opções dinâmicas para ano, prova, gênero e categoria; sincroniza gênero/categoria quando uma categoria codificada é escolhida (`index.html:25`, `index.html:33`, `js/main.js:532`, `js/main.js:724`, `js/main.js:3648`).
2. O navegador consulta diretamente `https://atletismomasters.com.br/wp-json/atletismo-rankings/v1/`, sem enviar cookies. Ranking e Complemento usam `results`; o Histórico procura nomes em `athletes` e carrega desempenho em `athletes/performance`. Os resultados são renderizados como tabelas com texto, caption e cabeçalhos semânticos (`js/main.js:4`, `js/main.js:649`, `js/main.js:823`, `js/main.js:891`, `js/main.js:964`, `js/main.js:1036`).
3. Ranking/Complemento permitem filtrar pelas quatro dimensões e solicitar melhor marca ou todas as marcas. O Histórico oferece sugestões por nome, seleção por teclado ou clique e modos de melhor/todas as marcas; os dados são agrupados e ordenados por prova. O botão “Baixar PDF” chama `window.print()`, usando a impressão do navegador (`js/main.js:773`, `js/main.js:850`, `js/main.js:988`, `js/main.js:1163`).
4. Em operação local, crie o schema com `01_criar_banco_relacionado.sql`, valide relacionamentos e revise/aplique a migração quando o banco já existir. Os importadores usam `mysql.json`/variáveis de ambiente e recusam conexões a hosts fora de loopback (`README.md:70`, `README.md:74`, `atletismo_importacao.py:15`).
5. `03_importar_associados.py` valida o ODS e importa linhas para `atleta` por `codigo_bra`. BRA duplicado na planilha aborta a carga; códigos existentes são atualizados e os ausentes inseridos. Datas ausentes, inválidas ou fora de 1915–2005 são registradas como `NULL` com aviso (`03_importar_associados.py:19`, `03_importar_associados.py:27`, `03_importar_associados.py:44`, `03_importar_associados.py:73`, `03_importar_associados.py:86`).
6. `04_importar_resultados.py` consulta anos/filtros da API externa, exige o contrato `1.1.0` e percorre grupos com limite de 1.000 linhas; grupos no limite são subdivididos por competição, categoria e prova. Se a API não fornecer partições completas ou o grupo continuar no limite, a coleta falha antes da carga (`04_importar_resultados.py:18`, `04_importar_resultados.py:36`, `04_importar_resultados.py:47`, `04_importar_resultados.py:78`).
7. O importador normaliza nomes, prefere aliases explícitos e associa correspondência nominal única. Homônimos só são resolvidos por categoria etária quando todos os candidatos têm data de nascimento e exatamente um candidato é elegível. Revezamentos precisam de quatro integrantes reconhecíveis; nomes sem correspondência, ambiguidades, datas inválidas, sessões inválidas e composições problemáticas vão para staging, não criam atleta automaticamente (`04_importar_resultados.py:115`, `04_importar_resultados.py:166`, `04_importar_resultados.py:179`, `04_importar_resultados.py:308`, `README.md:103`).
8. A carga inteira de resultados é transacional. `source_key` SHA-256 dá identidade idempotente aos registros; resultados conflitantes não sobrescrevem silenciosamente dados. Pendências conservam motivo e ocorrências, podem guardar candidatos, e decisões `RESOLVIDO`/`IGNORADO` são reaproveitadas em novas execuções (`04_importar_resultados.py:31`, `04_importar_resultados.py:193`, `04_importar_resultados.py:256`, `04_importar_resultados.py:430`, `04_importar_resultados.py:454`).

### Regras e algoritmos

| Regra | Evidência | Confiança |
|---|---|---|
| Os importadores usam o banco `atletismo_masters`, separado do banco do conteúdo e do schema de login `ABRAM_SC`; a conexão dos scripts é limitada a `127.0.0.1`, `localhost` ou `::1`. | `README.md:69`, `README.md:80`, `atletismo_importacao.py:15` | 🟢 |
| Nomes são normalizados com decomposição Unicode, remoção de diacríticos, caixa alta e espaços colapsados. | `atletismo_importacao.py:9` | 🟢 |
| A coleta da API valida o formato, contrato, filtros retornados e limite; faz retries HTTP GET para erros transitórios e falha quando não pode subdividir um lote com segurança. | `04_importar_resultados.py:36`, `04_importar_resultados.py:47`, `04_importar_resultados.py:78` | 🟢 |
| Atletas ativos e inativos participam da reconciliação. Aliases precedem busca por nome; categoria etária e ano só desempatam homônimos com datas conhecidas. | `04_importar_resultados.py:115`, `04_importar_resultados.py:179`, `04_importar_resultados.py:193` | 🟢 |
| O sistema não cria atletas para nomes sem correspondência; resultados ambíguos e integrantes não identificados são enviados à tabela de pendências. | `04_importar_resultados.py:308`, `README.md:103` | 🟢 |
| Revezamento exige quatro membros na forma `Nome (M/Wnn)`; conflitos de composição permanecem para tratamento manual. | `04_importar_resultados.py:166`, `README.md:107` | 🟢 |
| Chaves únicas por sessão/atleta ou sessão/equipe, junto de triggers, preservam exclusividade do participante e compatibilidade entre tipo da prova e tipo do resultado. | `01_criar_banco_relacionado.sql:168`, `01_criar_banco_relacionado.sql:267`, `01_criar_banco_relacionado.sql:307` | 🟢 |
| `tipo_medida` fica `NULL` após a migração até existir regra confiável para classificar provas. | `README.md:75`, `05_migrar_ajustes_3fn.sql:47` | 🟢 |
| A página usa a API externa diretamente; não encontrei consumo do schema `atletismo_masters` no backend do site. A importação local é uma trilha separada, não o backend dos painéis públicos atuais. | `js/main.js:4`, `BackEnd/server.js:10`, `README.md:69` | 🟢 |

### Dados

| Entidade/tabela | Papel |
|---|---|
| `atleta` | Cadastro por BRA, nome original/normalizado, nascimento opcional, UF e indicador de associado ativo. |
| `atleta_alias` | Nome alternativo normalizado ligado a um atleta por BRA. |
| `competicao`, `edicao`, `categoria`, `prova`, `sessao_prova` | Catálogo normalizado de competição, edição, categoria, prova e fase/sessão. |
| `organizacao`, `equipe`, `equipe_composicao` | Origem/equipe e seus integrantes ordenados para resultados de revezamento. |
| `resultado` | Resultado individual ou de equipe, marca, posição, local/data e chave hash da origem. |
| `stg_resultados_pendentes` | Quarentena por participante, com dados de origem, motivo, status, ocorrências e possíveis referências a resultado/equipe. |
| `stg_pendencia_candidato` | Relação entre pendência nominal e candidatos BRA, sem listas embutidas. |
| `vw_resultados_completos` | União de resultados individuais e de revezamento; a parte de equipe gera uma linha para cada integrante identificado. |

### Dependências, testes e limites observados

- A API pública não informa total geral. A importação percorre os filtros disponíveis; a completude depende da resposta da fonte. A página pede até 1.000 linhas e não implementa paginação própria; sugestões de nomes limitam-se a 25 (`README.md:99`, `js/main.js:860`, `js/main.js:964`).
- O schema principal usa `CREATE TABLE IF NOT EXISTS`, que não migra tabelas antigas. O README exige revisar e fazer backup antes de aplicar `05_migrar_ajustes_3fn.sql` (`README.md:70`, `README.md:74`).
- A tabela `codigo_provisorio_seq` existe no schema, mas o importador de resultados não atribui códigos provisórios a nomes sem BRA; esses registros ficam pendentes. A resolução operacional é manual (`01_criar_banco_relacionado.sql:37`, `04_importar_resultados.py:308`, `README.md:107`).
- O diagrama `docs/modelo-logico.mmd` descreve as entidades principais, mas não representa as tabelas de staging e de candidatos definidas no SQL. A view local tampouco é usada pela página pública (`01_criar_banco_relacionado.sql:191`, `01_criar_banco_relacionado.sql:244`, `01_criar_banco_relacionado.sql:349`).
- Os testes cobrem normalização, datas, BRA repetido, homônimos, composição de revezamento e divisão de grupos no limite. Não são testes de integração com a API real ou o banco MySQL (`test_importar_associados.py:20`, `test_importar_resultados.py:16`, `test_importar_resultados.py:28`, `test_importar_resultados.py:37`, `test_importar_resultados.py:44`).

## Módulo `build-e-publicacao-publica`

**Confiança geral: 🟢 confirmada.** O site público é uma cópia estática somente para consulta: o build lê o MySQL e arquivos de vídeo locais, exporta JSONs com campos permitidos e gera `dist` para publicação. O modo local conectado à API continua sendo uma build distinta.

### Objetivo e arquivos principais

- `package.json` e `vercel.json` — comandos de build, teste, instalação e diretório publicado.
- `vite.config.js` — transforma o HTML para o modo público, copia ativos e cria os snapshots.
- `scripts/public-snapshot.js` — whitelists de campos, filtro de notícias e seleção de vídeos enviados.
- `scripts/public-snapshot.test.js` — testes do formato público e dos ativos.
- `js/admin-auth.js` — leitura dos JSONs estáticos e bloqueio das mutações no modo público.
- `js/video-slider-data.js` — referências aos vídeos editoriais locais.
- `scripts/dev.js` — inicialização coordenada do backend e Vite em desenvolvimento.
- `BackEnd/mysql-store.js` e `BackEnd/mysql-config.js` — leitura/configuração do MySQL usado no snapshot.
- `.gitignore` e `README.md` — exclusão da planilha pessoal, operação de build e orientações de publicação.

### Fluxo de controle

1. `npm run dev` inicia a API Node e, após ela sinalizar que está pronta, inicia o Vite; se um processo falha ou termina, o outro é encerrado para evitar cadastros sem persistência (`package.json:8`, `scripts/dev.js:14`, `scripts/dev.js:40`).
2. `npm run build` mantém o site conectado à API. `npm run build:public` usa o modo `public-snapshot`; o plugin remove a fonte local `news-data.js` do HTML e adiciona `uca-public-data=/dados/` (`package.json:10`, `package.json:11`, `vite.config.js:14`, `vite.config.js:32`).
3. Durante `generateBundle`, o plugin copia scripts e diretórios explícitos de ativos. No snapshot público, inicializa `MysqlStore`, lê depoimentos, notícias, competições, vídeos e fotos e emite um JSON por coleção em `dados/` (`vite.config.js:40`, `vite.config.js:54`).
4. O build inclui somente os campos públicos listados por coleção; notícias passam por `isVisibleNews`/`publicNews`, que excluem rascunhos e agendamentos futuros. Vídeos enviados são copiados para `video-files/` apenas quando referenciados pelo banco; nomes inválidos geram erro, duplicatas são copiadas uma vez e arquivo ausente interrompe o build (`scripts/public-snapshot.js:8`, `scripts/public-snapshot.js:18`, `scripts/public-snapshot.js:38`).
5. O `meta` do snapshot altera `UcaAdminAuth`: a sessão não é consultada, escritas e uploads são bloqueados, e leituras permitidas buscam os JSONs estáticos sem cookies. O endpoint permite apenas `GET`/`HEAD` para as cinco coleções esperadas (`js/admin-auth.js:245`, `js/admin-auth.js:333`, `js/admin-auth.js:359`).
6. O resultado é publicado em `dist`. O README orienta executar `npm run build:public`, publicar somente `dist` no Vercel e repetir o build/publicação após alterações locais; notícias agendadas também precisam de novo build depois da data (`README.md:183`, `README.md:189`, `README.md:196`).

### Regras e algoritmos

| Regra | Evidência | Confiança |
|---|---|---|
| O build público lê do MySQL local e gera exatamente as coleções `depoimentos`, `competicoes`, `noticias`, `videos` e `fotos`; não exporta a base completa nem a tabela de associados. | `vite.config.js:57`, `scripts/public-snapshot.js:20` | 🟢 |
| Cada coleção possui projeção explícita de campos. Notícias usam a projeção pública do backend e não incluem rascunhos, fontes Markdown ou agendamentos futuros. | `scripts/public-snapshot.js:8`, `scripts/public-snapshot.js:28`, `BackEnd/public-news.js:4` | 🟢 |
| Falta de coleção ou registro inválido aborta a exportação; arquivo enviado inexistente ou URL local inválida também causa erro, em vez de gerar sucesso parcial. | `scripts/public-snapshot.js:20`, `scripts/public-snapshot.js:38`, `scripts/public-snapshot.test.js:33` | 🟢 |
| `vercel.json` define `npm run build:public` como build command e `dist` como diretório de saída. | `vercel.json:3` | 🟢 |
| O build copia `Videos/` e preserva os nomes relativos; o catálogo cria URLs diretamente dos nomes, inclusive nomes Unicode. | `vite.config.js:42`, `js/video-slider-data.js:11`, `js/video-slider-data.js:57` | 🟢 |
| O build público requer configuração/conexão MySQL e arquivos de uploads referenciados disponíveis no momento de compilar; não é uma compilação puramente offline de HTML estático. | `vite.config.js:57`, `vite.config.js:68`, `README.md:210` | 🟢 |

### Dados e artefatos

| Artefato | Origem | Destino |
|---|---|---|
| JSONs de depoimentos, competições, notícias, vídeos e fotos | Coleções MySQL do conteúdo | `dist/dados/<coleção>.json` |
| Vídeos enviados pelo usuário | Diretório configurado para uploads, referenciado em `videos.url` | `dist/video-files/<uuid>.<ext>` |
| Vídeos editoriais e imagens de suporte | `Videos/`, ícones, imagens de notícias e assets editoriais | Arquivos estáticos no `dist` |
| Sessões, associados e configuração MySQL | Não fazem parte do snapshot | Não exportados como JSON público |

### Dependências, testes e limites observados

- `MysqlStore.initialize()` cria tabelas ausentes e pode executar a migração inicial de `BackEnd/db.json` caso não encontre o marcador. Assim, um build público apontado para um MySQL ainda não inicializado também pode criar schema e importar o JSON legado (`vite.config.js:57`, `BackEnd/mysql-store.js:122`, `BackEnd/mysql-store.js:134`).
- Existe uma diferença operacional a confirmar: o README descreve build local com dados locais e publicação de `dist`, enquanto `vercel.json` também configura a Vercel para executar `build:public`. Se o deploy executar esse build remoto, o ambiente de build precisa alcançar o MySQL e ter o diretório de uploads; um deploy prebuilt deve enviar o `dist` já gerado (`README.md:183`, `vercel.json:4`, `vite.config.js:57`).
- `UCA_VIDEO_STORAGE_DIR` precisa apontar para o mesmo diretório usado pela API e pelo build público. O diretório de uploads e o MySQL devem ter backup; o deploy público expõe os registros exportados a qualquer visitante (`README.md:193`, `README.md:197`, `README.md:210`).
- `npm run test:public` passou nos quatro testes: whitelist de campos, filtro de notícias, rejeição de dados inválidos e cópia/deduplicação de vídeos enviados. O build real não foi executado porque ele acessa e inicializa o MySQL configurado e pode importar dados (`scripts/public-snapshot.test.js:7`).
- A planilha `imagens/Associados_ABRAM_SC.ods` é ignorada pelo Git e bloqueada pelo servidor Vite; o plugin de build copia somente diretórios estáticos definidos e não inclui essa planilha (`.gitignore:6`, `vite.config.js:17`, `vite.config.js:45`).
