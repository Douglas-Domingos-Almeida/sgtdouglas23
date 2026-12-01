# Spec — Resultados históricos e importação

> Baseline reversa do comportamento atual; não é uma proposta de mudança.

## Objetivo

Exibir rankings/históricos via API externa e, em fluxo independente, importar atletas/resultados
para um modelo MySQL local com reconciliação segura.

## Contrato funcional

- Interface pública consulta diretamente `atletismomasters.com.br`; Ranking/Complemento usam
  `results`, Histórico consulta `athletes` e `athletes/performance`.
- Scripts Python consultam a mesma família de API e importam para `atletismo_masters`; a UI web não
  lê esse schema atualmente.
- Importador exige contrato de API `1.1.0`, particiona consultas que atingem o limite de 1.000
  linhas e falha quando não consegue completar a coleta com segurança.
- Identidade de atleta usa BRA e aliases; homônimos só são resolvidos com evidência suficiente.
- Ambiguidades, nomes sem correspondência e revezamentos incompletos vão para
  `stg_resultados_pendentes`, sem criação automática de atleta.
- Carga usa transação e `source_key` idempotente; decisões de staging `PENDENTE`, `RESOLVIDO`,
  `IGNORADO` são reaproveitadas.

## Critérios de aceite observados

1. UI oferece filtros por ano, prova, gênero/categoria e melhor/todas as marcas; busca histórica
   oferece sugestões navegáveis por teclado.
2. Erro/contrato incompleto da API externa não resulta em importação parcial silenciosa.
3. Revezamento exige quatro membros reconhecíveis e coerentes com a categoria.
4. Resultado ambíguo é isolado para revisão; não cria BRA provisório automaticamente.
5. Falha de gravação reverte a transação inteira.

## Limites e rastreabilidade

- API externa e ETL local são consumidores independentes; não há serviço web de revisão de staging
  observado.
- Testes Python não foram executados nesta análise porque `pandas` e `mysql.connector` estão
  ausentes.
- Evidência detalhada: [code-analysis.md](../../code-analysis.md),
  [04_importar_resultados.py](../../../04_importar_resultados.py),
  [01_criar_banco_relacionado.sql](../../../01_criar_banco_relacionado.sql),
  [js/main.js](../../../js/main.js).
