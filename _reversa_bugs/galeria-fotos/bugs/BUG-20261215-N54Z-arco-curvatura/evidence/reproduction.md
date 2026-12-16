# Reprodução e diagnóstico

- Data: 2026-12-15.
- Base Git: `e6187ea`, branch `main`, com alterações locais no código da galeria.
- Ambiente: Windows, Node.js v24.22.0 e navegador em `http://127.0.0.1:5173`.
- Procedimento: observar quadros do vídeo e pausar a virada da seção; consultar os keyframes reais das 24 faixas nos dois sentidos. Não foi usado comando de teste automatizado, portanto não há código de saída.
- Comparação visual: o vídeo mostra a folha da esquerda para a direita com arco amplo e borda externa elevada nos quadros por volta de 2,4 s e 7,4 s. A seção, em posição intermediária, apresenta uma curva mais acentuada perto da lombada e uma borda externa mais assentada.
- Reprodução visual da diferença: uma inspeção da virada anterior, 1 observação em 1 tentativa. A avaliação é visual e não prova, por si só, a orientação matemática tridimensional da referência.
- Keyframes: na virada anterior, a diferença angular entre a última faixa e a primeira é aproximadamente +0,99 rad no quadro 10, +1,40 rad no 20 e +0,79 rad no 30. Na próxima, os valores correspondentes são aproximadamente -0,99, -1,40 e -0,79 rad. A borda é favorecida no sentido da rotação ao longo da virada.
- Uma prévia temporária com outra distribuição angular mostrou a borda externa mais elevada após cruzar a lombada, visualmente mais próxima dessa fase da referência. Ela não foi validada como solução completa nem gravada nos arquivos do projeto.
- O vídeo inspecionado mostra viradas da esquerda para a direita. A forma no sentido contrário deve ser validada por coerência, sem alegar que foi observada diretamente no vídeo.
- Hipótese sustentada: a distribuição angular atual favorece o avanço da borda externa durante toda a transição e pode produzir perfil diferente no assentamento. A geometria da referência e o comportamento ideal em todas as fases ainda não estão confirmados.
