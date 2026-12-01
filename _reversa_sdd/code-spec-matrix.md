# Code/Spec Matrix

| Spec | Código principal | Testes/evidência | Cobertura/observações |
|---|---|---|---|
| [Notícias](./specs/noticias/spec.md) | `js/news.js`, `BackEnd/server.js`, `BackEnd/public-news.js`, `scripts/public-snapshot.js` | `BackEnd/test/server.test.js`, `scripts/public-snapshot.test.js` | Persistência, validação, publicação e projeção descritas; Markdown legado e `PUT` genérico são lacunas. |
| [Competições](./specs/competicoes/spec.md) | `js/competitions.js`, `BackEnd/server.js`, `BackEnd/mysql-store.js` | `BackEnd/test/server.test.js`, `scripts/competition-carousel.test.js` | API e estado do carrossel cobertos. |
| [Depoimentos](./specs/depoimentos/spec.md) | `js/main.js`, `BackEnd/server.js`, `BackEnd/mysql-store.js` | `BackEnd/test/server.test.js`, `scripts/public-snapshot.test.js` | Comentários são locais; API genérica não replica validação da UI. |
| [Vídeos](./specs/videos/spec.md) | `js/main.js`, `js/video-slider-data.js`, `BackEnd/video-validation.js`, `BackEnd/video-uploads.js`, `BackEnd/server.js` | `BackEnd/test/video.test.js` | Validação, autorização, transação, entrega e snapshot cobertos. |
| [Fotos](./specs/fotos/spec.md) | `js/main.js`, `BackEnd/image-storage.js`, `BackEnd/server.js`, `scripts/public-snapshot.js` | `BackEnd/test/video.test.js`, `scripts/public-snapshot.test.js` | API e projeção cobertas; campos extras usam `extra_json`. |
| [Autenticação e associados](./specs/autenticacao-e-associados/spec.md) | `js/admin-auth.js`, `BackEnd/associados-auth.js`, `BackEnd/associados-registration.js`, `BackEnd/server.js` | `BackEnd/test/associados-auth.test.js`, `BackEnd/test/associados-registration.test.js`, `BackEnd/test/server.test.js` | Unitários focados passaram; integração contém expectativas SQLite obsoletas. |
| [Resultados históricos e importação](./specs/resultados-historicos-e-importacao/spec.md) | `js/main.js`, `atletismo_importacao.py`, `03_importar_associados.py`, `04_importar_resultados.py`, `01_criar_banco_relacionado.sql` | `test_importar_associados.py`, `test_importar_resultados.py` | Python não executado: `pandas` e `mysql.connector` ausentes; UI e ETL são trilhas distintas. |
| [Build e publicação pública](./specs/build-e-publicacao-publica/spec.md) | `vite.config.js`, `scripts/public-snapshot.js`, `js/admin-auth.js`, `vercel.json` | `scripts/public-snapshot.test.js` | 4 testes passaram; build real não executado por depender de MySQL/uploads e poder inicializar/migrar dados. |

## Contratos transversais

- Sessão/CSRF: [server.js](../BackEnd/server.js) e [admin-auth.js](../js/admin-auth.js) afetam toda
  escrita administrativa.
- Snapshot: a whitelist em [public-snapshot.js](../scripts/public-snapshot.js) é contrato separado
  da entidade MySQL e determina o que se torna público.
- Persistência: [mysql-store.js](../BackEnd/mysql-store.js) usa colunas e `extra_json`; mudança de
  esquema exige avaliar leitura, escrita e importação legada.
- Resultados: o navegador e os importadores consomem a API externa sem integração por backend
  próprio entre si.
