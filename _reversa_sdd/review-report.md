# Revisão cruzada e confiança final

## Escopo

Revisados em conjunto: análise dos oito módulos, specs SDD, interpretação, C4/ERD, OpenAPI,
histórias de usuário, Spec Impact Matrix e Code/Spec Matrix. A documentação descreve o código
observado e separa comportamento confirmado de intenção futura.

## Resultado da revisão

### Coerência confirmada

- As três fronteiras de dados permanecem distintas em todas as specs: conteúdo `uca`, identidade
  `ABRAM_SC` e resultados/importação `atletismo_masters`.
- O middleware comum de sessão/CSRF é tratado como contrato transversal; cadastro de associado é
  a única operação descrita como exclusiva de `admin`.
- O snapshot é descrito como somente leitura e filtrado, sem misturar arquivos estáticos com o
  runtime administrativo.
- Fotos deixam explícito que `distance` e `competition` são opcionais na API, mas aparecem juntos;
  os formulários de nova foto são mais restritivos.
- Depoimentos deixam explícito que a validação do servidor é mais fraca que a UI e que comentários
  não são persistidos.
- Interface de resultados e ETL estão documentados como consumidores independentes da API externa.

### Ressalvas que permanecem

1. **`PUT /noticias/{id}`:** a rota CRUD genérica permite substituição sem a validação específica
   usada por `PATCH`. O OpenAPI documenta isso como comportamento observado e não recomendado.
2. **Depoimentos:** a API genérica aceita objetos sem aplicar as regras de domínio da UI. A spec não
   promete validação de servidor que não foi encontrada.
3. **Build/publicação:** README descreve build local e publicação de `dist`; `vercel.json` configura
   também build remoto. Build remoto precisa alcançar MySQL e uploads. `MysqlStore.initialize()`
   pode criar tabelas e importar JSON legado; por isso, o build real não foi executado.
4. **Testes:** quatro testes focados de autenticação/associados e quatro testes públicos passaram
   anteriormente. Testes de integração de contas SQLite ainda refletem rotas desativadas. Testes
   Python não foram executados porque `pandas` e `mysql.connector` não estão instalados.
5. **Histórico Git:** `main` local está 8 commits à frente de `origin/main`; confirmar o conteúdo
   pretendido antes de tratar a documentação como especificação da versão publicada.
6. **Nível de documentação:** `.reversa/state.json` registra `essencial`, conforme a escolha do
   usuário; `.reversa/config.toml` ainda contém `completo` no campo de análise. O arquivo de
   configuração é gerenciado pelo instalador e não foi alterado; o escopo produzido segue o estado
   persistido.
7. **ADRs:** nenhum ADR original foi encontrado na busca; decisões retrospectivas estão rotuladas
   como inferidas, sem atribuir motivação original.

## Confiança por módulo

| Módulo | Confiança | Base e limite |
|---|---|---|
| Notícias | Alta | Código, testes do servidor e snapshot; sincronização com fontes Markdown não identificada. |
| Competições | Alta | Código, validação e testes de API/carrossel; sem execução da suíte completa nesta fase. |
| Depoimentos | Alta para comportamento observado | Código e testes; regras de domínio não são validadas no backend. |
| Vídeos | Alta | Validação, transação, upload, entrega de arquivo e testes focados. |
| Fotos | Alta | CRUD, validação e testes focados; fotos compartilham arquivo de teste de mídia. |
| Autenticação e associados | Alta para caminho atual | Código e testes unitários focados; parte da integração legada está obsoleta. |
| Resultados históricos e importação | Média-alta | SQL, lógica e testes existentes; execução bloqueada por dependências ausentes e sem API/banco real. |
| Build e publicação pública | Alta para exportador; média para deploy real | Código e quatro testes públicos; build/deploy remoto não executado por depender de banco e arquivos. |

**Confiança global:** alta para descrever o comportamento implementado; média para operação remota,
integração externa e fluxos que não puderam ser executados nesta sessão.

## Validações executadas

- `state.json` parseado com sucesso e fase atual conferida.
- Links locais dos Markdown gerados resolvem para arquivos existentes.
- OpenAPI YAML parseado; 19 caminhos e referências internas/parâmetros conferidos.
- Testes públicos e testes unitários focados citados acima foram executados na etapa anterior; não
  foram repetidos porque esta etapa alterou somente documentação.

## Decisões confirmadas pelo responsável

- **Deploy:** preferir build local e publicação de `dist`, conforme README. A configuração de build
  remoto em `vercel.json` ainda requer alinhamento operacional; ela não foi alterada nesta tarefa.
- **Resultados históricos:** manter ETL e schema `atletismo_masters` independentes dos painéis web.
- **Autenticação:** substituir DOB/BRA por credenciais individuais antes de qualquer exposição
  pública; mecanismo e migração continuam sem especificação.
- **Permissões:** manter a política atual como baseline: associados `member` e `admin` podem operar
  as mutações existentes; apenas `admin` cadastra associados.

As specs descrevem o sistema atual. As decisões acima ficam registradas como direção futura, não
como funcionalidades já implementadas.
