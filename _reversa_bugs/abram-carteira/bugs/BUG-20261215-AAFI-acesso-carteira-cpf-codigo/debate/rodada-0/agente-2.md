---
protocol_version: 1
debate_id: BUG-20261215-AAFI-r0
bug_id: BUG-20261215-AAFI
role: solver
solver_id: agente-2
engine: local
round: 0
status: ok
started_at: "2026-12-15T16:05:00-03:00"
finished_at: "2026-12-15T16:13:08-03:00"
---

## Estratégia de correção

Recomendo separar explicitamente tanto o **tipo do código** quanto o **método da sessão**:

- Na migração, adicionar `purpose` a `carteira_codes`, com valores `generic` e `member_cpf`, default `generic`; trocar a chave primária para `(email_hash, purpose)`. Assim, OTP genéricos e os de acesso por CPF não se sobrescrevem. Os códigos existentes permanecem genéricos.
- Ampliar o enum `carteira_sessions.auth_method` com `cpf_email_code`, sem remover `email_code` ou `password`.
- No novo fluxo, localizar um único cadastro pelo CPF normalizado e exigir conta de associado existente, e-mail em estado `verified` e código vinculado à mesma conta. Não criar conta nem confirmar e-mail pendente nesse fluxo.
- Emitir respostas indistinguíveis para CPF válido sem cadastro, duplicado ou sem e-mail validado; limitar tentativas por CPF protegido por HMAC e por IP. Código com expiração, limite de tentativas e uso único devem ser aplicados atomicamente.
- `/carteira` deve aceitar `cpf_email_code` e, durante a validade restante, sessões legadas `password`; continuar rejeitando `email_code`. Não revogar em massa sessões existentes: elas expiram pelo TTL atual de oito horas.
- Desativar a emissão por `/auth/member/first-access`, `/first-access/verify` e `/login`, sem alterar o fluxo genérico `/auth/code` e `/auth/verify` usado pelo admin. Preservar role, senha administrativa, CSRF e endpoints de administração. O reset administrativo continua revogando sessões e códigos da conta.
- Manter `/consulta/cpf` como consulta local separada, sem usá-la para autenticar ou exibir a carteira em produção.

## Causa raiz proposta

O backend implementa BRA e senha para acesso recorrente, e BRA + CPF parcial + OTP para primeiro acesso. Já o OTP genérico cria sessões `email_code`, explicitamente recusadas por `/carteira`. Além disso, `carteira_codes` tem chave primária somente por `email_hash`, sem distinção entre propósitos. Portanto, CPF + OTP validado não é apenas uma troca de formulário: falta um caminho de autenticação associado, separado dos códigos genéricos e autorizado pela carteira.

## Teste

Não executei testes. A cobertura a acrescentar ou adaptar deve verificar:

- CPF existente com e-mail validado recebe OTP; CPF inexistente, duplicado, sem conta ou sem e-mail validado recebe a mesma resposta e não envia e-mail.
- CPF correto com código errado, expirado, reutilizado ou de outro propósito/conta não cria sessão; cinco tentativas bloqueiam o código.
- Código válido cria sessão `cpf_email_code` apenas para o associado correspondente; nenhum dado da carteira sai antes da confirmação.
- Sessão genérica `email_code` continua sem acesso à carteira; sessões antigas `password` funcionam apenas até expirar.
- Rotas antigas de acesso de associado não emitem novas sessões; login administrativo, CSRF, origem, logout, `no-store` e bloqueio CPF-only em produção preservados.
- A consulta local por CPF continua dependendo da configuração local e não autoriza acesso à carteira em produção.

Atualizar o helper sintético para distinguir propósito dos códigos e métodos das sessões; os testes de integração MySQL devem validar também a migração e os caminhos concorrentes de consumo/reenvio.

## Impacto sobre a spec

- `_reversa_sdd/specs/autenticacao-e-associados/spec.md` descreve BRA + senha como baseline. Essa seção fica desatualizada e precisa de decisão humana, porque o bug está marcado como `spec-gap`. A decisão não cabe à correção automática.
- O adendo `bug-BUG-20261211-VPXS-v001.md` continua valendo: `/consulta/cpf` segue restrito a testes locais. O novo fluxo não usa esse caminho e não o libera em produção.
- O bug deve ganhar `spec_verdict` e um adendo novo; a spec original não deve ser alterada.
- A nova sessão `member_code` precisa aparecer no contrato de `/auth/session` e em `js/carteira.js`, que hoje só aceita `password`.

## Riscos e efeitos colaterais

- **Enum no banco**: ampliar `auth_method` para incluir `member_code`. Acrescentar uma checagem de startup evita uma API que sobe com schema antigo.
- **Não reutilizar `email_code` no gate**: aceitar essa sessão em `/carteira` liberaria sessões já existentes para membros e criaria um caminho sem CPF.
- **Mesmo e-mail em mais de uma conta**: a busca por CPF deve partir da conta e não de e-mail informado pelo cliente.
- **CPF duplicado**: responder genericamente e não enviar código; duplicatas precisam de correção administrativa para permitir acesso.
- **Custo da busca**: a consulta normalizada não usa índice; aceitável para o volume atual, mas pode exigir CPF normalizado se a tabela crescer.
- A hipótese sobre tentativas de código e o impacto operacional da migração precisam ser confirmados durante a implementação.

## Evidências

- `BackEnd/carteira-api.js`: `/carteira` aceita apenas `password`; `/auth/verify` emite `email_code`; primeiro acesso e login usam BRA.
- `BackEnd/carteira-schema.sql`: chave de `carteira_codes` somente por `email_hash`; enum de sessão com `email_code` e `password`.
- `BackEnd/carteira-server.js`: CPF-only explicitamente recusado em produção.
- `BackEnd/scripts/carteira-sintetica.js` e testes de carteira mostram que o helper usa e-mail como única chave dos códigos.
- Arquivos do bug e evidência da interface local, sem submissão de dados.

## Confiança

Alta para a causa raiz e a necessidade de método de sessão separado; média para detalhes de implantação e migração do banco.

## Crítica às demais propostas

Ainda não há outras propostas no snapshot.
