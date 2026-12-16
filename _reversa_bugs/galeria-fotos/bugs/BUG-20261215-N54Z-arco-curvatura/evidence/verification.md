# Verificação da alteração

- Data: 2026-12-15.
- Teste: `node --test --test-name-pattern='a virada acompanha' scripts/gallery-entity.test.js`.
- Antes da correção: exit code 1, por falha na nova verificação de assentamento.
- Depois: exit code 0, 1 teste aprovado. O teste verifica a variação angular inicial, no cruzamento e no assentamento, a continuidade entre faixas, a duração, a navegação e o movimento reduzido.
- `npm run build`: exit code 0, com avisos do Vite sobre scripts clássicos.
- `git diff --check` nos arquivos alterados: exit code 0.
- Navegador: 41 posições amostradas em ambos os sentidos, em 320, 360, 768, 1024, 1280 e 1920 px. Nessas amostras, nenhuma faixa foi recortada pela seção e não houve sobreposição aos controles. Foram observadas 48 faces e duração de 3200 ms.
- Navegação por teclado, abertura e fechamento da ampliação e ausência de faixas com movimento reduzido foram verificadas.
- A inspeção visual após aplicar o código mostrou a borda externa elevada durante o assentamento. O perfil é uma aproximação do vídeo, não uma equivalência geométrica comprovada.
- Ainda não foram feitas medições abrangentes de desempenho, contraste sobre todas as fotos ou teste de toque em dispositivo físico.

## Revisão posterior: arco ∩

- O usuário rejeitou visualmente a geometria anterior e especificou centro mais alto que as extremidades durante o movimento.
- O teste CHG-005 foi aprovado e aplicado. `node --test --test-name-pattern='a virada acompanha' scripts\gallery-entity.test.js` falhou na verificação do sinal do arco, como esperado para a implementação atual.
- Uma fórmula candidata foi avaliada apenas em prévia temporária no navegador, sem alterar o código do projeto. Foram amostradas 41 posições por virada, em ambos os sentidos e nas larguras 320, 360, 768, 1024, 1280 e 1920 px, sem recorte das faixas ou sobreposição aos controles nas amostras.
- Nas projeções mensuráveis, o centro ficou acima da linha entre as extremidades; próximo ao cruzamento de perfil, não é confiável classificar a projeção como ∩. Em 320 px o desvio no início foi pequeno, cerca de 0,5 px.
- A prévia não demonstra equivalência exata com o vídeo nem uma parábola matemática. A geometria candidata e a atualização de cache aguardam aprovação antes de aplicação e verificação com os arquivos reais.

## Aplicação da revisão aprovada

- O usuário aprovou CHG-006 e CHG-007. Ambos foram aplicados.
- `node --test --test-name-pattern='a virada acompanha' scripts\gallery-entity.test.js`: exit code 0, um teste aprovado. A execução anterior à correção falhou na verificação do sinal do arco.
- `npm run build`: exit code 0; o Vite apresentou avisos sobre scripts clássicos. `git diff --check`: exit code 0, com avisos de conversão de finais de linha em arquivos preexistentes.
- Com os arquivos reais no navegador, foram amostradas 41 posições nos dois sentidos em 320, 360, 768, 1024, 1280 e 1920 px: 24 faixas, duração de 3200 ms e nenhuma caixa de faixa fora da seção ou sobreposta aos controles nas posições amostradas.
- A seta esquerda com foco na galeria iniciou a virada; a ampliação abriu e fechou. Com movimento reduzido, a navegação mudou de página sem criar faixas de animação.
- A inspeção visual em 1200 ms e 2000 ms mostrou uma folha curvada. A aparência desejada depende ainda da avaliação do usuário; não foi comprovada identidade com o vídeo nem uma parábola matemática.
- Não foram verificadas todas as combinações de contraste, estados de erro, desempenho em dispositivo físico ou toque.

## Design QA provisório

- Brief e hierarquia: 14/20. O formato foi observado, mas depende da avaliação visual do usuário.
- Funcionamento: 17/20. Controles nos dois sentidos, seta esquerda e ampliação verificados; toque físico pendente.
- Responsividade: 12/15. Limites e sobreposições amostrados nas seis larguras; revisão visual completa em todas elas pendente.
- Acessibilidade: 12/20. Foco na galeria, seta esquerda e movimento reduzido verificados; contraste abrangente e navegação completa pendentes.
- Estados: 5/10. Navegação e ampliação verificadas; estados de erro e ausência de dados não reavaliados.
- Desempenho: 4/10. Animação observada no navegador; sem medição abrangente ou dispositivo físico.
- Consistência e acabamento: 4/5. A composição existente foi preservada na inspeção visual.
- **Total: 68/100, provisório. Veredito: NEEDS_REDESIGN provisório**, pela pontuação limitada a evidências verificadas, não por defeito estrutural confirmado.
- Bloqueadores: nenhum identificado nas verificações realizadas. Pendências essenciais: avaliação do usuário e verificações indicadas acima.

## Nova avaliação do usuário

- O usuário informou que o início ainda parece côncavo e pediu que a folha primeiro forme o arco parabólico desejado e depois vire.
- A aprovação do teste geométrico anterior não provou que a aparência projetada atende ao pedido. A inspeção em 650 ms e 1000 ms, no navegador com o script atualizado, mostrou movimento inicial muito discreto; o relato visual do usuário prevalece para a aceitação.
- A implementação atual inicia a progressão da rotação junto com a curva. A separação da formação do arco e do giro ainda precisa ser implementada e validada após os gates.
- Após aprovação do plano e do teste CHG-009, `node --test --test-name-pattern='a virada acompanha' scripts\gallery-entity.test.js` falhou com `a folha deve formar a curva antes de girar pela lombada`, exit code 1.
- Uma prévia isolada adiou o giro até depois dos primeiros 15% do progresso da animação. Foram inspecionados quadros iniciais nos dois sentidos e 41 posições nas larguras 320, 360, 768, 1024, 1280 e 1920 px, sem recorte das caixas das faixas ou sobreposição aos controles nas posições amostradas.
- A prévia não alterou os arquivos do projeto, não comprova equivalência com o vídeo e ainda depende de avaliação humana da aparência.

## Aplicação: formar o arco antes do giro

- CHG-010 e CHG-011 foram aprovados e aplicados. O teste direcionado passou: um teste aprovado, exit code 0; antes da correção, falhou na verificação de formação inicial da curva.
- `npm run build` passou com avisos do Vite sobre scripts clássicos. `git diff --check` passou com avisos de conversão de finais de linha em arquivos preexistentes.
- Com os arquivos reais, a página carregou a versão atualizada do script. Nos dois sentidos e nas larguras 320, 360, 768, 1024, 1280 e 1920 px, 41 posições foram amostradas: 24 faixas, duração de 3200 ms, nenhum recorte das caixas das faixas pela seção ou sobreposição aos controles nas posições amostradas.
- O início das duas viradas foi inspecionado visualmente. A seta esquerda com foco na galeria iniciou a virada; a ampliação abriu e fechou. Em movimento reduzido, a página mudou sem criar faixas.
- A aparência não foi ainda aceita pelo usuário e não é comprovadamente igual ao vídeo. Continuam pendentes toque físico, desempenho abrangente, estados de erro e contraste de todas as fotografias.
- Design QA: permanece provisório, com as mesmas limitações da seção anterior; a nova geometria depende de avaliação visual humana.
- O usuário avaliou visualmente e respondeu: "Sim, ficou como desejo".
