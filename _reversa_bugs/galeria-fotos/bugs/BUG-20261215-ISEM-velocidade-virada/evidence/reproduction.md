# Reprodução e diagnóstico

- Data: 2026-12-15.
- Base Git: `e6187ea`, branch `main`, com alterações locais preexistentes.
- Ambiente: Windows, Node.js 24.22.0, navegador local em `http://127.0.0.1:5173`.
- Procedimento: acionar a próxima página e consultar `getAnimations()[0].effect.getTiming().duration` em uma faixa da folha.
- Resultado: 1000 ms, animação em execução; 1 observação em 1 tentativa.
- Referência: quadros de `Videos/Efeito Livro (2).mp4` mostram o início da mudança entre cerca de 0,2 e 0,35 s e o assentamento entre 3,1 e 3,8 s. A duração é aproximada, na ordem de 3 segundos; os pontos exatos não foram determinados.
- Causa: a animação das faixas recebe a constante `movementDuration`, também usada na expansão de cartões.
- A preferência por movimento reduzido é tratada separadamente em `selectCard`.
