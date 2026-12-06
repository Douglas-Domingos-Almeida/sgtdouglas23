# Spec — Fotos

> Baseline reversa do comportamento atual; não é uma proposta de mudança.

## Objetivo

Exibir galeria de fotos e permitir que associados autenticados cadastrem, editem e excluam
registros.

## Contrato funcional

- Campos: `id`, `entity`, `event`, `distance`, `competition`, `date`, `image`, `createdAt`.
- `entity` e `event` obrigatórios, até 200 caracteres; `date` é ano `YYYY`, não `0000`.
- `distance` e `competition` são opcionais na API, mas devem aparecer juntos; cada um até 200
  caracteres. O formulário exige ambos no cadastro.
- Imagem em data URL JPEG/PNG/WEBP válida até 2 MiB. Edição pode omitir `image` para preservar a
  imagem armazenada.
- `GET /fotos` é público; `POST /fotos`, `PUT /fotos/{id}` e `DELETE /fotos/{id}` exigem sessão e
  CSRF.
- Snapshot público inclui os campos listados acima. Campos extras persistidos pelo store ficam em
  `extra_json` até serem projetados explicitamente.

## Critérios de aceite observados

1. API retorna fotos ordenadas por `createdAt` crescente.
2. Carrossel mantém estado funcional em teclado/toque e pausa autoplay em interação, ocultação ou
   movimento reduzido.
3. Falha de imagem preserva o fundo anterior e informa estado.
4. Edição sem nova imagem não remove a imagem existente; exclusão afeta somente o ID informado.
5. O destaque abre a foto selecionada sem recorte, com a mensagem atual; o retorno preserva a
   seleção e retoma o comportamento do carrossel.

## Limites e rastreabilidade

- UI nova exige prova/competição, mas a API aceita que ambos sejam omitidos.
- Evidência detalhada: [code-analysis.md](../../code-analysis.md),
  [server.js](../../../BackEnd/server.js), [image-storage.js](../../../BackEnd/image-storage.js).
