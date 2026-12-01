# Interpretação do sistema

> Escopo: documentação essencial baseada no código atual, nos testes e no histórico Git local.
> Não foram encontrados ADRs originais do projeto na busca realizada. As decisões abaixo são
> retrospectivas e inferidas; não devem ser tratadas como justificativas registradas pelos autores.

## Evidência e confiança

- O comportamento descrito como confirmado foi observado no código ou em testes citados.
- O histórico Git mostra a sequência de mudanças, mas não prova sozinho a motivação de cada decisão.
- A branch local `main` está 8 commits à frente de `origin/main`, sem commits remotos à frente no
  momento da análise. Os documentos devem ser comparados com o remoto antes de serem usados como
  especificação de uma versão publicada.

## Arqueologia Git e decisões retrospectivas

| Marco | Evidência | Interpretação retrospectiva |
|---|---|---|
| `55354cd` — 2026-11-15, autenticação de associados no MySQL | [associados-auth.js](../BackEnd/associados-auth.js), [server.js](../BackEnd/server.js) | O cadastro existente de associados foi escolhido como identidade de autenticação, em vez de manter contas e senhas independentes do domínio. |
| `90916b9` — 2026-11-17, banco e importadores de resultados | [01_criar_banco_relacionado.sql](../01_criar_banco_relacionado.sql), [04_importar_resultados.py](../04_importar_resultados.py) | A carga histórica foi modelada como ETL separado, com reconciliação e staging para não inventar atletas quando a correspondência é ambígua. |
| `3dd7374` — 2026-11-19, build público Vercel | [vite.config.js](../vite.config.js), [public-snapshot.js](../scripts/public-snapshot.js) | A publicação estática foi separada do runtime administrativo: dados permitidos são projetados durante o build e entregues como arquivos JSON. |
| `7486d9c` — 2026-11-23, upload de vídeos e restrição de acesso | [video-uploads.js](../BackEnd/video-uploads.js), [server.js](../BackEnd/server.js) | Mutações e mídia enviada passaram a depender de sessão autenticada e validação no servidor; os arquivos ficam fora do repositório. |
| `2f262a4` — 2026-11-28, gerenciamento de fotografias | [server.js](../BackEnd/server.js), [code-analysis.md](./code-analysis.md) | A galeria passou a admitir operações administrativas sobre registros, mantendo as imagens referenciadas pelo conteúdo. |
| `362b3b7` — 2026-11-30, notícias e mídias | Histórico Git local | Evolução contínua do conteúdo e da apresentação sobre a base de publicação já existente. |

### ADRs retrospectivos (inferidos)

#### R-ADR-01 — Usar associados existentes como identidade

- **Estado:** inferido do código e do commit `55354cd`; não há ADR original localizado.
- **Contexto:** havia um cadastro de associados e uma autenticação legada baseada em contas próprias.
- **Decisão observada:** conferir data de nascimento e BRA diretamente em `ABRAM_SC.Associados`;
  derivar `admin` de um BRA reservado e `member` dos demais registros.
- **Consequências:** não há sincronização automática após a importação da planilha; troca de senha
  e gerenciamento das contas legadas estão desativados. Data de nascimento e BRA não são segredos
  adequados para autenticação pública. O README recomenda não expor esse modelo à internet.
- **Evidência:** [associados-auth.js](../BackEnd/associados-auth.js),
  [associados-registration.js](../BackEnd/associados-registration.js),
  [README.md](../README.md).

#### R-ADR-02 — Publicar um snapshot estático filtrado

- **Estado:** inferido do código e do commit `3dd7374`; não há ADR original localizado.
- **Contexto:** hospedagem estática não deve depender de uma API de escrita ou expor as credenciais
  do MySQL.
- **Decisão observada:** no `build:public`, ler o conteúdo MySQL, selecionar campos públicos,
  filtrar notícias não publicáveis, copiar apenas vídeos enviados referenciados e emitir `dist`.
- **Consequências:** o site publicado é somente leitura; alterações de conteúdo exigem novo build e
  publicação. O build requer acesso ao MySQL local e aos arquivos de mídia. Uma notícia agendada
  também depende de uma nova publicação para aparecer quando a data chegar.
- **Evidência:** [vite.config.js](../vite.config.js),
  [public-snapshot.js](../scripts/public-snapshot.js), [README.md](../README.md).

#### R-ADR-03 — Manter o ETL de resultados fora do runtime do site

- **Estado:** inferido do código e do commit `90916b9`; não há ADR original localizado.
- **Contexto:** a página consulta rankings e históricos em uma API externa; o projeto também possui
  importadores e um modelo relacional local de resultados.
- **Decisão observada:** manter os importadores Python e o schema `atletismo_masters` como trilha
  separada. A interface pública continua consultando a API externa diretamente.
- **Consequências:** o ETL local não alimenta os painéis atuais. Reconciliação e staging não alteram
  automaticamente a experiência da página; mudanças no contrato externo podem afetar a interface e
  o importador de maneiras independentes.
- **Evidência:** [js/main.js](../js/main.js),
  [04_importar_resultados.py](../04_importar_resultados.py),
  [01_criar_banco_relacionado.sql](../01_criar_banco_relacionado.sql).

