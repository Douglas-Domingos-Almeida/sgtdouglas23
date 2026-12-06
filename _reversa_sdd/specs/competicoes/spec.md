# Spec — Competições

> Baseline reversa do comportamento atual; não é uma proposta de mudança.

## Objetivo

Exibir competições Nacional/Internacional em carrosséis e permitir que associados autenticados
cadastrem, editem e excluam os registros.

## Contrato funcional

- Campos: `id`, `name`, `category`, `enrollmentStatus`, `expectedDate`, `expectedEndDate`,
  `description`, `image`.
- `category`: `Nacional` ou `Internacional`; `enrollmentStatus`: `open` ou `closed`.
- Nome obrigatório (até 100 caracteres); descrição até 500; imagem obrigatória em data URL PNG/JPEG
  válida de até 2 MiB.
- `expectedDate` é obrigatório como campo, mas pode ser uma data `YYYY-MM-DD` válida ou vazio.
  `expectedEndDate` é opcional; se enviado, as datas inicial e final devem ser preenchidas juntas e
  a final não pode anteceder a inicial.
- Não pode haver nome normalizado duplicado na mesma categoria; o ID não pode ser alterado em
  edição.
- API: `/competicoes` e `/competicoes/{id}`. Escritas exigem sessão e CSRF.

## Critérios de aceite observados

1. Os carrosséis separam as categorias e mostram estado vazio quando não há itens.
2. Cada carrossel apresenta a imagem ativa e prévias anterior e próxima, com navegação manual
   cíclica por controles, teclado e toque, sem avanço automático.
3. As transições verticais duram 700 ms; movimento reduzido elimina a animação. Os carrosséis
   são independentes e preservam as imagens e informações originais.
4. API rejeita categoria/status, imagem, datas e duplicidade inválidos.
5. Edição pode preservar a imagem existente; exclusão requer confirmação na UI.
6. O botão abaixo da imagem ativa de cada carrossel abre a visualização ampliada, preservando suas
   proporções; fechar ou pressionar Escape retorna ao carrossel sem mudar a seleção.

## Limites e rastreabilidade

- O backend não expira competições por data nem implementa inscrição de atletas.
- Evidência detalhada: [code-analysis.md](../../code-analysis.md),
  [server.js](../../../BackEnd/server.js), [competitions.js](../../../js/competitions.js).
