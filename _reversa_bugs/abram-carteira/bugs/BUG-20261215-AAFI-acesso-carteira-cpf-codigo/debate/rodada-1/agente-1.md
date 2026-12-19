---
protocol_version: 1
debate_id: BUG-20261215-AAFI-r1
bug_id: BUG-20261215-AAFI
role: solver
solver_id: agente-1
engine: local
round: 1
status: ok
started_at: "2026-12-15T16:13:09-03:00"
finished_at: "2026-12-15T16:16:05-03:00"
---

## Estratégia de correção

Exigir CPF + código de uso único no e-mail validado para todo novo acesso de associado. Emitir sessão `cpf_email_code` e permitir esse método na carteira; manter `email_code` fora dessa rota e preservar o fluxo e as sessões administrativas.

Eu não manteria sessões legadas `password` válidas por até oito horas: o comportamento aprovado substitui esse método. Na ativação, rejeitar e revogar sessões `password` de associados, sem revogar sessões administrativas. Bloquear também a emissão de novas sessões pelos fluxos antigos. Uma janela de oito horas é uma exceção de compatibilidade que exigiria aprovação explícita.

Separar códigos por `purpose` (`generic` e `member_cpf`) e exigir correspondência de propósito, conta e e-mail validado na emissão e no consumo. Consumir código atomicamente, mantendo expiração, limite de tentativas, uso único e respostas genéricas. Fazer migração aditiva e planejar rollback sem reativar silenciosamente o acesso legado. CPF-only continua fora de produção.

## Causa raiz proposta

O fluxo existente usa BRA/senha e a carteira restringe o método de sessão aceito. O código genérico por e-mail não prova o CPF do associado. Além disso, o schema não distingue a finalidade dos códigos.

## Teste

Não executei testes. A cobertura deve verificar:

- CPF elegível envia código; CPF inexistente, duplicado ou sem e-mail validado recebe resposta indistinguível e não revela dados.
- Código genérico não autentica associado; código de associado não autentica outro fluxo ou conta.
- Código expirado, usado, excedido ou de outro propósito não cria sessão.
- Confirmação emite `cpf_email_code` para a conta correta; carteira não retorna dados antes dela.
- Sessões `password` de associado são rejeitadas após ativação; métodos administrativos seguem funcionando.
- Rotas antigas não emitem novas sessões; consulta CPF-only continua bloqueada em produção.

## Impacto sobre a spec

Novo adendo sujeito ao veredito humano; manter a spec original e o adendo VPXS intactos. VPXS continua restrito ao modo local.

## Riscos e efeitos colaterais

A rejeição imediata força associados com sessão ativa a autenticar novamente, mas evita manter o método substituído. Coordenar migração e implantação; revalidar vínculo conta-CPF-e-mail no consumo do código.

## Evidências

- `debate/problema.md`: decisão do usuário e restrições.
- `BackEnd/carteira-api.js: 322-323, 458-459, 485-486, 557-558`: sessões genéricas e antigas duram oito horas; carteira exige `password`.
- `BackEnd/carteira-schema.sql: 22-40`: chave de código por e-mail e enum atual.

## Confiança

Alta para o caminho causal e o conflito das sessões legadas; média para a operação de migração.

## Crítica às demais propostas

**Agente-2:** acerta na separação de propósito e em rejeitar sessões antigas. A proposta inicial de preservar `password` até expirar prolongaria o método que o usuário substituiu; agora recomendo revogação explícita. A crítica sobre a promoção de e-mail pendente pelo fluxo genérico é pertinente e precisa ser tratada.

**Agente-3:** acerta em separar o método de sessão e identificar o caminho de promoção de e-mail pendente. Porém, uma tabela totalmente separada aumenta o escopo; o purpose explícito na tabela existente pode ser menor se todos os acessos aplicarem o filtro. Concordo que sessões antigas devem ser rejeitadas no corte e que `/auth/member/password` precisa ser avaliado.
