---
protocol_version: 1
debate_id: BUG-20261215-AAFI-r1
bug_id: BUG-20261215-AAFI
role: solver
solver_id: agente-2
engine: local
round: 1
status: ok
started_at: "2026-12-15T16:13:09-03:00"
finished_at: "2026-12-15T16:16:05-03:00"
---

## Estratégia de correção

CPF + código de uso único no e-mail validado deve ser o único método de acesso de associado à carteira. Criar sessão com método próprio (`cpf_email_code`), permitir somente esse método em `/carteira`, rejeitar `email_code` e desativar as rotas antigas de login e primeiro acesso. Revogar sessões `password` de associados na ativação; não aceitar até o TTL expirar, pois isso contraria o método aprovado.

Separar finalidade e método da sessão. A tabela atual pode receber uma coluna `purpose` e chave composta, mas isso amplia o conjunto de queries que precisam do filtro. Uma tabela própria para os códigos de carteira reduz o risco de omissão de filtro e mantém o fluxo genérico intacto, desde que a migração/limpeza dos códigos legados seja planejada. Revalidar CPF único, conta, e-mail validado e vínculo na confirmação transacional.

Também é necessário fechar a promoção de e-mail pendente por `/auth/verify` genérico para contas de associado, ou documentar um fluxo próprio de confirmação. Caso contrário, o caminho antigo de primeiro acesso será removido, mas o código genérico continuará podendo promover o e-mail. Preservar login/admin, CSRF, limites, cookie e sessão sem mudar permissões administrativas.

## Causa raiz proposta

O login da carteira foi implementado com BRA/senha; o OTP genérico cria sessão `email_code` que a carteira recusa. Primeiro acesso e OTP genérico compartilham a tabela por `email_hash` sem purpose; os códigos podem interferir, e o fluxo genérico pode verificar o e-mail pendente. Falta um fluxo associado ao CPF que tenha sessão e finalidade próprias.

## Teste

Não executei testes. Cobertura sintética:

- OTP genérico e OTP da carteira não podem se sobrescrever nem validar um ao outro.
- E-mail pending não é promovido por autenticação genérica de associado.
- CPF existente, duplicado, inexistente, sem conta ou sem endereço validado não é enumerável e não envia código indevido.
- Código de outro associado, propósito, conta, expirado, usado ou excedido não cria sessão.
- Sessões `password` legadas são revogadas/rejeitadas; `email_code` nunca acessa carteira; método novo acessa apenas `member_id` próprio.
- Login administrativo, reset, CSRF, origem, rate limit, cache e consulta CPF-only em produção continuam protegidos.
- Mudança de CPF/e-mail e reenvio concorrente não permitem consumir desafio obsoleto.

## Impacto sobre a spec

Adicionar adendo após decisão humana: fluxo CPF + código validado para carteira, propósito do OTP, política para e-mail pendente e invalidação das sessões antigas. Não tocar na spec original nem no adendo VPXS.

## Riscos e efeitos colaterais

- Sessões ativas de associados serão invalidadas no corte, exigindo novo login.
- Tabela própria é mais isolada, mas acrescenta tabela/limpeza; purpose na tabela atual é menor, porém exige atualizar todos os queries. Escolher uma alternativa e testá-la.
- Revalidar estado do e-mail e dados do associado na confirmação.
- Rate limit por CPF deve incluir IP e evitar revelar estado/cadastro.
- Manter código genérico de admin e novos códigos do associado separados; falha SMTP nunca concede sessão.
- Rever `/auth/member/password`, que aceita sessão `member` sem verificar `auth_method`.

## Evidências

- `carteira-api.js: 247-269`: `/auth/code` busca conta sem filtrar state e grava código por `email_hash`.
- `carteira-api.js: 271-333`: `/auth/verify` pode promover email pending e cria `email_code`.
- `carteira-api.js: 404-469`: verificação do primeiro acesso não valida purpose e emite sessão password.
- `carteira-api.js: 498-499`: troca de senha aceita sessão member sem checar método.
- `carteira-api.js: 556-560`: carteira atualmente aceita apenas password.
- `carteira-schema.sql`: não há propósito de código nem método `cpf_email_code`.

## Confiança

Alta para os fatos e a necessidade de corte das sessões antigas; média para a decisão entre tabela nova e coluna purpose e para a política de e-mail pendente.

## Crítica às demais propostas

**Agente-1:** a revogação imediata corrigida resolve a incompatibilidade com o fluxo aprovado; a proposta anterior de manter sessões até expiração deixaria a porta antiga acessível. O campo purpose precisa garantir isolamento em todas as consultas. O agente agora identificou a promoção genérica de e-mail pendente, ponto importante que faltava antes.

**Agente-3:** tabela própria evita filtros omitidos e sessões legadas são invalidadas, ambos pontos fortes. Ainda falta explicitar a promoção de e-mail pendente pelo `/auth/verify` e avaliar `/auth/member/password`, que aceita sessão de associado sem conferir o método. A tabela separada não elimina esse caminho.
