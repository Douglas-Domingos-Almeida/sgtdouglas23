---
protocol_version: 1
debate_id: BUG-20261215-AAFI-r0
bug_id: BUG-20261215-AAFI
role: solver
solver_id: agente-1
engine: local
round: 0
status: ok
started_at: "2026-12-15T16:05:00-03:00"
finished_at: "2026-12-15T16:13:08-03:00"
---

## Estratégia de correção

- Criar endpoints próprios de solicitação e confirmação: CPF válido identifica **um único** associado com conta e e-mail já `verified`. CPF ausente, duplicado, sem conta ou sem e-mail validado recebe a mesma resposta genérica.
- Enviar código somente ao endereço validado, sem revelá-lo na resposta. Usar código criptográfico, HMAC com domínio próprio, validade de dez minutos e limites por CPF e IP. Isolar os desafios dos códigos genéricos, inclusive no armazenamento.
- Na confirmação, verificar transacionalmente CPF, associado, conta, e-mail ainda validado, finalidade, expiração e tentativas; consumir o código e criar a sessão atomicamente. Mudanças de CPF ou e-mail devem invalidar desafios pendentes.
- Introduzir método de sessão distinto, por exemplo `member_cpf_code`. `/carteira` aceita somente esse método e busca a carteira pelo `member_id` da sessão, nunca por CPF fornecido pelo cliente. Rejeitar sessões `email_code` e `password`; desativar os endpoints antigos de associado. Preservar login administrativo.
- Manter cookie seguro, `no-store`, origem, CSRF, expiração e logout. A interface normal solicita CPF e depois código; não usa `/consulta/cpf`.
- Respostas, tratamento de falha de envio e tempos devem evitar distinguir cadastros; processamento assíncrono uniforme pode reduzir esse canal lateral.

## Causa raiz proposta

O fluxo existente foi implementado deliberadamente com BRA e senha. O código genérico por e-mail não comprova o fluxo específico CPF-associado e sua sessão é corretamente recusada pela carteira. A spec não contempla o fluxo aprovado.

## Teste

Propostos, não executados, com dados e mailer sintéticos:

- Sucesso, somente própria carteira, ausência de dados antes da confirmação e restauração da nova sessão.
- CPF inexistente, duplicado, sem conta ou com e-mail pendente: respostas equivalentes e nenhum envio indevido.
- Código errado, expirado, reutilizado, concorrente, de outro associado ou de outra finalidade; reenvio e limites por CPF/IP.
- Alteração de CPF ou e-mail entre emissão e confirmação; revogação de desafios e sessões conforme política.
- Sessões genéricas e antigas rejeitadas; admin, CSRF, origem, logout, `no-store` e bloqueio CPF-only em produção preservados.
- Falha SMTP sem vazamento e sem sessão; nenhuma credencial ou dado pessoal em logs.

## Impacto sobre a spec

Propor **novo adendo**, sujeito ao veredito do usuário, sem alterar a spec original ou o adendo VPXS. Distinguir autenticação da carteira da autenticação de conteúdo descrita na spec baseline. VPXS continua restrito ao modo local.

## Riscos e efeitos colaterais

- Migrar o enum de sessão e armazenar desafios separados antes de ativar o novo fluxo; não converter sessões antigas. Planejar rollback que permaneça fail-closed, sem restaurar acesso por senha.
- Associados sem e-mail validado precisarão de procedimento administrativo seguro de validação; não promover automaticamente e-mail pendente.
- Coordenar alterações cadastrais e confirmação sob concorrência. Atualizar o reset administrativo para invalidar também novos desafios e sessões.
- Rate limit pode ser abusado para bloqueio; definir limites e recuperação operacional. Envio assíncrono exige tratamento seguro de falhas e descarte de segredos.

## Evidências

- `js/carteira.js:250–365`: restauração e login por senha; primeiro acesso com BRA, CPF parcial e senha.
- `BackEnd/carteira-api.js:246–334, 370–490, 556–575`: código genérico, login antigo e autorização da carteira.
- `BackEnd/carteira-schema.sql:23–40`: códigos compartilhados e enum de sessão atual.
- `BackEnd/test/carteira-integracao.test.js:183–270`: admin, rejeição de sessão genérica e uso único; `:531–589`: CPF-only local.
- `evidence/reproduction.md`: interface observada uma vez, com serviço indisponível; não houve autenticação real.

## Confiança

Alta para o caminho causal observado; média para detalhes de migração e operação, que exigem validação de implementação e implantação. Nenhum arquivo foi alterado, teste executado ou rede acessada.

## Crítica às demais propostas

Ainda não há outras propostas no snapshot.
