# Diagnóstico

## Evidências

- `js/carteira.js` envia BRA e senha individual a `/auth/member/login`. O primeiro acesso envia BRA e cinco dígitos do CPF, depois exige código e criação de senha. A restauração de sessão também aceita apenas `authMethod: password`.
- `BackEnd/carteira-api.js` localiza associados por BRA. O login recorrente valida a senha; o primeiro acesso valida BRA, dígitos do CPF e código antes de definir senha. `GET /carteira` rejeita sessões cujo `auth_method` não seja `password`.
- Existe autenticação genérica por e-mail e código, mas ela emite sessões `email_code`, que a rota da carteira rejeita. Não há handler que inicie pelo CPF e vincule o código à conta do associado antes de criar a sessão da carteira.
- `BackEnd/carteira-schema.sql` restringe `auth_method` a `email_code` e `password`; separar o novo fluxo sem confundi-lo com sessões genéricas exige decidir como identificar o método no banco.
- A spec de autenticação descreve o baseline existente, não o fluxo CPF + código da carteira. O adendo vigente mantém a consulta da carteira somente por CPF restrita a testes locais; essa consulta não é a solução solicitada.
- A interface local observada não tinha serviço de carteira disponível. Seus botões estavam desabilitados, portanto não houve tentativa de autenticação nem acesso a dados.

## Causa raiz confirmada

O código implementa deliberadamente BRA + senha para acessos recorrentes e BRA + CPF parcial + código para primeiro acesso. O fluxo solicitado de CPF seguido de código enviado ao e-mail validado não foi capturado na spec efetiva e não existe no backend.

## Risco e limites

Risco alto: a mudança altera emissão e aceitação de sessões para acessar dados pessoais e fotos. A solução precisa distinguir a autenticação por CPF + código das sessões genéricas por e-mail, manter as restrições de consulta local somente por CPF e preservar o fluxo administrativo. Nenhum dado real foi consultado.
