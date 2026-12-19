# PRD — Interface Assistente UCA

## 1. Resumo

Substituir a seção **Dúvidas / Perguntas Frequentes** do site público por uma interface inicial de chat chamada **Assistente UCA**. A primeira versão será exclusivamente visual e preparada para evolução futura: não haverá assistente de IA, envio de mensagens ou respostas.

O público são visitantes do site da UCA Master que procuram informações sobre a equipe e o atletismo Master.

## 2. Objetivo

Entregar um painel de chat responsivo, acessível e alinhado à identidade da UCA, integrado ao site existente e organizado para permitir futuras funcionalidades sem implementá-las nesta etapa.

### Fora do escopo

- Integração com IA, provedores de modelos, APIs ou servidores.
- Envio, armazenamento, histórico ou processamento de mensagens.
- Consultas, pesquisas, banco de dados ou novas funcionalidades de backend.
- Respostas automáticas ou funcionalidades para as ações rápidas.
- Funcionamento do menu e do botão de fechamento.

## 3. Referências e decisões

- Brief: [brain dump](../_reversa_sdd/brain-dump-chat-faq.md).
- Referência visual: [Interface Assistente UCA](../imagens/Interface%20Assistente%20UCA.png). A imagem orienta composição, cores, ícones e proporções; a interface deve se adaptar às diferentes telas.
- A FAQ atual será removida da página, inclusive suas respostas. Não haverá outra área para elas nesta versão.
- O indicador exibirá **Online**, conforme solicitado, embora não exista serviço de chat conectado. O texto é apenas visual e não representa uma verificação de disponibilidade.
- Menu de três pontos e botão de fechamento serão apenas visuais, sem ações nesta versão.
- O campo aceitará múltiplas linhas; **Enter** insere uma nova linha e não envia a mensagem.

## 4. Escopo funcional

### RF-01 — Integração à página

O painel deve ocupar o lugar da seção de FAQ existente no site público, sem alterar funcionalidades de outras seções. A interface deve estar disponível na própria página, e não depender de uma aplicação separada.

### RF-02 — Cabeçalho

Apresentar fundo verde-escuro, ícone de conversa, título **Assistente UCA**, subtítulo **Tire suas dúvidas sobre a UCA Master**, indicador **Online** com ponto verde, ícone de menu de três pontos verticais e ícone de fechamento.

O menu e o fechamento não devem abrir menus, ocultar o painel ou executar qualquer ação. Sua indisponibilidade deve ser comunicada de forma acessível, sem simular funcionalidades.

### RF-03 — Boas-vindas

Exibir, abaixo do cabeçalho, um balão cinza-claro com a mensagem:

> Olá! 👋 Sou o Assistente UCA. Como posso ajudar você hoje?

### RF-04 — Ações rápidas

Exibir quatro ações com ícones, em grade de duas colunas e duas linhas quando houver espaço:

1. **Como me inscrever?**
2. **Calendário de competições.**
3. **Categorias e idades.**
4. **Falar com a equipe.**

A primeira tem fundo verde e texto branco; as demais têm fundo branco, contorno verde e texto verde-escuro. Em telas menores, a grade pode ser reorganizada para evitar compressão ou sobreposição.

As ações são apenas visuais: não preenchem o campo, não navegam, não enviam mensagens e não abrem contatos. Sua indisponibilidade deve ser comunicada de forma acessível.

### RF-05 — Campo e envio

- Exibir campo multilinha com placeholder **Digite sua pergunta...** e botão de envio com ícone de avião de papel.
- O campo deve crescer automaticamente com o texto, sem desalinhamento ou perda de acesso aos controles.
- Enter deve inserir uma nova linha.
- O botão fica desabilitado com o campo vazio e habilitado quando houver conteúdo digitado.
- Ao clicar no botão habilitado, nada deve ser enviado, consultado ou adicionado à conversa; o texto digitado deve permanecer no campo.
- Não apresentar respostas, animações de processamento ou mensagens que indiquem envio bem-sucedido.

## 5. Requisitos visuais e de experiência

- Usar verde-escuro, branco e cinza-claro, mantendo a identidade visual existente da UCA.
- Painel com cantos arredondados, bordas suaves e sombra discreta; margens e espaçamentos equilibrados.
- Tipografia legível e ícones consistentes com a referência. Os quatro botões de ação devem ter dimensões e espaçamento uniformes dentro de cada layout.
- Adotar abordagem mobile-first, com adaptação para smartphones, tablets e computadores.
- Não permitir rolagem horizontal, sobreposição, corte de conteúdo ou alvos de toque difíceis de usar.
- Manter estrutura semântica, rótulo acessível para o campo, nomes acessíveis para controles e ícones relevantes, contraste adequado e foco visível para elementos interativos.
- Os controles sem função não devem sugerir que realizam ações para usuários de tecnologias assistivas; manter sua aparência conforme a referência.

## 6. Requisitos técnicos

