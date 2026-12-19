---
schema_version: 1
id: BUG-20261207-2CIC
display_number: 1
title: Botões de melhor/todas as marcas do Ranking não respondem
status: open
phase: triaging
severity: medium
priority: P2
created: 2026-12-07
updated: 2026-12-07

origin:
  type: manual-report
  external_ref: null

area: frontend
module: resultados-historicos-e-importacao
feature: ranking
labels: []

visibility: normal
security_suspected: false

reproduction:
  classification: unknown
  rate: "unknown"
  suspected_triggers: []

blocking: []
relationships: []

traceability:
  specs:
    - _reversa_sdd/specs/resultados-historicos-e-importacao/spec.md#criterios-de-aceite-observados
  affected_code:
    - js/main.js
    - index.html
    - html/index.html
  root_cause: null
  reproduction_tests: []
  regression_tests: []

spec_verdict: null
change_set: []

closure:
  policy: local-software
  satisfied: false
resolution_kind: null
---

# Botões de melhor/todas as marcas do Ranking não respondem

## Summary

O usuário relata que, após inserir dados na seção Ranking, clicar em “Melhor marca” ou “Todas as marcas” não produz uma resposta visível.

## Expected Behavior

A spec de resultados descreve filtros por ano, prova, gênero/categoria e modos de exibição por melhor ou todas as marcas. Os botões devem permitir selecionar o modo correspondente para os resultados do Ranking.

## Actual Behavior

Segundo o relato, clicar em qualquer um dos dois modos não faz nada visível. Os filtros usados, a necessidade de acionar “Pesquisar”, a resposta exibida e a frequência não foram informados.

## Steps to Reproduce

1. Abrir a seção Ranking.
2. Inserir/selecionar os dados, sem valores ou sequência exata informados.
3. Clicar em “Melhor marca” ou “Todas as marcas”.
4. Observar que, segundo o usuário, nada acontece.

## Evidence

Não foi anexada captura de tela ou log. O relato original está preservado em `../../intake/relato-20261207-1654.md`.

## Suspected Area

`js/main.js`, no listener de `[data-mark-mode]`. A implementação retorna sem feedback quando `filtersComplete()` é falso. Como essa condição exige valores em todos os controles, ela é uma hipótese de causa possível, ainda não confirmada sem os filtros e passos exatos.

## Acceptance Criteria

- Com os filtros completos, selecionar qualquer modo atualiza a seleção e carrega os resultados correspondentes.
- Se os filtros não estiverem completos, a interação não deve terminar em um silêncio que pareça falha; o usuário deve receber orientação visível.
- Erros da consulta devem continuar apresentados no estado de status da seção.

## Traceability

- Spec: `_reversa_sdd/specs/resultados-historicos-e-importacao/spec.md#criterios-de-aceite-observados`
- Código suspeito: `js/main.js`, `index.html`, `html/index.html`
- Testes de reprodução/regressão relacionados: nenhum identificado.

## Resolution

Pendente de reprodução, diagnóstico e correção.

## Agent Notes

- Filtros, sequência de ações, resultado esperado detalhado e frequência ficaram desconhecidos porque os campos de esclarecimento foram enviados em branco.
- Severity `medium` e priority `P2` são os valores propostos e aceitos pelo usuário.
- Investigar a condição `filtersComplete()` e a ausência de feedback antes de concluir a causa raiz.
