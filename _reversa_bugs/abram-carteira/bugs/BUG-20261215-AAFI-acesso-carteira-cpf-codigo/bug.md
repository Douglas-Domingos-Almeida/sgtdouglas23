---
schema_version: 1
id: BUG-20261215-AAFI
display_number: 5
title: Acesso à carteira ainda exige BRA e senha individual
status: active
phase: awaiting-human
severity: critical
priority: P0
created: 2026-12-15
updated: 2026-12-15

origin:
  type: manual-report
  external_ref: null

area: unclassified
module: unclassified
feature: unclassified
labels: [spec-gap]

visibility: restricted
security_suspected: true

reproduction:
  classification: deterministic
  rate: "sempre, segundo relato"
  suspected_triggers: []

blocking: []
relationships:
  - bug: BUG-20261211-VPXS
    type: related-to
    state: proposed
    evidence: []

traceability:
  specs:
    - _reversa_sdd/specs/autenticacao-e-associados/spec.md#contrato-funcional
    - _reversa_sdd/addenda/bug-BUG-20261211-VPXS-v001.md#comportamento-especificado
  affected_code:
    - index.html
    - js/carteira.js
    - BackEnd/carteira-api.js
    - BackEnd/carteira-server.js
  root_cause:
    state: confirmed
    hypothesis: O fluxo atual foi implementado como BRA e senha individual; o fluxo solicitado de CPF seguido de código no e-mail validado não está especificado nem implementado.
    causal_path:
      - A interface envia BRA e senha ao endpoint de login; o primeiro acesso exige BRA e os cinco últimos dígitos do CPF e cria uma senha.
      - O backend localiza associados por BRA, autentica com senha e só permite a carteira para sessões com auth_method password.
      - A autenticação genérica por e-mail cria sessões email_code, mas a rota da carteira as rejeita; não há endpoint que vincule CPF, e-mail validado, código de uso único e sessão da carteira.
      - A spec efetiva e o adendo vigente não definem CPF + código como fluxo normal de acesso à carteira.
    evidence:
      - ref: evidence/reproduction.md
        observation: A página local exibiu BRA e senha; o serviço estava indisponível e os botões, desabilitados.
      - ref: evidence/diagnosis.md
        observation: Leitura dos handlers cliente/servidor, do contrato de sessão e das specs confirma o caminho causal.
  reproduction_tests: []
  regression_tests: []

spec_verdict: null
change_set: []

closure:
  policy: local-software
  satisfied: false
resolution_kind: null
change_risk:
  classification: alta
  reasons:
    - A alteração muda autenticação e autorização de acesso a dados pessoais e fotografias.
    - O fluxo precisa impedir enumeração de associados, reutilização de códigos e acesso por sessões emitidas por outros métodos.
    - A separação do novo método de autenticação pode exigir migração do enum auth_method já usado no banco.
---

# Acesso à carteira ainda exige BRA e senha individual

## Summary

O acesso pretendido pelo usuário é feito informando CPF e confirmando um código temporário enviado ao e-mail já validado, sem solicitar BRA nem senha individual. A seção atual continua apresentando o fluxo de BRA e senha.

## Expected Behavior

O usuário confirmou CPF seguido de código temporário enviado ao e-mail validado como fluxo desejado. A spec efetiva não define esse fluxo de acesso à carteira; portanto, o caso permanece marcado como `spec-gap` e exige decisão de especificação no fluxo de correção.

O adendo vigente sobre consulta local por CPF não autoriza consulta de dados da carteira somente com CPF em produção. A confirmação por código deve ocorrer antes de qualquer dado da carteira ser apresentado.

## Actual Behavior

A seção “Acesso do associado” solicita BRA e senha individual. O caminho de primeiro acesso também usa o BRA antes da confirmação por código e da criação de senha.

## Steps to Reproduce

1. Abrir o Projeto UCA no ambiente local.
2. Ir à seção “Acesso do associado”.
3. Observar que o formulário solicita BRA e senha individual, em vez de iniciar pelo CPF.

## Evidence

Relato e decisões de segurança: `../../intake/relato-20261215-1547.md`. Não foram anexados CPFs, endereços de e-mail, códigos ou capturas com dados pessoais.

## Suspected Area

O formulário da carteira em `index.html`, a lógica cliente em `js/carteira.js` e os handlers de autenticação/consulta em `BackEnd/carteira-api.js` e `BackEnd/carteira-server.js`. A causa raiz ainda não foi investigada.

## Acceptance Criteria

- O fluxo começa solicitando CPF, sem pedir BRA ou senha individual.
- O código é enviado somente ao e-mail validado já associado ao cadastro e precisa ser confirmado antes de apresentar dados da carteira.
- A sessão autorizada permanece vinculada ao associado correto; nenhuma consulta somente por CPF expõe dados da carteira em produção.
- Respostas para cadastro inexistente ou código inválido não revelam dados pessoais nem permitem enumerar associados.
- Testes cobrem código válido, inválido, expirado ou reutilizado, limitação de tentativas e ausência de dados antes da confirmação.
- CPF, código temporário e outros segredos não aparecem em logs ou evidências.

## Traceability

- Specs relacionadas: `_reversa_sdd/specs/autenticacao-e-associados/spec.md#contrato-funcional` descreve o baseline atual de autenticação; `_reversa_sdd/addenda/bug-BUG-20261211-VPXS-v001.md#comportamento-especificado` mantém a consulta somente por CPF restrita ao ambiente local.
- A lacuna é a ausência de uma especificação para CPF seguido de código temporário no acesso normal à carteira.
- Código afetado: `index.html`, `js/carteira.js`, `BackEnd/carteira-api.js` e `BackEnd/carteira-server.js`.
- Testes existentes relacionados: `scripts/carteira-feedback.test.js` e `BackEnd/test/carteira-local.test.js`. Ainda não há teste de reprodução dedicado para este fluxo.

## Resolution

Pendente. Nenhuma alteração de autenticação ou backend foi realizada nesta triagem.

## Agent Notes

- Severidade `critical` e prioridade `P0` foram escolhidas pelo usuário.
- Manter `visibility: restricted`; não copiar dados reais de associados, códigos ou segredos para o bug, testes ou views.
- A proposta é alterar o fluxo para CPF + código de uso temporário, não liberar consulta da carteira somente por CPF.
- A relação `related-to` com `BUG-20261211-VPXS` é apenas proposta: o bug existente trata da consulta local por CPF e é somente leitura por possuir `DONE.md`.
- A taxonomia atual não contém área/módulo/feature para carteira ABRAM. Os campos permanecem `unclassified`; avaliar proposta de termos de autenticação/carteira no fluxo próprio de taxonomia.
- O veredito `spec-gap` permanece pendente de decisão humana; não editar a spec original nem o adendo vigente nesta triagem.
