---
schema_version: 1
id: BUG-20261216-EJH3
display_number: 9
title: Livro de fotos se desloca no início da virada
status: resolved
phase: testing
severity: medium
priority: P2
created: 2026-12-16
updated: 2026-12-16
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
  rate: "2/2 sentidos em prévia local com imagens sintéticas"
  suspected_triggers: []
blocking: []
relationships: []
traceability:
  specs:
    - _reversa_sdd/specs/fotos/spec.md#critérios-de-aceite-observados
    - _reversa_sdd/addenda/bug-BUG-20261215-N54Z-v001.md#delta
    - _reversa_sdd/addenda/bug-BUG-20261216-EJH3-v001.md#comportamento-especificado
  affected_code:
    - js/main.js
    - css/style-modern.css
  root_cause:
    state: confirmed
    hypothesis: Ocultar o botão de ampliação remove seu espaço, altera a altura da seção e desloca a origem da perspectiva do livro.
    causal_path:
      - A virada ativa isTurning e updateBookControls oculta o botão.
      - A altura da seção diminui e sua origem de perspectiva muda.
      - A projeção do livro muda abruptamente; a restauração do botão reverte a mudança.
    evidence:
      - ref: evidence/reproduction.md
        observation: Preservar temporariamente o espaço do botão estabilizou a altura e a projeção.
    code_refs:
      - file: js/main.js
        symbol: updateBookControls
        commit: null
  reproduction_tests:
    - scripts/gallery-entity.test.js
  regression_tests:
    - scripts/gallery-entity.test.js
spec_verdict: spec-gap
change_set:
  - id: CHG-001
    kind: test
    artifact: scripts/gallery-entity.test.js
    diff: fix/CHG-001.diff
  - id: CHG-002
    kind: code
    artifact: js/main.js
    diff: fix/CHG-002.diff
  - id: CHG-003
    kind: configuration
    artifact: index.html
    diff: fix/CHG-003.diff
  - id: CHG-004
    kind: specification
    artifact: _reversa_sdd/addenda/bug-BUG-20261216-EJH3-v001.md
    diff: fix/CHG-004.diff
change_risk:
  classification: baixa
  reasons:
    - Ajuste local de estado visual, sem mudança em dados ou API.
    - O controle permanece desabilitado durante a virada.
closure:
  policy: local-software
  satisfied: true
resolution_kind: fixed
---

# Livro de fotos se desloca no início da virada

## Summary

O livro sofre um salto e uma distorção visual quando a página começa a virar.

## Expected Behavior

A virada deve preservar uma projeção estável enquanto a fotografia acompanha a folha. As especificações relacionadas não detalham a estabilidade da seção durante a ocultação do controle, configurando uma lacuna.

## Actual Behavior

O botão de ampliação desaparece junto com o espaço que ocupa; a seção encolhe e a projeção do livro muda. A seção volta ao tamanho inicial ao fim da virada.

## Steps to Reproduce

1. Abrir o livro de fotos com pelo menos duas imagens.
2. Acionar a página seguinte ou anterior.
3. Observar o início e o fim da virada.

## Evidence

- [Relato](../../intake/relato-20261216-1014.md).
- [Reprodução](evidence/reproduction.md).
- [Verificação](evidence/verification.md).

## Suspected Area

`updateBookControls` em `js/main.js` e as regras da seção em `css/style-modern.css`.

## Acceptance Criteria

- Manter o espaço do controle de ampliação durante a virada.
- Impedir sua ativação enquanto a página está virando.
- Manter a navegação e o comportamento sem fotografias.

## Traceability

Especificação e adendo relacionados constam no front matter. A estabilidade da seção ainda não está especificada.

## Resolution

Causa confirmada: a remoção do botão do layout alterava a origem da perspectiva. A correção mantém seu espaço e o desabilita durante a virada. Os diffs de teste, código e cache estão em `fix/CHG-001.diff`, `fix/CHG-002.diff` e `fix/CHG-003.diff`.

O teste de regressão falhou antes e passou depois. A validação visual usou imagens sintéticas e confirmou a estabilidade em três larguras e nos dois sentidos. Três testes preexistentes da suíte falham também com a condição original restaurada em memória.

Veredito aprovado: `spec-gap`. O adendo `_reversa_sdd/addenda/bug-BUG-20261216-EJH3-v001.md` registra o comportamento; seu diff está em `fix/CHG-004.diff`. Critério de fechamento local atendido pelo teste de regressão e pelo veredito.

## Agent Notes

Severidade e prioridade foram assumidas na rota expressa. O catálogo não contém módulo ou feature adequados; propor `galeria-fotos` para ambos quando a taxonomia for revisada. Não alterar a geometria ou o tempo da virada.
