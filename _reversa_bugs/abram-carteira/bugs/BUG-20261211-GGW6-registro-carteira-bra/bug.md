---
schema_version: 1
id: BUG-20261211-GGW6
display_number: 3
title: Número de registro da carteira não apresenta o BRA
status: resolved
phase: testing
severity: low
priority: P2
created: 2026-12-11
updated: 2026-12-11
express: true
origin:
  type: manual-report
  external_ref: null
area: frontend
module: unclassified
feature: unclassified
labels: [spec-gap]
visibility: normal
security_suspected: false
reproduction:
  classification: deterministic
  rate: "1/1 em reprodução sintética"
  suspected_triggers: []
blocking: []
relationships: []
traceability:
  specs:
    - _reversa_sdd/addenda/bug-BUG-20261211-VPXS-v001.md#comportamento-especificado
    - _reversa_sdd/addenda/bug-BUG-20261211-GGW6-v001.md#comportamento-especificado
  affected_code:
    - BackEnd/carteira-api.js
    - js/carteira.js
    - index.html
  root_cause:
    state: confirmed
    hypothesis: A API omite BRA e a interface não possui campo dinâmico para o número de registro.
    evidence:
      - ref: evidence/reproduction.md
        observation: Consulta sintética retorna HTTP 200 sem BRA e inspeção confirma ausência de campo dinâmico na carteira.
      - ref: evidence/verification.md
        observation: Após incluir BRA na API e na interface, consulta real e apresentação no navegador conferem com o MySQL.
  reproduction_tests:
    - BackEnd/test/carteira-local.test.js
    - scripts/carteira-feedback.test.js
  regression_tests:
    - BackEnd/test/carteira-local.test.js
    - scripts/carteira-feedback.test.js
spec_verdict: spec-gap
change_set:
  - id: CHG-001
    kind: test
    artifact: fix/CHG-001-tests.diff
  - id: CHG-002
    kind: code
    artifact: fix/CHG-002-code.diff
  - id: CHG-003
    kind: documentation
    artifact: fix/CHG-003-documentation.diff
  - id: CHG-004
    kind: specification
    artifact: fix/CHG-004-specification.diff
closure:
  policy: local-software
  satisfied: true
resolution_kind: fixed
change_risk:
  classification: baixa
  reasons:
    - Campo aditivo de leitura e preenchimento de espaço já existente na arte.
    - Nenhuma mudança de autenticação, schema ou dados no banco.
---

# Número de registro da carteira não apresenta o BRA

## Summary

O usuário esclareceu que Nº Registro corresponde ao BRA do associado.
Relato original em ../../intake/relato-20261211-1547.md.

## Expected Behavior

Apresentar o BRA armazenado em Associados.BRA no campo Nº Registro e nos dados
textuais acessíveis. Não usar CPF nem linha_planilha como substitutos.
No registro inicial, o adendo vigente descrevia a consulta local, mas não
especificava esse mapeamento. A lacuna foi preenchida pelo novo adendo aprovado.

## Actual Behavior

A API não inclui BRA e o frontend não preenche o espaço Nº Registro da arte.

## Steps to Reproduce

1. Consultar uma carteira com cadastro que possua BRA.
2. Observar o campo Nº Registro vazio.

## Evidence

Reprodução isolada em evidence/reproduction.md, sem dados pessoais reais.

## Acceptance Criteria

- Consulta local e consulta autenticada retornam o BRA do associado correto.
- A arte e os dados acessíveis apresentam o mesmo BRA, preservando zeros.
- BRA ausente não é substituído por CPF nem identificador interno.
- Limpar ou trocar a carteira não deixa o BRA anterior exibido.
- Autenticação, fotos e bloqueio de consulta por CPF em produção são preservados.

## Resolution

Rota expressa, plano e gate combinado aprovados. Correção e documentação aplicadas.
Prova: 4 falhas antes da correção, 30 testes passando depois, build concluído.
Consulta real HTTP 200 com BRA idêntico ao MySQL, também conferido na arte e
descrição acessível pelo navegador. Nenhum cadastro foi alterado.

Veredito humano aprovado: spec-gap. Regra formalizada no adendo aditivo
[`bug-BUG-20261211-GGW6-v001.md`](../../../../_reversa_sdd/addenda/bug-BUG-20261211-GGW6-v001.md).
Nenhuma spec original ou adendo anterior foi alterado.

| CHG | Tipo | Artefato | Resultado |
|---|---|---|---|
| 001 | Testes | [Diff](fix/CHG-001-tests.diff) | Quatro falhas antes da correção |
| 002 | Código | [Diff](fix/CHG-002-code.diff) | BRA retornado e apresentado no Nº Registro |
| 003 | Documentação | [Diff](fix/CHG-003-documentation.diff) | Origem do campo e ausência documentadas |
| 004 | Especificação | [Diff](fix/CHG-004-specification.diff) | Mapeamento formalizado com aprovação humana |

Evidências em [verification.md](evidence/verification.md). Política local-software
satisfeita por causa confirmada, regressão verde, consulta real e veredito humano.
Serviços mantidos em execução local. Nenhuma publicação em produção ou reparo
de dados foi necessário.

## Agent Notes

- Severidade low e prioridade P2 propostas pelo agente na rota expressa.
- Taxonomia sem módulo/feature de carteira: mantidos unclassified.
- Não modificar o bug encerrado BUG-20261211-VPXS.
- Não há evidência de regressão: o preenchimento do registro não fazia parte daquela correção.
- Debate multiagente disponível via /reversa-debugger-debate, não necessário para este ajuste.
