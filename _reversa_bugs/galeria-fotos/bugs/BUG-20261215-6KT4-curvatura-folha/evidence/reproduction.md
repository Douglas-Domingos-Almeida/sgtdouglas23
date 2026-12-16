# Reprodução e diagnóstico inicial

- Data: 2026-12-15.
- Base Git: `e6187ea`, branch `main`, com alterações locais preexistentes.
- Ambiente: Windows, Node.js 24.22.0 e navegador em `http://127.0.0.1:5173`.
- Procedimento: acionar a próxima página e pausar as 24 animações no início e na metade; comparar com quadros do vídeo de referência.
- Resultado: 1 observação em 1 tentativa. A folha aparece quase plana no início e estreita na metade. Não houve comando de teste automatizado nem código de saída nessa inspeção.
- A duração medida é 3200 ms. O estilo computado do livro apresenta `transform-style: flat`.
- Uma prévia temporária com `preserve-3d` tornou o levantamento visível, mas extrapolou o limite superior da seção sem ajustes adicionais.
- Prévias temporárias com variação angular maior mostraram a borda curvada com mais evidência. Elas não alteraram arquivos e foram removidas após a inspeção.
- A causa é sustentada por essas observações, mas a solução completa ainda precisa ser validada nos dois sentidos e nos tamanhos de tela suportados.
