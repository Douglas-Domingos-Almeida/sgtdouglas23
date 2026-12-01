# Spec Impact Matrix

Mapa de rastreabilidade para orientar a geração e a manutenção das specs por módulo. A confiança
reflete a evidência do comportamento atual, não a intenção histórica.

| Mudança/requisito | Módulos impactados | Contratos e dados afetados | Verificação necessária | Confiança |
|---|---|---|---|---|
| Alterar campos ou tabelas de conteúdo | Notícias, competições, depoimentos, vídeos, fotos, build público | `MysqlStore`, APIs CRUD, `extra_json`, projeções de `public-snapshot.js` | Testes de API/armazenamento e `npm run test:public`; conferir migração de schema | Alta |
| Alterar estado/data de publicação | Notícias, build público | `status`, `publishedAt`, `isVisibleNews`, snapshot e republish | Testar publicado, agendado futuro/passado, data inválida e snapshot | Alta |
| Alterar autenticação, papéis ou sessões | Autenticação e associados, todos os CRUDs, UI administrativa | `ABRAM_SC.Associados`, `/auth/*`, cookie, origem, CSRF, papel | Testar login, logout, expiração/reinício, CSRF, origem, `401/403/409/410` | Alta |
| Alterar cadastro de associado ou formato da planilha | Autenticação e associados, importadores | `linha_planilha`, `BRA`, `Nome`, `D. NASC`, `UF`; dois destinos MySQL distintos | Testar importadores separadamente; verificar duplicidade, transação e dados pessoais | Alta |
| Alterar URL ou local de vídeo | Vídeos, build público, operação/deploy | API `/videos`, `/videos/upload`, diretório externo, `video-files/` em `dist` | Testar tipo, cabeçalho, limite, arquivo ausente, nome com Unicode e cópia no build | Alta |
| Alterar campos ou regras da galeria | Fotos, build público | `/fotos`, colunas MySQL e `extra_json`, whitelist do snapshot | Testar leitura/gravação, edição que preserva campos e projeção pública | Alta |
| Alterar estado de inscrições | Competições | `enrollmentStatus`: `open` ou `closed`, filtros da UI | Testar valores aceitos/rejeitados e apresentação de cada status | Alta |
| Alterar contrato da API externa | Resultados históricos na UI e importador Python | Cliente `js/main.js` e coletor `04_importar_resultados.py`, em trilhas distintas | Testar ambos contra fixture/contrato; conferir limite de 1.000, filtros e retries | Alta |
| Alterar reconciliação de atletas ou revezamentos | Importação histórica | Aliases, homônimos, candidatos, `stg_resultados_pendentes`, `equipe_composicao` | Testar casos ambíguos, sem BRA, quatro integrantes, idempotência e rollback | Alta |
| Alterar schema relacional de resultados | Importação histórica | FKs, índices, triggers, view, migração 3FN | Backup e migração revisada; conferir integridade e compatibilidade dos scripts | Alta |
| Alterar campos públicos ou implantação | Build e publicação pública, módulos com dados projetados | `fields` em `public-snapshot.js`, `vite.config.js`, Vercel e `dist` | Validar ausência de campos privados, arquivos referenciados, acesso do ambiente de build ao MySQL/uploads e instrução de redeploy | Alta |
| Alterar origem, cookie ou configuração de API | Autenticação, frontend, build e deploy | CORS/origin allowlist, cookie `Secure`, URL usada pelo cliente | Testar dev/prod e origem não autorizada; não expor segredo no frontend | Média |

## Regras de propagação

1. Uma mudança em campos de conteúdo só está completa quando persistência, validação/API, UI,
   snapshot público e testes aplicáveis permanecem alinhados.
2. A whitelist do snapshot é um contrato separado do registro MySQL. Adicionar um campo ao banco
   não o publica automaticamente; adicioná-lo ao snapshot também o torna público.
3. As integrações com a API de atletismo são dois consumidores independentes. Alterar um não atualiza
   automaticamente o outro.
4. Mudanças no modelo histórico devem considerar as FKs e triggers do SQL e as decisões de staging
   do importador; uma atualização de tabela isolada não basta.
5. Mudanças de autenticação têm impacto transversal em toda mutação, não apenas no formulário de
   login. Verificar sempre a autorização no servidor.
6. Mudanças de arquivo de mídia precisam preservar o caminho entre metadados, armazenamento local,
   cópia para `dist` e URL pública.

## Decisões de direção confirmadas pelo usuário

- **Deploy:** build local e publicação de `dist`. Alinhar `vercel.json` em trabalho operacional
  futuro; um build remoto teria de acessar MySQL/uploads e `MysqlStore.initialize()` pode migrar
  JSON legado.
- **Resultados:** manter o ETL e `atletismo_masters` independentes dos painéis web.
- **Autenticação:** substituir DOB/BRA por credenciais individuais antes de qualquer exposição
  pública; o mecanismo e a migração ainda não foram especificados.
- **Permissões:** manter a política atual como baseline; `member` continua podendo executar as
  mutações existentes, e `admin` também pode cadastrar associados.

Essas decisões são direção futura, não comportamento já implementado. Não há escopo suficiente para
especificar um novo mecanismo de autenticação ou migração de dados sem uma decisão de desenho.