- Integrar **React**, **TypeScript** e **Tailwind CSS** ao projeto existente, organizando componentes em `src/components`.
- O repositório já possui Vite declarado em `package.json` e configurado em `vite.config.js`; aproveitar e adaptar essa configuração, em vez de criar um projeto Vite separado. React, TypeScript e Tailwind ainda precisam ser instalados e configurados para a nova interface.
- Manter os componentes modulares e reutilizáveis quando fizer sentido, separando apresentação e lógica sem duplicação desnecessária.
- Limitar a montagem React à área do chat e evitar que estilos do Tailwind alterem inadvertidamente as demais áreas do site.
- Preservar os scripts, ativos e fluxos existentes, inclusive desenvolvimento, build e build público. O build público existente utiliza dados do MySQL; sua validação depende da configuração e disponibilidade locais.
- Não adicionar chamadas de rede nem coletar, persistir ou registrar o conteúdo digitado.

## 7. Critérios de aceitação

1. A seção de perguntas e respostas anterior não aparece; o painel do Assistente UCA aparece em seu lugar.
2. Cabeçalho, mensagem, quatro ações rápidas, campo e botão de envio seguem o conteúdo e a hierarquia definidos neste documento e na imagem de referência.
3. Menu, fechamento e ações rápidas não executam ações; seu estado indisponível é acessível.
4. Ao digitar, o campo cresce conforme necessário e Enter cria uma nova linha.
5. O botão de envio está desabilitado com campo vazio e habilitado com conteúdo; clicar nele não altera a conversa nem envia dados e preserva o texto.
6. O indicador mostra **Online**, sem consulta a serviço externo.
7. Em larguras de 360, 768 e 1280 pixels, o painel permanece legível e utilizável, sem rolagem horizontal, conteúdo cortado ou elementos sobrepostos.
8. Navegação por teclado, foco visível, nomes acessíveis e contraste são verificados; ícones decorativos não geram ruído para leitores de tela.
9. Os comandos de build existentes continuam funcionando em ambiente configurado, e a integração não altera o funcionamento das demais seções.
10. Não há integração de IA, chamadas de rede do chat, gravação de mensagens ou implementação de backend para esta funcionalidade.

## 8. Validação

- Testar manualmente os estados vazio e preenchido, múltiplas linhas, crescimento do campo, Enter, clique em enviar e controles visuais sem ação.
- Inspecionar a interface nas larguras indicadas e comparar com a imagem de referência, respeitando a adaptação responsiva.
- Verificar navegação por teclado e árvore de acessibilidade.
- Executar o build do projeto e os testes existentes pertinentes à integração. Validar também o build público quando os pré-requisitos locais de MySQL estiverem disponíveis; registrar eventual impedimento explicitamente.
- Verificar que não são realizadas chamadas de rede pelo chat ao digitar ou interagir com os controles.

## 9. Riscos e dependências

- A remoção imediata da FAQ torna suas informações indisponíveis na página enquanto o chat ainda não responde.
- O rótulo **Online** é uma decisão visual solicitada e pode sugerir disponibilidade real a visitantes, embora nenhuma conexão exista nesta versão.
- A configuração existente de Vite contém tratamento próprio de scripts e ativos; a integração deve preservá-lo.
- A evolução para respostas reais, integração de IA e políticas de dados exige requisitos e aprovação posteriores.

## 10. Fase 1 autorizada — identificação local

- Ao abrir o Assistente, solicitar nome completo e oferecer duas alternativas: **Adicionar foto de perfil** e **Adicionar foto pelo contato**. A segunda permanece visível, desabilitada e marcada como **Em preparação**; não consulta contatos nem autentica ninguém.
- A foto própria pode vir da câmera ou de um arquivo JPG/JPEG, PNG ou WEBP de até 20 MB, com até 12000 pixels por lado e 64 megapixels. O navegador valida a assinatura real, preserva orientação EXIF e proporção e reduz/comprime automaticamente a imagem para no máximo 640 pixels no maior lado. A prévia deve carregar efetivamente antes da confirmação; o visitante pode cancelar, selecionar outra foto e tentar novamente. Erros de formato, tamanho, leitura, decodificação e prévia são informados. A câmera pode exigir HTTPS ou localhost e permissão do visitante; se indisponível ou negada, a seleção de arquivo continua disponível.
- Após confirmação, mensagens do Assistente usam o logotipo oficial UCA e mensagens locais do visitante usam sua fotografia, com iniciais como alternativa visual se a imagem falhar. O avatar e as mensagens locais permanecem ao fechar e reabrir a janela; nome, foto e mensagens ficam somente na memória da página e desaparecem ao recarregá-la. Nenhum dado é enviado ao backend nem gravado no cadastro, na carteira ou no navegador.
- O envio adiciona mensagens somente à demonstração local, sem atendimento externo ou IA; o aviso visível informa essa limitação. As ações rápidas continuam desabilitadas. O esquema de cores do chat é bordô, dourado e branco, sem alterar outras áreas do site.
- Validação: `npm run test:assistente`, `npm run test:assistente:browser` (Chrome/Chromium disponível), `npm run typecheck` e `npm run build`. Verificar também no navegador seleção de arquivo real, orientação EXIF, formato inválido, câmera e permissão negada, cancelamento, troca, confirmação, avatar, fechamento/reabertura e larguras de 360, 768 e 1280 px.
