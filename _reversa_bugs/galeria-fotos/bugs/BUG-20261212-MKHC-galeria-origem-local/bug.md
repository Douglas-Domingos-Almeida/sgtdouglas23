---
schema_version: 1
id: BUG-20261212-MKHC
display_number: 4
title: Galeria de fotos não carrega na origem local da carteira
status: resolved
phase: diagnosing
severity: medium
priority: P2
created: 2026-12-12
updated: 2026-12-12
express: true
origin:
  type: manual-report
  external_ref: null
area: unclassified
module: unclassified
feature: unclassified
labels: []
visibility: normal
security_suspected: false
reproduction:
  classification: environment-dependent
  rate: "1/1"
  suspected_triggers:
    - Página na porta 5181 e API configurada para a origem na porta 5173.
blocking: []
relationships: []
traceability:
  specs:
    - _reversa_sdd/specs/fotos/spec.md#contrato-funcional
    - _reversa_sdd/specs/autenticacao-e-associados/spec.md#contrato-funcional
  affected_code:
    - js/main.js
    - BackEnd/server.js
    - scripts/dev.js
  root_cause:
    state: confirmed
    hypothesis: A origem da página não consta na origem autorizada da API.
    causal_path:
      - A página usa a origem http://127.0.0.1:5181.
      - A API na porta 3000 autoriza apenas http://127.0.0.1:5173.
      - O navegador bloqueia a leitura de GET /fotos por CORS.
    evidence:
      - ref: ../../intake/relato-20261212-1330.md
        observation: A página mostrou mensagem de falha ao carregar as fotos.
      - ref: BackEnd/server.js
        observation: A origem recebida deve coincidir com APP_ORIGIN para receber cabeçalhos CORS.
    code_refs:
      - file: BackEnd/server.js
        symbol: setCorsHeaders
        commit: null
  reproduction_tests:
    - BackEnd/test/server.test.js
  regression_tests:
    - BackEnd/test/origin-policy.test.js
    - BackEnd/test/server.test.js
spec_verdict: spec-correta
change_set:
  - id: CHG-001
    kind: test
    artifact: fix/CHG-001.diff
  - id: CHG-001b
    kind: test
    artifact: fix/CHG-001b.diff
  - id: CHG-002
    kind: code
    artifact: fix/CHG-002.diff
  - id: CHG-003
    kind: documentation
    artifact: fix/CHG-003.diff
change_risk:
  classification: média
  reasons:
    - A alteração das origens afeta controles de acesso e CSRF.
closure:
  policy: local-software
  satisfied: true
resolution_kind: fixed
---

# Galeria de fotos não carrega na origem local da carteira

## Summary

A galeria falha na página local da carteira porque sua origem não é autorizada pela API.

## Expected Behavior

A galeria deve exibir as fotos públicas, e alterações devem continuar exigindo sessão,
origem autorizada e CSRF, conforme as specs de fotos e autenticação.

## Actual Behavior

A página apresenta "Não foi possível carregar as fotos". A API respondeu ao pedido,
mas sem o cabeçalho CORS para a origem da página.

## Steps to Reproduce

1. Abrir o site em http://127.0.0.1:5181 com a API em http://127.0.0.1:3000
   autorizando http://127.0.0.1:5173.
2. Abrir a seção da galeria de fotos.

## Evidence

Relato: [intake](../../intake/relato-20261212-1330.md). A observação no navegador
confirmou o pedido a `/fotos` e a mensagem de falha. A origem 5173 recebeu cabeçalho
de autorização CORS, enquanto a 5181 não recebeu.

## Suspected Area

Configuração de origem e CORS em `BackEnd/server.js` e inicialização em `scripts/dev.js`.

## Acceptance Criteria

- As páginas locais 5173 e 5181 carregam a galeria com a API em execução.
- Origens não autorizadas continuam bloqueadas; sessão e CSRF permanecem exigidos.
- A configuração de produção não passa a aceitar automaticamente origens locais.

## Traceability

Specs: fotos, contrato funcional; autenticação, contrato funcional.

## Resolution

Causa confirmada: a API autorizava apenas a origem da porta 5173. A correção adiciona,
somente mediante configuração explícita e fora de produção, uma segunda origem HTTP
local. A verificação de sessão e CSRF foi preservada. O usuário aprovou o veredito
`spec-correta`; não houve mudança na spec.

Os diffs aprovados estão em `fix/CHG-001.diff`, `fix/CHG-001b.diff`,
`fix/CHG-002.diff` e `fix/CHG-003.diff`. O teste HTTP falhou antes da correção
por ausência do cabeçalho CORS em 5181. Depois, os cinco testes focados passaram.
No navegador, as duas origens carregaram duas fotos cada. Uma terceira origem
recebeu HTTP 403 sem cabeçalho CORS.

A suíte antiga de `server.test.js` apresenta sete falhas também reproduzidas com
o backend anterior; elas não são atribuídas a esta alteração. O reinício invalida
sessões existentes. A opção local precisa ser configurada em futuros reinícios,
conforme o README.

## Agent Notes

Severidade e prioridade assumidas na rota expressa. Proposta de taxonomia: área
`backend`, módulo `fotos`, feature `galeria`. O risco é médio por envolver origens
autorizadas e proteção CSRF; seguir o fluxo completo de correção.
