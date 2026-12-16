---
schema_version: 1
id: BUG-20261215-N54Z
display_number: 8
title: Arco da curvatura parece oposto ao vídeo
status: active
phase: awaiting-human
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
labels: []
visibility: normal
security_suspected: false
reproduction:
  classification: environment-dependent
  rate: "Diferença visual observada em 1/1 inspeção da virada anterior"
  suspected_triggers: []
blocking: []
relationships:
  - bug: BUG-20261215-6KT4
    type: regression-of
    state: proposed
    evidence: []
traceability:
  specs:
    - _reversa_sdd/addenda/bug-BUG-20261215-6KT4-v001.md#comportamento-especificado
    - _reversa_sdd/addenda/bug-BUG-20261215-N54Z-v001.md#delta
  affected_code:
    - js/main.js
    - css/style-modern.css
  root_cause:
    state: supported
    hypothesis: A distribuição angular favorece o avanço da borda externa durante toda a virada, podendo gerar perfil de curvatura diferente da referência, sobretudo no assentamento.
    causal_path:
      - A diferença angular entre as faixas interna e externa mantém o mesmo sinal durante os quadros amostrados.
      - Na seção, a curvatura intermediária parece mais concentrada perto da lombada que no vídeo.
      - Uma prévia temporária com outra distribuição angular elevou visualmente a borda externa depois de cruzar a lombada.
    evidence:
      - ref: evidence/reproduction.md
        observation: Comparação de quadros e inspeção dos keyframes nos dois sentidos.
    code_refs:
      - file: js/main.js
        symbol: selectCard
        commit: null
  reproduction_tests:
    - scripts/gallery-entity.test.js
  regression_tests:
    - scripts/gallery-entity.test.js
spec_verdict: spec-desatualizada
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
    kind: test
    artifact: scripts/gallery-entity.test.js
    diff: fix/CHG-004.diff
  - id: CHG-005
    kind: test
    artifact: scripts/gallery-entity.test.js
    diff: fix/CHG-005.diff
  - id: CHG-006
    kind: code
    artifact: js/main.js
    diff: fix/CHG-006.diff
  - id: CHG-007
    kind: configuration
    artifact: index.html
    diff: fix/CHG-007.diff
  - id: CHG-009
    kind: test
    artifact: scripts/gallery-entity.test.js
    diff: fix/CHG-009.diff
  - id: CHG-010
    kind: code
    artifact: js/main.js
    diff: fix/CHG-010.diff
  - id: CHG-011
    kind: configuration
    artifact: index.html
    diff: fix/CHG-011.diff
  - id: CHG-012
    kind: specification
    artifact: _reversa_sdd/addenda/bug-BUG-20261215-N54Z-v001.md
    diff: fix/CHG-012.diff
change_risk:
  classification: média
  reasons:
    - Alteração da geometria e da orientação aparente da folha nos dois sentidos.
    - A curvatura pode gerar descontinuidade na fotografia, recorte ou sobreposição.
closure:
  policy: local-software
  satisfied: false
resolution_kind: null
---

# Arco da curvatura parece oposto ao vídeo

## Summary

O usuário percebe o arco da folha na seção como oposto ao da referência, nos dois sentidos de navegação.

## Expected Behavior

A virada deve se aproximar visualmente do vídeo, com a borda curvada enquanto a folha gira e a fotografia acompanha a deformação, conforme o adendo de BUG-20261215-6KT4.

O usuário esclareceu que deseja visualizar o centro do arco mais alto que as pontas, como ∩, desde o início do movimento até o assentamento. A folha pode estar plana antes e depois da virada.

Na avaliação posterior, o usuário pediu que a folha primeiro forme o arco ∩ e depois comece a virar.

## Actual Behavior

O arco parece diferente e possivelmente oposto ao do vídeo. Na comparação inicial, a dobra da seção parece mais concentrada perto da lombada. A inversão geométrica ainda não foi demonstrada; perspectiva e progressão podem influenciar a aparência.

## Steps to Reproduce

1. Abrir a seção LIVRO DE FOTOS HISTÓRICAS DA UCA MASTER.
2. Virar a página nos dois sentidos e observar o formato da folha.
3. Comparar a mesma direção e fases equivalentes com `Videos/Efeito Livro (2).mp4`.

## Evidence

- [Relato](../../intake/relato-20261215-2017.md).
- [Observação inicial](evidence/observacao.md).
- [Reprodução e diagnóstico](evidence/reproduction.md).
- [Verificação](evidence/verification.md).

## Suspected Area

Geometria das faixas em `selectCard()` e composição 3D do livro. Nenhuma causa foi confirmada.

## Acceptance Criteria

- Investigar a orientação da curva nas fases equivalentes e nos dois sentidos.
- A aparência do arco deve aproximar-se da referência sem perder a continuidade da fotografia.
- Preservar navegação manual, duração e movimento reduzido.

## Traceability

- Spec: adendo de BUG-20261215-6KT4, comportamento especificado.
- Relação `regression-of` com BUG-20261215-6KT4: proposta, ainda não confirmada.
- Teste de reprodução e regressão: `scripts/gallery-entity.test.js`, caso de virada e movimento reduzido.

## Resolution

Pendente.

Gate 1 aprovado. O comando `node --test --test-name-pattern='a virada acompanha' scripts/gallery-entity.test.js` retornou exit code 1 na nova verificação de curvatura durante o assentamento. O limite usado é um critério técnico de regressão, não uma medida do vídeo.

Gate 2 aprovado. Após a alteração, o mesmo teste passou, assim como o build e `git diff --check`. A verificação visual e as medições no navegador estão em `evidence/verification.md`. O resultado é uma aproximação da referência e aguarda avaliação humana e veredito de especificação.

Após rejeição visual dessa alteração, o plano foi revisto e aprovado. O teste CHG-005 foi aprovado e aplicado; a nova verificação falhou antes da revisão do código. CHG-006 e CHG-007 foram apresentados no novo gate 2.

O usuário aprovou CHG-006 e CHG-007, que foram aplicados. O teste CHG-005 passou, assim como o build e `git diff --check`. A verificação da revisão está em `evidence/verification.md`; aguardam avaliação visual do usuário e veredito de especificação.

O usuário rejeitou visualmente essa revisão: relatou arco côncavo no início e pediu formar o arco desejado antes do giro. O teste geométrico anterior não comprova a aparência projetada; um plano revisto foi apresentado.

O plano revisado e o teste CHG-009 foram aprovados. O teste foi aplicado e falhou na verificação de formação da curva antes do giro. CHG-010 e CHG-011 foram apresentados para aprovação.

CHG-010 e CHG-011 foram aprovados e aplicados. O teste de regressão passou, assim como o build e `git diff --check`.

O usuário aprovou visualmente a nova animação e escolheu `spec-desatualizada`. O adendo CHG-012 foi aprovado e criado. A causa visual exata do arco percebido como oposto não foi confirmada; portanto o bug permanece ativo, sem declarar `fixed`.

Alterações desta revisão: [teste CHG-009](fix/CHG-009.diff), [código CHG-010](fix/CHG-010.diff), [cache CHG-011](fix/CHG-011.diff) e [adendo CHG-012](fix/CHG-012.diff). O teste reproduziu a falta de uma fase inicial antes da mudança e passou após a alteração; os detalhes estão em [verificação](evidence/verification.md).

## Agent Notes

Severidade crítica e prioridade P0 informadas pelo usuário. Propor módulo e feature para galeria de fotos na taxonomia. Não presumir que a curvatura esteja matematicamente invertida sem evidência.
