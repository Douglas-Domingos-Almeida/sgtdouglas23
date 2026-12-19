---
protocol_version: 1
debate_id: BUG-20261215-AAFI-r2
bug_id: BUG-20261215-AAFI
role: solver
solver_id: agente-2
engine: local
round: 2
status: ok
started_at: "2026-12-15T16:16:06-03:00"
finished_at: "2026-12-15T16:20:28-03:00"
---

## Estratégia de correção

Recomendo **tabela separada** (`carteira_member_codes`), não purpose-column. A escolha é por blast radius:

- Purpose-column exige trocar a PK de `carteira_codes` de `email_hash` para `(email_hash, purpose)`. Isso altera a tabela usada pelo único login de admin (`/auth/verify`), com linhas vivas, e obriga um filtro de `purpose` em cada leitura, atualização e limpeza. Um filtro esquecido recria o bug.
- Tabela separada não toca no caminho admin. Ela é chaveada por `account_id` (um desafio ativo por conta), guarda o `email_hash` vinculado na emissão e revalida na confirmação que o e-mail registrado continua igual.

Plano final:

1. Criar `carteira_member_codes`; ampliar `carteira_sessions.auth_method` para incluir `cpf_email_code`, sem remover os valores antigos.
2. Criar endpoints próprios de solicitação e confirmação. A solicitação proposta recebe **CPF + BRA**, responde genericamente e envia código apenas se o associado único tiver e-mail validado. A confirmação verifica código + CPF e cria sessão `cpf_email_code` apenas após validação transacional. **Divergência:** exigir BRA contradiz o requisito confirmado pelo usuário; não deve ser levado à implementação.
3. Bloquear a emissão e o consumo de sessões de associado pelos caminhos antigos, desativando `/auth/member/login`, `/auth/member/first-access*` e `/auth/member/password`.
4. No corte, revogar sessões `password` e `email_code` de associados, sem conversão; preservar sessões administrativas. A carteira aceita somente `cpf_email_code`.
5. Manter a confirmação genérica de e-mail pendente, mas impedir que essa sessão acesse a carteira; o associado deve completar o novo fluxo CPF + OTP. Desativá-la por completo impediria validar novos e-mails cadastrados pelo admin sem estar relacionado ao acesso à carteira.
6. Manter `/consulta/cpf` local-only. Não usá-la como autenticação.

## Causa raiz proposta

O fluxo atual autentica por BRA/senha. Não há handler que prove CPF, conta e e-mail validado antes de emitir uma sessão específica da carteira. O armazenamento de códigos compartilhado não identifica sua finalidade; a tabela dedicada evita que desafios do fluxo genérico e do novo fluxo se sobrescrevam ou sejam aceitos cruzadamente.

## Teste

Não executei testes. Cobrir sinteticamente:

- **Contrato da nova API:** a proposta deste solver usou CPF + BRA, mas isso contradiz o requisito. O contrato correto é CPF apenas, sem BRA/e-mail; validação positiva não retorna dados da carteira; resposta genérica para cadastro inexistente, duplicado, sem conta ou sem e-mail validado.
- **Código:** emissão somente ao e-mail validado; código CSPRNG, vinculado à conta/e-mail atuais; expiração, tentativas, uso único, reenvio e concorrência.
- **Separação:** OTP genérico não acessa a nova tabela; OTP da carteira não é consumível por `/auth/verify`; troca de e-mail ou CPF invalida desafio obsoleto.
- **Sessão:** sessão `cpf_email_code` acessa somente o `member_id` próprio; `password` e `email_code` de membro são revogadas/rejeitadas; nada retorna antes da validação.
- **Rotas desativadas:** login, first-access e password de membro não emitem sessão nem alteram senha.
- **Admin:** confirmação de e-mail pendente continua funcionando sem conceder sessão de carteira; o fluxo admin com senha/código, CSRF, origem, rate-limit e reset permanece.
- **Produção:** `/consulta/cpf` continua recusada; outputs sensíveis têm `no-store` e nenhum dado/código/CPF aparece em logs.
- **Migração:** helper sintético distingue método/tabela; startup falha explicitamente sem migração; sessões de admin são preservadas.

## Impacto sobre a spec

Adicionar adendo somente após o veredito humano: CPF como identificador, OTP no e-mail validado, único método de acesso à carteira, invalidade dos métodos antigos, corte de sessões e separação da verificação de e-mail. Preservar spec original e adendo VPXS.

## Riscos e efeitos colaterais

- A solicitação de CPF deve ser distinta da consulta CPF-only, que retorna dados e continua local-only.
- Corte desloga associados uma vez e exige endpoint de saúde/checagem de schema antes de ativar o frontend.
- Tabela separada aumenta migração e limpeza, mas isola o caminho admin.
- Manter confirmação genérica de e-mail pending não deve equivaler a autenticar ou dar acesso à carteira.
- O browser pode ter sessão/cookie antiga; a API deve rejeitar sessões antigas, independentemente do estado visual do frontend.

## Evidências

- `BackEnd/carteira-api.js`: `/auth/code` e `/auth/verify` compartilham `carteira_codes`; `/carteira` aceita somente `password`; login e primeiro acesso de associado são por BRA.
- `BackEnd/carteira-schema.sql`: `carteira_codes` tem chave `email_hash`; enum de sessão atual não tem `cpf_email_code`.
- `js/carteira.js`: UI e restauração aceitam o método antigo.
- `BackEnd/scripts/carteira-sintetica.js`: helper indexa códigos pelo e-mail e precisa distinguir o novo fluxo.
- `debate/problema.md`: apenas CPF + OTP validado foi aprovado; dados e endpoints existentes não devem vazar.

## Confiança

Alta na separação da tabela e no corte de sessões; média no fluxo operacional de novos e-mails e na migração, ainda não testados.

## Crítica às demais propostas

**Agente-1:** a tabela dedicada é um ponto forte; concordo com preservar a promoção pending, desde que a sessão genérica nunca acesse a carteira. A proposta não foi explícita sobre a solicitação conter só CPF nem sobre negar campos extras.

**Agente-3:** a tabela dedicada e a rejeição imediata dos métodos antigos estão corretas. Discordo de exigir remoção de todas as sessões member em escopo amplo sem limitar `auth_method`; a migração deve selecionar apenas os métodos antigos de associado. A política para pending deve manter a confirmação de posse, sem conferir acesso à carteira.
