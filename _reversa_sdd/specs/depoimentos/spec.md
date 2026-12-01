# Spec — Depoimentos

> Baseline reversa do comportamento atual; não é uma proposta de mudança.

## Objetivo

Listar, pesquisar e abrir depoimentos; permitir cadastro, edição e exclusão autenticados.

## Contrato funcional

- Entidade: `id`, `source`, `subject`, `quote`, `publicationDate`.
- `source`, `subject` e `quote` são obrigatórios na interface; o campo de citação limita-se a
  3.000 caracteres. A data é gerada pelo cliente em ISO.
- API usa CRUD genérico em `/depoimentos` e `/depoimentos/{id}`. Criação pode receber ID ausente,
  que o store gera como UUID.
- Mutação exige sessão e CSRF; leitura é pública.
- Snapshot público projeta somente os cinco campos da entidade.

## Critérios de aceite observados

1. Cartões podem ser pesquisados por termos em autoria, assunto, citação ou data.
2. Rota `#depoimento/{id}` apresenta o detalhe e opções de compartilhamento.
3. Falha de API apresenta estado de indisponibilidade e impede alterações.
4. Comentários de exemplo/novos comentários existem somente em memória no navegador e não são
   persistidos.

## Limites e rastreabilidade

- A API genérica valida apenas que o corpo seja objeto; regras e limites da UI não são replicados
  no servidor.
- Evidência detalhada: [code-analysis.md](../../code-analysis.md),
  [server.js](../../../BackEnd/server.js), [main.js](../../../js/main.js).
