# Projeto Interface IA – Projeto UCADesenvolver uma interface inicial de chat com Inteligência Artificial (IA), tomando como referência visual e funcional plataformas como ChatGPT, Claude e Grok. A interface deverá proporcionar uma experiência de conversação simples, intuitiva e agradável, servindo como base para a futura implementação do assistente virtual da UCA.

## Aspectos Visuais

A interface deverá apresentar um design moderno, elegante e intuitivo, com predominância das cores verde-escuro, branco e cinza-claro, seguindo a identidade visual da UCA.

O painel de conversação deverá possuir cantos arredondados, bordas suaves e sombreamento discreto.

1. Cabeçalho:

Fundo verde-escuro.

No lado esquerdo, um ícone de balão de conversa.

Ao lado, o título "Assistente UCA", em destaque, e o subtítulo "Tire suas dúvidas sobre a UCA Master".

No lado direito, indicador de status "Online", acompanhado de um ponto verde.

Botão de menu com três pontos verticais.

Botão de fechamento (X).

2. Mensagem de boas-vindas:

Posicionada logo abaixo do cabeçalho.

Apresentada em um balão de fundo cinza-claro, com cantos arredondados.

Texto: "Olá! 👋 Sou o Assistente UCA. Como posso ajudar você hoje?"

Utilizar fonte de fácil leitura, com tamanho confortável e boa distribuição do texto.

3. Botões de ações rápidas:

Posicionados abaixo da mensagem de boas-vindas.

Distribuídos em duas colunas e duas linhas (grade 2 × 2).

Todos os botões deverão possuir dimensões padronizadas, altura proporcional, cantos arredondados e espaçamento uniforme.

Cada botão deverá apresentar um ícone à esquerda e seu respectivo texto.

Opções disponíveis:

Como me inscrever?

Calendário de competições.

Categorias e idades.

Falar com a equipe.

O primeiro botão deverá receber destaque visual, utilizando fundo verde e texto branco. Os demais deverão apresentar fundo branco, contorno verde e texto verde-escuro.

4. Campo de digitação e envio:

Posicionado na parte inferior do painel.

Campo de texto horizontal, amplo, com fundo cinza-claro e cantos arredondados.

Placeholder: "Digite sua pergunta..."

Botão de envio à direita, com fundo verde, formato arredondado e ícone branco de avião de papel.

Campo e botão deverão permanecer alinhados e apresentar dimensões proporcionais.

5. Espaçamento e dimensionamento:

Distribuir os elementos de maneira equilibrada, evitando espaços vazios excessivos.

Manter margens internas confortáveis.

Garantir proporção adequada entre cabeçalho, mensagens, botões e campo de digitação.

Padronizar altura, largura, bordas e espaçamentos dos botões de ação.

6. Responsividade:

Adaptar a interface para computadores, tablets e smartphones.

Em telas menores, reorganizar os botões de ação para evitar textos comprimidos ou elementos sobrepostos.

Preservar a facilidade de utilização por toque em dispositivos móveis.



## Aspectos Técnicos

1. Tecnologias utilizadas

O projeto deverá utilizar a seguinte stack tecnológica:

Vite como ferramenta de desenvolvimento e build.

React para construção da interface.

TypeScript para tipagem e segurança do código.

Tailwind CSS para estilização dos componentes e layout.

2. Organização e arquitetura dos componentes

Os componentes da interface deverão ser organizados na pasta src/components.

Manter uma estrutura de arquivos clara, modular e de fácil manutenção.

Priorizar a reutilização de componentes sempre que aplicável.

Evitar duplicação desnecessária de componentes, estruturas e estilos.

Separar adequadamente a estrutura visual, a lógica de funcionamento e os estilos, respeitando as boas práticas do React.

3. Campo de entrada de mensagens

O campo de entrada deverá permitir a digitação de textos em múltiplas linhas (multiline).

Adotar comportamento semelhante ao campo de mensagens do ChatGPT.

O campo deverá aumentar automaticamente sua altura conforme a quantidade de texto digitado.

A expansão deverá ocorrer sem comprometer o alinhamento dos demais elementos da interface.

4. Botão de envio

Nesta primeira versão, o botão de envio terá apenas comportamento visual, sem integração com backend.

Permanecer desabilitado enquanto o campo de entrada estiver vazio.

Ser habilitado automaticamente quando houver conteúdo digitado.

Ao ser clicado, não deverá executar nenhuma ação, enviar mensagens ou realizar consultas.

Implementar apenas os estados visuais de habilitado e desabilitado.

5. Responsividade

A interface deverá ser desenvolvida seguindo a abordagem Mobile First, considerando desde o início a adaptação para diferentes tamanhos de tela.

Garantir compatibilidade visual com smartphones, tablets e computadores.

Adaptar dimensões, espaçamentos, tipografia e posicionamento dos componentes conforme a largura disponível.

Evitar rolagem horizontal, sobreposição de elementos e cortes de conteúdo.

Preservar a usabilidade e a identidade visual em todos os dispositivos.

6. Limitações funcionais da primeira versão

Nesta etapa, o projeto deverá contemplar exclusivamente a construção da interface visual (Front-end).

Não implementar integração com inteligência artificial.

Não implementar comunicação com servidores ou APIs.

Não implementar banco de dados.

Não executar consultas ou pesquisas.

Não desenvolver funcionalidades de backend.

Os botões de ações rápidas deverão ser apresentados visualmente, sem necessidade de executar funcionalidades nesta etapa.

O objetivo é entregar uma primeira versão visualmente completa, responsiva e estruturalmente organizada, preparada para receber funcionalidades e integrações em etapas futuras.
