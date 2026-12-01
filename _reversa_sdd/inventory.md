# Inventário inicial — Projeto UCA

Gerado pelo Scout em 2026-12-01. Este documento registra apenas a superfície do sistema; a análise detalhada dos módulos e do banco ficará para as próximas etapas.

## Visão geral

Aplicação web da UCA Master para conteúdo público, competições, depoimentos, vídeos, fotos, autenticação administrativa e consulta/cadastro de membros. O frontend é servido como arquivos estáticos e conversa com uma API Node.js. O conteúdo principal usa MySQL; há scripts Python e SQL separados para importação e manutenção de resultados históricos.

## Estrutura relevante

- `BackEnd/` — API, persistência MySQL, validação, autenticação, armazenamento de mídia, scripts de configuração/importação e testes.
  - `scripts/`, `test/`, `test-fixtures/` — operações de suporte, testes e fixtures.
- `js/` — módulos do navegador para notícias, competições, autenticação administrativa, conteúdo e utilitários.
- `css/`, `index.html`, `html/` — estilos e páginas da aplicação.
- `conteudo/noticias/` — textos de notícias em Markdown.
- `imagens/`, `Videos/` — mídia local do site.
- `scripts/` — inicialização local, build/public snapshot e testes do frontend.
- `01_criar_banco_relacionado.sql`, `02_validar_relacionamentos.sql`, `05_migrar_ajustes_3fn.sql` — criação, validação e migração do banco de resultados.
- `03_importar_associados.py`, `04_importar_resultados.py`, `requirements-atletismo.txt` — importação de dados históricos.
- `docs/`, `Projetos/`, `examples/`, `capturas/` — documentação, registros de projeto, protótipos e capturas.
- `skills/`, `.cursor/`, `.fortify/`, `.github/`, `.vscode/` — skills, regras e configurações de ferramentas.

Contagem da árvore de trabalho: 197 arquivos fora de dependências, ambientes virtuais e saídas geradas. Entre eles, 88 arquivos de código, configuração e documentação usados na contagem por extensão abaixo. Diretórios `node_modules`, `.venv`, `.git`, `.reversa`, `.agents`, `_reversa_sdd`, `dist`, `build`, `coverage`, `__pycache__` e `.cache` não entram nessas contagens.

## Linguagens por extensão

| Linguagem/formato | Extensão | Arquivos |
|---|---:|---:|
| JavaScript | `.js` | 40 |
| Python | `.py` | 7 |
| SQL | `.sql` | 4 |
| HTML | `.html` | 4 |
| CSS | `.css` | 2 |
| PowerShell | `.ps1` | 2 |

JavaScript é a linguagem principal. A contagem considera arquivos do projeto, incluindo testes, e exclui dependências e ambientes virtuais.

## Tecnologias e integrações

- Frontend sem framework de componentes: HTML, CSS e JavaScript; Vite é usado para desenvolvimento e build.
- Backend Node.js com Express e `json-server`; o servidor monta as rotas centrais em `BackEnd/server.js`.
- MySQL via `mysql2`; `better-sqlite3` aparece em componentes auxiliares e testes.
- Python para importação de dados, usando `pandas`, `odfpy`, `mysql-connector-python`, `requests` e `defusedxml`.
- Integrações de dados: MySQL local, incluindo `uca`, `ABRAM_SC.Associados` e o banco separado `atletismo_masters`; consulta REST externa de rankings em `atletismomasters.com.br`.
- Implantação estática configurada para Vercel; o build público gera snapshots dos dados.

## Pontos de entrada e operações

- `index.html` — página principal do frontend.
- `html/index.html` e `html/cadastro.html` — páginas HTML auxiliares.
- `scripts/dev.js` — inicia backend e Vite em conjunto (`npm run dev`).
- `BackEnd/server.js` — servidor HTTP/API (`npm --prefix BackEnd start`).
- `scripts/public-snapshot.js` — lógica do build público.
- `BackEnd/scripts/setup-mysql.js`, `setup-admin.js`, `bootstrap-admin.js`, `import-associados.js` — configuração e operações de banco/contas.
- `03_importar_associados.py`, `04_importar_resultados.py` — importadores Python.

A API centraliza autenticação e operações para associados, notícias, competições, depoimentos, vídeos e fotos. Há rotas específicas para sessão/login, administração de notícias, upload de vídeos e cadastro de associados; as rotas CRUD são complementadas pelo `json-server`.

## Configuração, CI/CD e deploy

Arquivos principais: `package.json`, `BackEnd/package.json`, `vite.config.js`, `vercel.json`, `requirements-atletismo.txt`, `BackEnd/mysql-config.js` e `.gitignore`. A configuração de banco e administração é lida de arquivos locais fora do repositório ou de variáveis de ambiente.

Não foram encontrados workflows em `.github/workflows/`, `Jenkinsfile`, `.gitlab-ci.yml`, `Dockerfile` ou `docker-compose.yml`. `vercel.json` define `npm ci`, `npm --prefix BackEnd ci`, `npm run build:public` e a publicação de `dist`.

## Banco de dados — indícios superficiais

- `BackEnd/mysql-store.js`, `BackEnd/uca-export.sql` e `BackEnd/db.json` — persistência e exportação/migração do conteúdo do site.
- `BackEnd/sqlite-store.js` — esquema SQLite auxiliar.
- `01_criar_banco_relacionado.sql`, `02_validar_relacionamentos.sql`, `05_migrar_ajustes_3fn.sql` — banco de resultados históricos.
- `BackEnd/scripts/import-associados.js` e `03_importar_associados.py` — associação e importação de membros.

O README identifica `uca`, `ABRAM_SC.Associados` e `atletismo_masters` como contextos de dados distintos. A análise de tabelas e relacionamentos fica para o agente Data Master.

## Testes

- 13 arquivos de teste identificados.
- JavaScript: runner nativo `node:test`, usado na raiz e no backend.
- Python: testes `unittest` para os importadores.
- Scripts disponíveis: `npm test` (testes do backend), `npm run test:public` (snapshot público) e `python -m unittest test_importar_associados test_importar_resultados`.

## Módulos identificados para a próxima etapa

1. Notícias e publicação editorial.
2. Competições.
3. Depoimentos.
4. Vídeos e fotos.
5. Autenticação, sessão e associados.
6. Resultados históricos e importação de dados.
7. Build e publicação do site público.

## Sugestão de organização das especificações

**Por endpoint.** O tratamento das rotas está concentrado em `BackEnd/server.js`, incluindo endpoints REST explícitos e recursos CRUD. A API cobre vários domínios que serão analisados individualmente.