#### R-ADR-04 — Proteger mutações com sessão, origem e CSRF

- **Estado:** inferido do código atual; não há ADR original localizado.
- **Decisão observada:** exigir sessão autorizada e CSRF para mutações; restringir cadastro de
  associados a `admin`. A interface pública estática não executa mutações.
- **Consequências:** operações administrativas requerem o runtime da API e uma origem configurada;
  sessões em memória deixam de existir quando o processo reinicia.
- **Evidência:** [server.js](../BackEnd/server.js), [admin-auth.js](../js/admin-auth.js).

## Regras de negócio e estados observados

### Sessão e identidade

```text
ANÔNIMO --login válido--> MEMBER ou ADMIN
MEMBER/ADMIN --logout ou expiração--> ANÔNIMO
MEMBER/ADMIN --reinício do processo--> ANÔNIMO
```

- A validade observada da sessão é de oito horas; o mapa de sessões é mantido em memória.
- Login compara exatamente `D. NASC` e `BRA`; o papel vem do BRA armazenado, não do formulário.
- Login repetido com um membro já validado na mesma sessão retorna `409`.
- `POST /auth/password` e `/auth/users` e suas rotas de usuário respondem `410`; scripts SQLite
  antigos não representam o caminho ativo.

### Publicação de notícias

| Estado/dado | Regra observada |
|---|---|
| `published` | Visível no endpoint público e no snapshot, independentemente da data. |
| `scheduled` | Só é visível quando `publishedAt` é uma data ISO válida e menor ou igual ao dia do build/consulta. |
| Outros estados, inclusive rascunhos | Não entram no snapshot público nem na lista pública. |

Este é um modelo de visibilidade, não uma afirmação de que o sistema tenha transições automáticas
entre estados. O snapshot não se atualiza sozinho quando um agendamento vence.

### Competições

- `enrollmentStatus` aceita somente `open` ou `closed`.
- A interface classifica os registros por categoria e status; a API valida os valores antes de
  gravar. Não foi identificada inscrição de atletas em competições como operação do backend.

### Resultados históricos e pendências

```text
PENDENTE --decisão humana/importação reconciliada--> RESOLVIDO
PENDENTE --decisão humana--> IGNORADO
```

- Pendências retêm a identidade de origem e o motivo; candidatos ficam em registros separados.
- Correspondência ambígua, atleta sem identidade segura e composição de revezamento incompleta não
  criam atletas automaticamente.
- Novas execuções reaproveitam decisões resolvidas/ignoradas; a carga de resultados é transacional e
  usa `source_key` para idempotência.

### Mídia e build público

- Uploads de vídeo aceitam MP4, WebM ou MOV de até 50 MB; o arquivo fica em diretório local externo
  ao repositório e os metadados ficam no MySQL.
- O snapshot inclui somente vídeos enviados referenciados por registros e falha quando o arquivo
  referenciado não existe.
- A publicação estática só oferece leitura. O site com backend conectado continua sendo uma build
  distinta.

## Matriz de autorização observada

| Operação | Anônimo | Associado `member` | `admin` | Visitante do snapshot estático |
|---|---:|---:|---:|---:|
| Ler coleções públicas e notícias publicadas | Sim | Sim | Sim | Sim, pelos JSONs publicados |
| Consultar sessão | Sim (resposta anônima) | Sim | Sim | Não há sessão administrativa |
| Criar/editar/excluir conteúdo, onde a rota existe | Não | Sim, com sessão e CSRF | Sim, com sessão e CSRF | Não |
| Consultar `GET /admin/noticias` | Não | Sim, autenticado | Sim, autenticado | Não |
| Fazer upload de vídeo ou administrar fotos | Não | Sim, com sessão e CSRF | Sim, com sessão e CSRF | Não |
| Cadastrar associado (`POST /associados`) | Não | Não | Sim, com sessão e CSRF | Não |
| Gerenciar senha/contas nas rotas antigas | Não | Não (`410`) | Não (`410`) | Não |

O middleware protege mutações em geral; a matriz acima descreve somente rotas efetivamente
implementadas. A presença de controles na interface não substitui a autorização da API.

## Decisões confirmadas pelo usuário

Estas escolhas orientam trabalho futuro, mas não alteram a descrição do comportamento atual nem
foram implementadas nesta documentação:

1. **Publicação:** preferir build local e publicação de `dist` (fluxo descrito no README). O build
   remoto configurado em `vercel.json` ainda precisa ser alinhado com essa decisão; não foi alterado
   aqui.
2. **Resultados históricos:** manter `atletismo_masters` e o ETL independentes dos painéis web.
3. **Autenticação:** substituir DOB/BRA por credenciais individuais antes de exposição pública. A
   solução específica ainda precisa ser projetada.
4. **Permissões:** manter como baseline a política atual: `member` e `admin` podem operar as
   mutações de conteúdo existentes; apenas `admin` cadastra associados.

Permanecem como tarefas de manutenção a reconciliação dos testes de integração legados de contas
SQLite e a conferência da `main` local, que está 8 commits à frente de `origin/main`, antes de usar
esta documentação como contrato de release.
