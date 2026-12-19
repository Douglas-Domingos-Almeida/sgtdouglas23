---
protocol_version: 1
debate_id: BUG-20261215-AAFI-r2
bug_id: BUG-20261215-AAFI
role: solver
solver_id: agente-1
engine: local
round: 2
status: ok
started_at: "2026-12-15T16:16:06-03:00"
finished_at: "2026-12-15T16:20:28-03:00"
---

## Estratégia de correção

Escolho **tabela dedicada** para desafios da carteira. Ela evita alterar as queries do OTP genérico e exigir filtros `purpose` em cada leitura, atualização e limpeza; em contrapartida, exige novas queries de emissão, consumo, expiração e reset, além de migração e testes próprios.

Criar sessão de método exclusivo para CPF + código, aceita pela carteira somente para o `member_id` da sessão. Vincular o desafio à conta e ao e-mail então verificado; revalidar CPF único, vínculo e e-mail na confirmação, consumindo-o atomicamente.

No corte coordenado, encerrar processos antigos, desativar primeiro acesso, login e troca de senha de associado e revogar imediatamente sessões `password` de membros. Sessões `email_code` genéricas continuam sem acesso à carteira; sessões administrativas são preservadas. Não converter sessões antigas.

**E-mail pendente:** preservar `/auth/verify` como confirmação de posse do endereço previamente cadastrado pelo administrador. Sua sessão genérica não acessa a carteira; após a promoção, o associado ainda precisa iniciar e confirmar o novo desafio por CPF. Bloquear essa promoção é escopo adicional, não necessário sob o significado atual de `verified`; exigiria também um novo procedimento de cadastro. Se “validado” exigir aprovação independente além da confirmação de posse, essa interpretação precisa de decisão humana.

Desativar `/auth/member/password` é necessário para a política sem senha, embora aceitar qualquer sessão `member`, por si só, não conceda acesso à carteira: a rota também exige senha atual e CSRF.

## Causa raiz proposta

A carteira exige sessão `password`, produzida pelo fluxo BRA/senha. O código genérico produz `email_code`, recusado pela carteira; falta um desafio CPF-conta-e-mail verificado com sessão específica.

## Teste

Não executei testes. A cobertura deve verificar identidade ambígua, ausência de e-mail verificado, isolamento entre códigos, expiração, uso único, tentativas, reenvio, mudança de vínculo, reset e sessões antigas. Cobrir promoção pendente sem acesso direto, endpoints desativados, admin, CSRF, limites, cookie e CPF-only em produção.

Atualizar `carteira-sintetica.js` e testes locais; seus mocks reconhecem SQL e métodos de sessão explicitamente. O teste de integração usa MySQL e cria banco: não executá-lo sem gate específico. Mocks sem transações reais não comprovam concorrência nem bloqueios.

## Impacto sobre a spec

Propor novo adendo, sem modificar os documentos vigentes, para fluxo, sessão, confirmação de e-mail e política de corte. O veredito de spec cabe ao usuário.

## Riscos e efeitos colaterais

- Membros com sessão `password` precisarão autenticar novamente; contas apenas com e-mail pendente dependem da confirmação genérica.
- Reset administrativo deve invalidar também desafios da nova tabela; limpeza e verificação de schema no startup precisam incluí-la.
- Rollback não deve religar código antigo automaticamente: manter o acesso fechado até decisão explícita.
- Respostas e falhas de envio não devem revelar elegibilidade; preservar limites, `no-store` e proteção de dados.

## Evidências

- `debate/problema.md`: decisão do usuário e restrições.
- `BackEnd/carteira-api.js:247-333`: OTP genérico e promoção de pending.
- `BackEnd/carteira-api.js:498-499, 556-560`: troca de senha aceita sessão member; carteira exige `password`.
- `BackEnd/carteira-schema.sql:22-40`: códigos compartilhados e métodos atuais.
- `BackEnd/carteira-api.js:575-648`: cadastro pending e reset administrativos.

## Confiança

Alta na separação proposta e nos fatos do código; média na interpretação de “e-mail validado” e na implantação concorrente.

## Crítica às demais propostas

**Agente-2:** identificou corretamente os dois endpoints, mas bloquear a promoção genérica não é necessário para impedir acesso direto e deixaria novos cadastros pendentes sem caminho definido. Faltou escolher definitivamente o armazenamento.

**Agente-3:** a tabela dedicada e o corte coordenado são adequados, mas invalidar todas as sessões member é mais amplo que o necessário. Faltaram política explícita para promoção pendente e desativação da troca de senha.
