---
protocol_version: 1
debate_id: BUG-20261215-AAFI-r2
bug_id: BUG-20261215-AAFI
role: solver
solver_id: agente-3
engine: local
round: 2
status: ok
started_at: "2026-12-15T16:16:06-03:00"
finished_at: "2026-12-15T16:20:28-03:00"
---

## Estratégia de correção

Escolho **tabela dedicada** (`carteira_member_codes`) para o desafio CPF + código; isso deixa o fluxo genérico e a base admin intocados, evitando que filtros `purpose` omitidos misturem códigos. Vincular o desafio ao `account_id`, hash do e-mail validado usado no envio, tentativas e expiração; confirmação transacional revalida CPF único, conta e endereço atual, consome o desafio e cria `cpf_email_code`.

No corte, rejeitar novas sessões dos endpoints antigos e revogar somente sessões de associados com métodos `password` ou `email_code`. Preservar sessões administrativas. A carteira aceita exclusivamente `cpf_email_code`; não há janela de 8 horas e nenhuma conversão de sessão antiga. Desativar a troca de senha do associado (`/auth/member/password`), pois senha individual deixa de ser método de acesso. Não apagar hashes nem contas por esta mudança.

Preservar `/auth/verify` como confirmação de posse de e-mail pendente, se esse for o processo cadastral existente. Isso não acessa a carteira: sessão `email_code` continua rejeitada e, depois da confirmação, ainda é obrigatório solicitar código informando CPF. Assim, não muda o cadastro administrativo fora do necessário.

## Causa raiz proposta

O backend só autoriza a carteira com `password`, emitido pelo caminho BRA/senha ou first-access. O fluxo genérico emite `email_code`, rejeitado pela carteira, e os códigos são compartilhados por `email_hash` sem propósito. Falta a autenticação específica CPF + código validado para a carteira.

## Teste

Não executado. Sugiro testes sintéticos para:

- CPF válido e e-mail verified: desafio enviado e sessão própria; nenhum dado antes da confirmação.
- CPF inválido/inexistente/duplicado, conta ou e-mail ausente/pending: resposta igual, sem envio ou enumeração.
- Código genérico não valida o novo desafio; código de carteira não autentica via `/auth/verify`; reenvio não apaga tentativas; expiração, uso único, concorrência e troca de e-mail.
- `GET /carteira` aceita apenas `cpf_email_code`; sessão password/email_code e session de outro associado não retornam dados.
- Endpoints antigos de login/first-access/password não criam sessão; reset invalida desafio novo; admin e confirmação de e-mail pending mantêm comportamento sem acesso à carteira.
- Migração recusa startup sem schema novo e preserva sessões administrativas.
- CPF-only segue fail-closed em produção; logs sem CPF/código; CORS/origin, CSRF, cookie e cache.

## Impacto sobre a spec

Spec gap. Adendo novo deve dizer que CPF + OTP em endereço validado é o acesso da carteira, que e-mail pending pode ser confirmado separadamente mas não dá acesso, e que os métodos antigos são encerrados. Não editar spec original nem VPXS.

## Riscos e efeitos colaterais

O corte revoga sessões de membro existentes e requer novo login. Tabela própria e enum são mudanças de schema que precisam ser implantadas antes do código de login; startup deve verificar a tabela/enum. Rollback não pode religar automaticamente BRA/senha. Sessões e admin não devem ser deletados em massa; corte por role e método.

## Evidências

- `BackEnd/carteira-schema.sql:22-40`: chave de código atual somente por email_hash e enum sem método novo.
- `BackEnd/carteira-api.js:247-333`: código genérico/verify; `379-499`: acesso membro antigo e troca de senha; `556-560`: carteira exige `password`.
- `BackEnd/carteira-server.js:44-45`: startup atual apenas checa existência de colunas.
- `js/carteira.js:271, 309-359`: restauração e forms atuais.
- Bug e cápsulas: `BUG-20261215-AAFI`, `evidence/reproduction.md`, `evidence/diagnosis.md`.

## Confiança

Alta na estratégia de isolamento, no método da sessão e no corte imediato; média na migração e compatibilidade de operação.

## Crítica às demais propostas

**Agente-1:** concordo com tabela dedicada, revogação de sessões `password` e desativação de `/auth/member/password`. A distinção de e-mail verified/pending precisa ser explícita no teste; preservar `/auth/verify` é aceitável apenas com sessão genérica sem acesso à carteira.

**Agente-2:** concordo com exigir somente CPF na solicitação e revogar métodos antigos. Discordo de bloquear a promoção genérica de e-mail pending: isso parece extrapolar o fluxo da carteira e quebrar confirmação cadastral. Manter o processo separado é suficiente se `/carteira` aceita somente `cpf_email_code`.
