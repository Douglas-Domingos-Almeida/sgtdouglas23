---
protocol_version: 1
debate_id: BUG-20261215-AAFI-r0
bug_id: BUG-20261215-AAFI
role: solver
solver_id: agente-3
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

Não executei testes, conforme solicitado. A cobertura a acrescentar ou adaptar deve verificar:

- CPF existente com e-mail validado recebe OTP; CPF inexistente, duplicado, sem conta ou sem e-mail validado recebe a mesma resposta e não envia e-mail.
- CPF correto com código errado, expirado, reutilizado ou de outro propósito/conta não cria sessão; cinco tentativas bloqueiam o código.
- Código válido cria sessão `cpf_email_code` apenas para o associado correspondente; nenhum dado da carteira sai antes da confirmação.
- Sessão genérica `email_code` continua sem acesso à carteira; sessões antigas `password` são rejeitadas após a migração.
- Rotas antigas de acesso de associado não emitem novas sessões; login administrativo, CSRF, origem, logout, `no-store` e bloqueio CPF-only em produção preservados.
- A consulta local por CPF continua dependendo da configuração local e não autoriza acesso à carteira em produção.

Atualizar o helper sintético para distinguir propósito dos códigos e métodos das sessões; os testes de integração MySQL devem validar a migração e os caminhos concorrentes de consumo/reenvio.

## Impacto sobre a spec

O bug está marcado como `spec-gap`; o fluxo novo precisa de adendo após decisão humana. O adendo VPXS continua valendo: consulta `/consulta/cpf` somente em testes locais. Não alterar a spec original.

## Riscos e efeitos colaterais

- A migração precisa preservar registros existentes e ser coordenada com a implantação. Usar `generic` como default mantém códigos existentes no propósito correto.
- Sessões `password` ainda válidas podem acessar a carteira até expirar; sessões `email_code` nunca devem ganhar esse acesso. Isso evita logout em massa sem permitir novas autenticações pelo caminho antigo.
- CPF duplicado, e-mail pendente ou alteração de CPF entre emissão e confirmação podem causar associação incorreta se conta/vínculo não forem revalidados no consumo do código.
- O helper sintético indexa códigos apenas pelo hash do e-mail e deduz o método da sessão pelo SQL; precisa ser atualizado para o novo desenho.
- O reset administrativo deve invalidar os códigos de ambos os propósitos e atualizar sua mensagem.

## Evidências

- `BackEnd/carteira-api.js`: `/carteira` aceita somente `password`; `/auth/verify` emite `email_code`; o primeiro acesso e o login de associado usam BRA.
- `BackEnd/carteira-schema.sql`: enum de sessão atual e código indexado só por e-mail.
- `BackEnd/carteira-server.js`: CPF-only é recusado em produção.
- `BackEnd/scripts/carteira-sintetica.js`: helper indexa códigos por `email_hash` e deduz método da sessão.
- Testes em `BackEnd/test/carteira-local.test.js` e `carteira-integracao.test.js` cobrem fluxos atuais, mas não CPF + OTP de associado.
- Evidências do bug: nenhum dado pessoal foi enviado ou registrado.

## Confiança

Alta para o diagnóstico e a necessidade de método de sessão distinto; média-alta para detalhes da migração, que devem ser verificados com o banco usado no deploy.

## Crítica às demais propostas

Ainda não há outras propostas no snapshot.
