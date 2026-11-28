---
name: interface-design-review
description: Revisao pos-implementacao de interfaces web com score baseado em evidencias, responsividade, acessibilidade e funcionamento.
---

# Revisao de interface

Use depois de implementar ou alterar uma interface. A revisao identifica riscos e resultados; nao modifica codigo, a menos que o usuario tambem solicite correcoes.

## Regras

- Leia o brief e as restricoes antes de avaliar. Requisitos explicitos prevalecem sobre preferencias genericas.
- Inspecione a pagina em execucao e o codigo relacionado quando ambos estiverem disponiveis.
- Use evidencias observaveis: medidas, estados, interacoes, mensagens do console e comparacao com a referencia.
- Nao atribua pontos por itens presumidos. Se um teste importante nao puder ser executado, marque-o como nao verificado e classifique o score como provisório.
- Nao declare `READY` se houver bloqueador ou verificacao essencial pendente.
- Diferencie achados confirmados de recomendacoes e indique como reproduzir cada problema.

## Roteiro

1. Confirme a pagina/componente, o objetivo principal e os requisitos que nao podem mudar.
2. Compare a hierarquia, espacamento, tipografia, cores e imagens com o brief e as referencias fornecidas.
3. Teste o fluxo principal, controles, links, estados de foco e interacoes por teclado e toque, conforme aplicavel.
4. Verifique a composicao em 360, 768 e 1280 px; procure overflow, sobreposicao, texto cortado e mudancas bruscas de layout.
5. Revise semantica, nomes acessiveis, contraste, foco visivel e `prefers-reduced-motion`.
6. Verifique estados pertinentes: carregamento, vazio, erro e sucesso. Nao exija estados irrelevantes ao componente.
7. Observe erros no console, carregamento de imagens, estabilidade e custo de animacoes.

## Design QA Score — 100 pontos

Pontue cada categoria com base em evidencias. Pontuacao parcial exige uma justificativa curta.

| Categoria | Pontos |
|---|---:|
| Aderencia ao brief e hierarquia visual | 20 |
| Funcionamento e interacoes | 20 |
| Responsividade e estabilidade do layout | 15 |
| Acessibilidade e movimento reduzido | 20 |
| Estados e tratamento de erros | 10 |
| Desempenho percebido | 10 |
| Consistencia visual e acabamento | 5 |
| **Total** | **100** |

- Item aprovado e verificado: recebe os pontos correspondentes.
- Problema parcial: descontar conforme impacto e explicar a evidencia.
- Problema confirmado ou teste nao realizado: nao conceder os pontos sem justificativa.
- Quando uma limitacao do ambiente impedir testes essenciais, informar `score provisório`; nao converter ausencia de evidencia em aprovacao.

## Bloqueadores

Qualquer bloqueador resulta em `FAIL`, independentemente do total:

- Acao principal ou fluxo essencial nao funciona.
- Conteudo ou funcionalidade obrigatoria desaparece, ou um link/rota essencial e quebrado.
- Interface inutilizavel em viewport suportado, com conteudo principal cortado ou inacessivel.
- Falha grave de teclado, foco ou contraste que impede o uso.
- Animacao obrigatoria ignora `prefers-reduced-motion` e causa movimento significativo.

## Veredictos

- `READY`: 90–100, sem bloqueadores e verificacoes essenciais concluidas.
- `NEEDS_POLISH`: 75–89, sem bloqueadores; restam problemas localizados.
- `NEEDS_REDESIGN`: abaixo de 75 ou a hierarquia/estrutura nao atende ao brief.
- `FAIL`: existe pelo menos um bloqueador.

Se testes essenciais nao puderem ser executados, acrescente `PROVISORIO` ao veredicto e liste o que falta validar.

## Formato do relatorio

```text
DESIGN_QA_SCORE: NN/100 (final | provisório)
BREAKDOWN:
- Brief e hierarquia: NN/20 — evidencia
- Funcionamento: NN/20 — evidencia
- Responsividade: NN/15 — viewports testados e resultado
- Acessibilidade: NN/20 — verificacoes realizadas e pendencias
- Estados: NN/10 — estados verificados
- Desempenho: NN/10 — observacoes
- Consistencia e acabamento: NN/5 — evidencia
BLOCKERS:
- nenhum | problema, impacto e reproducao
FINDINGS:
- severidade, evidencia, impacto e correcao sugerida
UNVERIFIED:
- nenhum | testes que nao puderam ser executados e motivo
VERDICT: READY | NEEDS_POLISH | NEEDS_REDESIGN | FAIL
```
