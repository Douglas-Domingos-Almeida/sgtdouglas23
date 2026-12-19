# Reprodução isolada

- Base: ca1ff1ea38e65ccbaa9c2ff144c1a5f752f609a9.
- Branch: main, com alterações locais preexistentes preservadas.
- Ambiente: Windows, Node v24.22.0.
- Data: 2026-12-11.
- Método: comando Node inline instanciando createCarteiraApp e createSyntheticPool,
  com BRA e CPF exclusivamente sintéticos, servidor em porta efêmera.
- Requisição: POST /consulta/cpf para o único associado sintético.
- Resultado: HTTP 200, registroBRARecebido=false.
- Código de saída: 1.
- Frequência: 1 falha em 1 execução.
- Determinismo: resposta não contém o campo porque cardData não o constrói.
- Servidor de teste encerrado e pool fechado ao terminar.

A inspeção de metadados confirmou que ABRAM_SC.Associados possui a coluna BRA
como text. Nenhum registro pessoal foi consultado para esta reprodução.

No código, ambas as consultas de carteira omitem BRA. A resposta cardData também
o omite. A arte possui o rótulo Nº Registro, mas o SVG e a lista de dados
acessíveis não possuem campo correspondente.
