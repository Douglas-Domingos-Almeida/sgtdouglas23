# Verificação da correção

- Data: 2026-12-15.
- Teste de regressão: `node --test --test-name-pattern='a virada acompanha' scripts/gallery-entity.test.js`.
- Antes: exit code 1, por avanço insuficiente da borda externa.
- Depois: exit code 0, 1 teste aprovado.
- Build: `npm run build`, exit code 0, com avisos do Vite sobre scripts clássicos.
- `git diff --check` nos arquivos alterados: exit code 0.
- Navegador: 320, 360, 768, 1024, 1280 e 1920 px, 41 posições da virada em ambos os sentidos; sem recorte das faixas ou sobreposição aos controles nas posições amostradas.
- Navegação por teclado, ampliação e movimento reduzido verificados. Cada virada animada usa 48 faces e dura 3200 ms.
- A prévia visual mostrou a folha curvando com a fotografia. A semelhança com o vídeo é aproximada, não uma equivalência comprovada.
- Após a correção, o usuário solicitou e aprovou um giro adicional de 15 graus à direita. As medições acima foram repetidas com essa orientação.
