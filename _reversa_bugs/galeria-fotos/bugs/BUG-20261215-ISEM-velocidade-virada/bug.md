---
schema_version: 1
id: BUG-20261215-ISEM
display_number: 6
title: Virada de página da galeria é mais rápida que a referência
status: resolved
phase: testing
severity: critical
priority: P0
created: 2026-12-15
updated: 2026-12-15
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
  rate: "1/1 em reprodução no navegador"
  suspected_triggers: []
blocking: []
relationships: []
traceability:
  specs:
    - _reversa_sdd/specs/fotos/spec.md#critérios-de-aceite-observados
    - _reversa_sdd/addenda/bug-BUG-20261215-ISEM-v001.md#comportamento-especificado
  affected_code:
    - js/main.js
  root_cause:
    state: confirmed
    hypothesis: A animação da folha usa movementDuration de 1000 ms, inferior à duração observada no vídeo.
    causal_path:
      - selectCard aplica movementDuration às animações das faixas que formam a folha.
      - O navegador informou 1000 ms para uma das animações em execução.
      - A virada no vídeo ocorre aproximadamente entre 0,2–0,35 s e 3,1–3,8 s.
    evidence:
      - ref: evidence/reproduction.md
        observation: Comparação de quadros do vídeo e inspeção da animação da galeria.
    code_refs:
      - file: js/main.js
        symbol: initGalleryCarousel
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
    kind: cache
    artifact: index.html
    diff: fix/CHG-003.diff
  - id: CHG-004
    kind: specification
    artifact: _reversa_sdd/addenda/bug-BUG-20261215-ISEM-v001.md
change_risk:
  classification: baixa
  reasons:
    - Mudança visual localizada, sem alteração de dados ou contratos externos.
    - A duração específica da folha evita modificar a expansão de cartões.
closure:
  policy: local-software
  satisfied: true
resolution_kind: fixed
---

# Virada de página da galeria é mais rápida que a referência

## Summary

A duração da virada de página da galeria é inferior à observada no vídeo de referência.

## Expected Behavior

A virada deve ter duração semelhante à do vídeo `Videos/Efeito Livro (2).mp4`. A spec de fotos cobre a navegação, mas não especifica o tempo da virada: há uma lacuna de especificação.

## Actual Behavior

A virada da galeria ocorre em 1000 ms, mais rapidamente que a referência.

## Steps to Reproduce

1. Abrir a seção GALERIA DE FOTOS HISTÓRICAS DA UCA MASTER.
2. Acionar uma das setas de navegação.
3. Comparar a duração da virada com a do vídeo de referência.

## Evidence

- [Relato](../../intake/relato-20261215-1846.md).
- [Observação](evidence/observacao.md).

## Suspected Area

`movementDuration` em `js/main.js` controla a duração da animação. O ajuste apropriado requer medir os instantes exatos da referência e verificar seus outros usos antes de qualquer alteração.

## Acceptance Criteria

- Medir os instantes de início e fim da virada no vídeo e justificar a duração escolhida.
- Aproximar a duração da virada da galeria à referência em ambos os sentidos.
- Preservar a navegação manual e a preferência por movimento reduzido.

## Traceability

- Spec relacionada: `_reversa_sdd/specs/fotos/spec.md#critérios-de-aceite-observados`; tempo específico não documentado.
- Código afetado: `js/main.js`.
- Testes de reprodução e regressão: ainda não definidos.

## Resolution

Causa confirmada: a animação da folha recebia a duração compartilhada de 1000 ms.
O usuário aprovou a correção e o veredito `spec-gap`; o comportamento foi
documentado no adendo `_reversa_sdd/addenda/bug-BUG-20261215-ISEM-v001.md`.

| Item | Mudança | Registro |
|---|---|---|
| CHG-001 | Teste de duração, navegação e movimento reduzido | [diff](fix/CHG-001.diff) |
| CHG-002 | Duração específica de 3200 ms para a folha | [diff](fix/CHG-002.diff) |
| CHG-003 | Atualização de cache do script | [diff](fix/CHG-003.diff) |
| CHG-004 | Adendo da spec | `_reversa_sdd/addenda/bug-BUG-20261215-ISEM-v001.md` |

O teste específico falhou antes da correção e passou depois. O build passou.
Três testes antigos da suíte da galeria falham por dependências ausentes nos seus
mocks, não relacionadas à duração da folha. Detalhes em [verificação](evidence/verification.md).

## Agent Notes

Severidade crítica e prioridade P0 informadas pelo usuário. A taxonomia não possui módulo ou feature para galeria de fotos; propõe-se incluir esses termos posteriormente. A medição do vídeo é aproximada. A mesma constante também é usada em outra animação de expansão, que não deve ser alterada incidentalmente.
