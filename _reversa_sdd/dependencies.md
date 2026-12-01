# Dependências — Projeto UCA

Inventário baseado nos manifestos e lockfiles. As versões resolvidas abaixo são as registradas nos lockfiles locais em 2026-12-01; as faixas declaradas continuam sendo a fonte de atualização.

## Gerenciadores

- npm na raiz e em `BackEnd/`, cada um com `package-lock.json`.
- pip para os importadores Python, a partir de `requirements-atletismo.txt`; não há lockfile Python.
- Os manifestos não fixam uma versão de Node.js.

## Dependências JavaScript principais

| Pacote | Declaração | Versão no lockfile | Uso identificado |
|---|---:|---:|---|
| `vite` | `^7.1.7` | `7.3.6` | servidor de desenvolvimento e build do frontend |
| `express` | `^4.22.3` | `4.22.3` | API HTTP |
| `json-server` | `0.17.4` (dev) | `0.17.4` | servidor/router de recursos JSON |
| `mysql2` | `^3.24.6` | `3.24.6` | conexão MySQL |
| `better-sqlite3` | `^13.0.3` | `13.0.3` | persistência SQLite auxiliar |
| `multer` | `^2.5.0` | `2.5.0` | recebimento de uploads |
| `compression` | `^1.8.2` | `1.8.2` | compressão HTTP |
| `cors` | `^2.8.6` | `2.8.6` | middleware CORS |
| `body-parser` | `^1.20.8` | `1.20.8` | parsing de requisições |
| `lowdb` | `^1.0.0` | `1.0.0` | suporte de dados JSON legado |

`BackEnd/package.json` declara dependências adicionais de middleware, parsing, HTTP e utilitários. A lista declarada completa e as versões transitivas estão em `BackEnd/package.json` e `BackEnd/package-lock.json`.

## Dependências Python

Restrições de versão em `requirements-atletismo.txt`:

- `pandas>=2.2,<3`
- `odfpy>=1.4.1,<2`
- `mysql-connector-python>=8.0,<10`
- `requests>=2.32,<3`
- `defusedxml>=0.7.1,<1`

## Scripts de execução

| Comando | Finalidade |
|---|---|
| `npm run dev` | inicia a API e o Vite localmente |
| `npm run build` | build Vite conectado à API |
| `npm run build:public` | snapshot estático para publicação |
| `npm run test:public` | testa a geração do snapshot público |
| `npm test` | executa os testes Node.js de `BackEnd/` |
| `npm --prefix BackEnd start` | inicia apenas a API |
| `npm run mysql:setup` | configura conexão local do MySQL |
| `npm run admin:setup` | configura a conta administrativa |
| `npm --prefix BackEnd run associados:import` | importa associados para MySQL |
| `python -m unittest test_importar_associados test_importar_resultados` | testa os importadores Python da raiz |

## Build e implantação

`vercel.json` executa `npm ci && npm --prefix BackEnd ci`, depois `npm run build:public`, e publica `dist`. O snapshot consulta MySQL local durante o build; credenciais e configurações do banco devem permanecer fora do repositório.
