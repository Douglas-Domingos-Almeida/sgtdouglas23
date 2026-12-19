# Reprodução e diagnóstico

- Data: 2026-12-16.
- Ambiente: Windows, Chrome e prévia Vite local; commit base `20af370`, branch `main`, com alterações preexistentes na árvore de trabalho.
- Servidor temporário: `node .\node_modules\vite\bin\vite.js --host 127.0.0.1 --port 5181 --strictPort`; respondeu HTTP 200 e foi encerrado ao fim da inspeção.
- Preparação: duas imagens sintéticas inseridas somente na página do navegador, pois a página inicialmente compartilhada estava indisponível e a API real não estava acessível a partir da prévia.
- Resultado: reproduzido nos dois sentidos. A altura da seção passou de 858,1 px para 800,9 px durante a virada e retornou ao valor anterior ao terminar. A projeção vertical medida do livro mudou de 337,9 px para 345,3 px.
- Contraprova: mantendo temporariamente o espaço do botão oculto, a altura da seção permaneceu em 858,1 px e a projeção do livro em 337,9 px antes, durante e depois da virada.
- Limitação: os valores dependem da janela e do conteúdo; o teste não usou as fotos reais.
