---
schema_version: 1
id: BUG-20261215-6KT4
display_number: 7
title: Folha não apresenta a curvatura da referência ao virar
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
  rate: "1/1 em observação no navegador"
  suspected_triggers: []
blocking: []
relationships:
  - bug: BUG-20261215-ISEM
    type: related-to
    state: proposed
    evidence: []
traceability:
  specs:
    - _reversa_sdd/specs/fotos/spec.md#critérios-de-aceite-observados
    - _reversa_sdd/addenda/bug-BUG-20261215-ISEM-v001.md#comportamento-especificado
    - _reversa_sdd/addenda/bug-BUG-20261215-6KT4-v001.md#comportamento-especificado
  affected_code:
    - js/main.js
    - css/style-modern.css
  root_cause:
    state: confirmed
    hypothesis: O livro achata a composição 3D antes da inclinação externa, reduzindo a aparência da curvatura; a distribuição angular atual também não enfatiza a dobra da borda.
    causal_path:
      - O contêiner do livro apresenta transform-style flat no navegador.
      - A animação distribui as faixas em torno de uma rotação uniforme, com variação angular limitada.
      - Em uma prévia temporária, preservar o 3D tornou o levantamento visível, mas causou recorte sem ajuste de profundidade e espaço.
    evidence:
      - ref: evidence/reproduction.md
        observation: Comparação entre a configuração atual e prévias temporárias no navegador.
      - ref: evidence/verification.md
        observation: Teste vermelho antes da alteração e verde depois, com curvatura observada na prévia.
    code_refs:
      - file: js/main.js
        symbol: selectCard
        commit: null
      - file: css/style-modern.css
        symbol: .card-marquee__book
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
  - id: CHG-002
    kind: code
    artifact: js/main.js
  - id: CHG-003
    kind: code
    artifact: css/style-modern.css
  - id: CHG-004
    kind: configuration
    artifact: index.html
  - id: CHG-005
    kind: code
    artifact: css/style-modern.css, index.html
  - id: CHG-006
    kind: specification
    artifact: _reversa_sdd/addenda/bug-BUG-20261215-6KT4-v001.md
change_risk:
  classification: média
  reasons:
    - Mudança na geometria e na composição 3D da animação nos dois sentidos.
    - A folha pode ser recortada ou cobrir os controles em diferentes tamanhos de tela.
closure:
  policy: local-software
  satisfied: true
resolution_kind: fixed
---

# Folha não apresenta a curvatura da referência ao virar

## Summary

A virada do livro não reproduz a dobra e a curvatura visíveis na referência.

## Expected Behavior

A borda externa deve se curvar e levantar, mantendo a curva durante a rotação pela lombada e o assentamento. Dobra e giro se sobrepõem, e a fotografia acompanha a folha. A spec existente e o adendo definem navegação e duração, mas não detalham esta curvatura: há uma lacuna de especificação.

## Actual Behavior

Na observação da virada atual, a folha parece quase plana no início e uma faixa estreita perto da metade. A curva ampla visível no vídeo não é reproduzida.

## Steps to Reproduce

1. Abrir a seção LIVRO DE FOTOS HISTÓRICAS DA UCA MASTER.
2. Acionar a próxima página.
3. Observar o início e a metade da virada e comparar com `Videos/Efeito Livro (2).mp4`.

## Evidence

- [Relato](../../intake/relato-20261215-1913.md).
- [Observação](evidence/observacao.md).

## Suspected Area

`selectCard()` em `js/main.js` calcula as transformações das 24 faixas; as regras 3D correspondentes estão em `css/style-modern.css`. A causa exata ainda não foi diagnosticada.

## Acceptance Criteria

- A borda externa se levanta com curvatura visível antes e durante a rotação.
- A folha cruza a lombada com dobra contínua e se acomoda do outro lado.
- A fotografia acompanha a deformação da folha.
- Preservar navegação manual, movimento reduzido e a duração aproximada já estabelecida.

## Traceability

- Spec de fotos e adendo de duração relacionados; a forma da curvatura não está especificada.
- Código suspeito: `js/main.js`, `css/style-modern.css`.
- Teste de reprodução e regressão: `scripts/gallery-entity.test.js`, caso "a virada acompanha a duração da referência nos dois sentidos e respeita movimento reduzido". Antes da correção, falhou na verificação de avanço da borda externa.
- Relação `related-to` proposta com BUG-20261215-ISEM: mesma animação, defeito anterior limitado à duração. Não é confirmação de causa comum.

## Resolution

Correção aplicada à geometria e à composição 3D. A causa foi confirmada pelas observações comparativas e pelo teste vermelho seguido de verde. O usuário aprovou o veredito `spec-gap` e o [adendo](../../../../_reversa_sdd/addenda/bug-BUG-20261215-6KT4-v001.md). Diffs de código e cache: [CHG-002](fix/CHG-002.diff), [CHG-003](fix/CHG-003.diff), [CHG-004](fix/CHG-004.diff) e [CHG-005](fix/CHG-005.diff).

Gate 1 aprovado. Execução inicial: `node --test --test-name-pattern='a virada acompanha' scripts/gallery-entity.test.js` retornou exit code 1, com falha na comparação entre os ângulos da borda externa e da faixa interna.

Gate 2 aprovado. Após a correção, o mesmo comando passou: 1 teste, 0 falhas. `npm run build` e `git diff --check` passaram.

No navegador, as duas direções foram medidas em 320, 360, 768, 1024, 1280 e 1920 px, amostrando 41 posições da animação. Não houve recorte das faixas nem sobreposição aos controles nas medições. Foram verificados duração de 3200 ms, 48 faces de imagem, navegação pelo teclado, abertura e fechamento da ampliação e ausência de faixas com movimento reduzido.

O usuário aprovou também o [ajuste de 15 graus à direita](fix/CHG-005.diff), de -20 para -5 graus. A mudança mantém a inclinação do livro. A comparação visual é uma aproximação da referência, não uma reprodução comprovadamente idêntica.

O veredito de especificação foi aprovado pelo usuário. A evidência de validação está em [verification.md](evidence/verification.md).

## Agent Notes

Severidade crítica e prioridade P0 foram informadas pelo usuário. A taxonomia ainda não possui módulo ou feature para galeria de fotos.
