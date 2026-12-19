# Verificação da correção

- Teste de regressão antes da correção: falhou com `true !== false` para `highlightButton.hidden` durante a virada.
- Após a correção: `node --test --test-name-pattern 'preserva o espaço do destaque durante a virada|a virada acompanha a duração' .\scripts\gallery-entity.test.js` passou, 2/2.
- Suíte completa da galeria: 8/11 passaram. Os três testes que falharam também falharam em comparação com a condição anterior restaurada em memória: ausência de `pageImage` no fixture de `setCurrentCard` e ausência de `isTurning` nos dois fixtures de `openHighlight`.
- Chrome com duas imagens sintéticas: nos dois sentidos e nas larguras 360, 768 e 1280 px, altura da seção, altura projetada do livro e origem da perspectiva permaneceram estáveis. O botão ficou invisível e desabilitado durante a virada e voltou ao final.
- Movimento reduzido: a seleção avançou sem criar faixas animadas e sem mudar a altura da seção.
- A API real não estava acessível à prévia; as fotos reais não foram usadas.
- Detector de interface: 38 avisos e 1 observação em `index.html`; nenhum achado em `js/main.js`. Os avisos dizem respeito ao conteúdo preexistente da página.
