---
protocol_version: 1
debate_id: BUG-20261215-AAFI-r1
bug_id: BUG-20261215-AAFI
role: solver
solver_id: agente-3
engine: local
round: 1
status: ok
started_at: "2026-12-15T16:13:09-03:00"
finished_at: "2026-12-15T16:16:05-03:00"
---

## Estratégia de correção

Adotar um fluxo de associado separado, com códigos numa tabela própria, por exemplo `carteira_member_codes`, indexada pela conta. Vincular cada desafio à conta e ao e-mail então validado; revalidar CPF único, conta, e-mail e vínculo na confirmação, consumindo o código e criando a sessão na mesma transação.

Adicionar método de sessão próprio, como `member_cpf_code`; a carteira deve aceitá-lo e não inferir autorização do CPF enviado pelo cliente. Desativar a emissão e o uso dos fluxos antigos de associado. Na ativação, invalidar sessões existentes de contas member, sem convertê-las; preservar sessões administrativas. Manter a consulta CPF-only bloqueada em produção.

Fazer migração aditiva e coordenada: criar tabela de desafios, ampliar o enum de sessão e implantar rotas compatíveis. Desafios antigos permanecem onde estão e expiram. Rollback deve desativar o fluxo novo sem reabrir automaticamente os endpoints antigos.

## Causa raiz proposta

O caminho atual autentica associados por BRA e senha; a confirmação genérica por e-mail cria `email_code`, que a rota da carteira recusa. Falta um fluxo que vincule CPF, conta, e-mail validado, código de uso único e autorização da carteira. A tabela atual de códigos tem chave apenas por `email_hash`, compartilhada pelo fluxo genérico e pelo primeiro acesso antigo.

## Teste

Não executei testes. Cobertura sintética:

- Migração preserva dados duráveis, invalida sessões de associado e mantém sessões administrativas.
- CPF inexistente, duplicado, sem conta ou sem e-mail validado recebe resposta genérica e não envia código.
- Emissões simultâneas genérica e de carteira não sobrescrevem nem validam uma à outra.
- Código errado, expirado, reutilizado, de outra conta ou emitido antes da mudança de e-mail não cria sessão.
- Confirmação válida cria somente sessão `member_cpf_code`; carteira não devolve dados antes.
- Sessões legadas `password` e `email_code` não autorizam carteira; admin, CSRF, limites, `no-store` e CPF-only em produção continuam protegidos.

## Impacto sobre a spec

Novo adendo, sujeito à decisão humana, sem alterar spec original nem o adendo VPXS. A consulta CPF-only continua proibida em produção.

## Riscos e efeitos colaterais

Invalidar sessões de associados exige novo acesso após a ativação, mas evita que sessão antiga sobreviva à troca do método. Não converter sessões: isso concederia autorização sem nova confirmação. Preservar admins evita logout administrativo desnecessário.

A tabela separada reduz interferência com o fluxo legado, mas requer limpeza de desafios expirados e testes de migração. Em rollback, manter o sistema fechado a associados até decisão explícita; reativar login antigo não deve ser automático.

## Evidências

- `BackEnd/carteira-schema.sql:22-40`: códigos por `email_hash`; enum de sessão `email_code` e `password`.
- `BackEnd/carteira-api.js:260-322, 392-458`: fluxo genérico e first access compartilham códigos por `email_hash`.
- `BackEnd/carteira-api.js:558-575`: carteira aceita somente password e consulta por `member_id` de sessão.
- `BackEnd/carteira-server.js:44-45`: startup não valida compatibilidade semântica da migração.
- `debate/problema.md`: restrições de CPF-only, sessões existentes e autorização.

## Confiança

Alta para a causa raiz e a colisão de códigos; média para migração e rollback.

## Crítica às demais propostas

**Agente-1:** separar propósito na tabela existente pode ser correto, mas aumenta o risco de um filtro faltar em consulta ou atualização. Uma tabela dedicada reduz esse blast radius. Concordo com a revogação de sessões `password` no corte e com a atenção à promoção de e-mail pendente.

**Agente-2:** purpose + chave composta é viável e manter `email_code` fora da carteira está correto. A proposta inicial de manter sessões `password` até expirar contradiz a mudança de método; sua revisão posterior corrigiu isso. A tabela própria é mais isolada, embora tenha custo de manutenção. A proposta também detecta corretamente a promoção de e-mail pendente, que deve ser tratada separadamente.
