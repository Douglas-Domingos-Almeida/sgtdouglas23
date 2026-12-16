# Verificação da correção

- Antes: `node --test --test-name-pattern='a virada acompanha' scripts\gallery-entity.test.js` falhou porque a duração de 1000 ms não atende ao intervalo de 3000 a 3500 ms.
- Depois: o mesmo comando passou, com 1 teste aprovado. O teste cobre ambos os sentidos, bloqueio dos controles e movimento reduzido.
- No navegador: as viradas anterior e próxima informaram 3200 ms; os controles ficaram desabilitados durante a animação e voltaram a funcionar após ela. Com movimento reduzido, a seleção mudou sem criar faixas animadas.
- `npm run build`: passou. `git diff --check`: passou.
- A suíte completa `node --test scripts\gallery-entity.test.js` teve 7 testes aprovados e 3 falhas em testes existentes: um mock sem `pageImage` e dois sem `isTurning`. A alteração de duração não introduz essas dependências.
- A referência temporal é aproximada e a correção não altera a curvatura da folha.
