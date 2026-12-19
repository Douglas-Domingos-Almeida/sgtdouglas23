---
schema_version: 1
id: BUG-20261211-VPXS
display_number: 2
title: Consulta local da carteira por CPF informa serviço indisponível
status: resolved
phase: testing
severity: high
priority: P1
created: 2026-12-11
updated: 2026-12-11
origin:
  type: manual-report
  external_ref: null
area: unclassified
module: unclassified
feature: unclassified
labels: [spec-gap]
visibility: normal
security_suspected: false
reproduction:
  classification: environment-dependent
  rate: "sempre, segundo relato"
  suspected_triggers: ["serviços locais de teste encerrados"]
blocking: []
relationships: []
traceability:
  specs:
    - _reversa_sdd/addenda/bug-BUG-20261211-VPXS-v001.md#comportamento-especificado
  affected_code:
    - js/carteira.js
    - vite.config.js
    - BackEnd/carteira-server.js
    - BackEnd/carteira-api.js
    - BackEnd/scripts/carteira-sintetica.js
    - scripts/dev.js
    - scripts/dev-origin.js
    - package.json
  root_cause:
    state: confirmed
    hypothesis: O ambiente de desenvolvimento não inicia a API real da carteira e o banco local não contém as tabelas auxiliares exigidas por ela.
    causal_path:
      - scripts/dev.js inicia somente a API de cadastro e o Vite.
      - O frontend da carteira usa um serviço separado na porta 3001.
      - carteira-server.js exige tabelas carteira_* ausentes no banco verificado.
    evidence:
      - ref: evidence/reproduction.md
        observation: Inicializadores inspecionados e ausência das tabelas auxiliares confirmada por consulta somente de leitura.
      - ref: evidence/verification.md
        observation: Após coordenar as APIs e preparar as tabelas autorizadas, a consulta real retornou HTTP 200 e a carteira foi apresentada no navegador.
  reproduction_tests:
    - scripts/carteira-feedback.test.js
  regression_tests:
    - scripts/dev-origin.test.js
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
  - id: CHG-005
    kind: migration
    artifact: BackEnd/carteira-schema.sql
    evidence: evidence/verification.md
closure:
  policy: local-software
  satisfied: true
resolution_kind: fixed
change_risk:
  classification: média
  reasons:
    - A solução pode exigir configuração de serviço e criação de tabelas no banco real.
    - A consulta por CPF deve continuar restrita ao ambiente local.
---

# Consulta local da carteira por CPF informa serviço indisponível

## Summary

O usuário não conseguiu consultar a carteira por CPF no endereço local utilizado
para testes. Uma consulta anterior ao MySQL real encontrou um registro para o CPF
informado, omitido aqui para não registrar dados pessoais desnecessários.

## Expected Behavior

No ambiente local autorizado, a consulta deve apresentar a carteira correspondente
ao CPF cadastrado ou informar claramente o que impede a consulta. O fluxo local
por CPF ainda não foi especificado na spec efetiva identificada: `spec-gap`.
O bloqueio por CPF em produção deve ser preservado.

## Actual Behavior

A interface apresentou "Não foi possível acessar o serviço. Tente novamente mais tarde."
em todas as tentativas, segundo o usuário.

## Steps to Reproduce

1. Abrir `http://127.0.0.1:5181/#resultado-carteira`.
2. Informar o CPF cadastrado no banco real.
3. Enviar a consulta e observar a mensagem de indisponibilidade.

## Evidence

Relato e esclarecimentos em `../../intake/relato-20261211-1507.md`. A porta 5181
foi usada nesta sessão em um frontend temporário e a API associada usava dados
sintéticos em memória. Ambos foram encerrados após a validação. Verificação
posterior não encontrou serviços nas portas 3000, 3001 ou 5173. Não há captura
do estado dos processos no instante exato do erro.

## Suspected Area

Disponibilidade e configuração do frontend local e da API isolada da carteira.
O inicializador padrão não iniciava a API da carteira e faltavam as tabelas
auxiliares no banco real. Esses bloqueios foram confirmados por inspeção e
removidos no ambiente autorizado. Não existe captura do instante do relato
original para afirmar qual dos bloqueios ocorreu primeiro naquela tentativa.

## Acceptance Criteria

- Documentar ou fornecer um fluxo local autorizado que use explicitamente o banco pretendido.
- Com os serviços locais apropriados disponíveis, consultar o cadastro correspondente.
- Apresentar erro claro quando a API estiver indisponível ou configurada incorretamente.
- Manter a consulta somente por CPF bloqueada em produção.
- Não registrar CPFs, fotos, senhas ou tokens em logs e testes.

## Traceability

- Spec: lacuna preenchida pelo adendo aditivo
  [`bug-BUG-20261211-VPXS-v001.md`](../../../../_reversa_sdd/addenda/bug-BUG-20261211-VPXS-v001.md).
- Código: `js/carteira.js`, `vite.config.js`, `BackEnd/carteira-server.js`,
  `BackEnd/carteira-api.js` e `BackEnd/scripts/carteira-sintetica.js`.
- Testes existentes relacionados: `BackEnd/test/carteira-local.test.js` e
  `scripts/carteira-local-config.test.js`, `scripts/dev-origin.test.js` e
  `scripts/carteira-feedback.test.js`.

## Resolution

Correção direta aprovada e aplicada. Prova vermelho para verde em
`evidence/tests-red.md` e `evidence/verification.md`: 29 testes passaram,
build concluído e consulta real apresentada no navegador.
As seis tabelas auxiliares foram criadas após autorização e backup estrutural
verificado. A tabela de associados não foi alterada. Serviços locais ativos
a pedido do usuário.

Causa raiz confirmada para os bloqueios verificados: inicialização incompleta do
ambiente real e ausência da estrutura auxiliar exigida pela API. A recuperação
foi comprovada por HTTP e pelo formulário no navegador, sem divulgar dados pessoais.

Veredito humano: `spec-gap`, aprovado nesta sessão. O adendo é aditivo; nenhuma
spec original foi modificada. Política `local-software` satisfeita.

| CHG | Tipo | Artefato | Resultado |
|---|---|---|---|
| 001 | Testes | [Diff](fix/CHG-001-tests.diff) | 5 falhas antes da correção |
| 002 | Código/configuração | [Diff](fix/CHG-002-code.diff) | Inicialização coordenada e feedback local |
| 003 | Documentação | [Diff](fix/CHG-003-documentation.diff) | Operação real documentada |
| 004 | Especificação | [Diff](fix/CHG-004-specification.diff) | Adendo aprovado |
| 005 | Migração autorizada | [SQL existente](../../../../BackEnd/carteira-schema.sql) | Seis tabelas criadas após backup estrutural verificado |

Prova final: 29 testes passando, build concluído, consulta real HTTP 200,
carteira apresentada e foco correto no navegador. Nenhuma publicação em produção.
Nenhum reparo de dados pessoais foi necessário; `Associados` permaneceu inalterada.

## Agent Notes

- Severidade alta e prioridade P1 escolhidas pelo usuário.
- Taxonomia atual não contém carteira ABRAM; propor termos apropriados antes de classificá-la.
- A inicialização da API real remove dados temporários expirados; não executá-la
  contra o banco ativo sem autorização específica.
- Não confundir o ambiente sintético com o banco real nem desativar a trava de produção.
