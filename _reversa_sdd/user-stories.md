# Histórias de usuário inferidas

> Histórias reconstruídas a partir da UI/API atual. Não substituem validação com usuários nem
> definem funcionalidades futuras.

## Notícias

- Como visitante, quero filtrar notícias por texto, ano e categoria para encontrar matérias.
- Como associado autenticado, quero cadastrar, editar, agendar ou excluir notícia para manter o
  conteúdo editorial.
- Como visitante do snapshot, quero ler somente notícias publicáveis sem acesso a rascunhos ou
  dados internos.

## Competições

- Como visitante, quero navegar pelas competições nacionais e internacionais e ver datas/status
  para descobrir os próximos eventos.
- Como associado autenticado, quero cadastrar, corrigir ou excluir competição para manter os
  carrosséis atuais.

## Depoimentos e fotos

- Como visitante, quero pesquisar depoimentos e abrir o detalhe para conhecer histórias de atletas.
- Como associado autenticado, quero manter depoimentos e fotos da galeria através de formulários
  protegidos.
- Como visitante, quero navegar na galeria usando teclado ou toque, com autoplay que respeite
  movimento reduzido.

## Vídeos

- Como visitante, quero assistir vídeos editoriais e vídeos cadastrados.
- Como associado autenticado, quero publicar link HTTPS elegível ou enviar arquivo aceito, sem
  expor caminhos locais ou dados privados.

## Autenticação e associados

- Como associado, quero autenticar-me para realizar operações administrativas de conteúdo.
- Como administrador, quero cadastrar um associado após validação e prevenção de BRA duplicado.
- Como operador, quero receber indicação clara de sessão/erro sem expor credenciais ou segredos.

## Resultados históricos

- Como visitante, quero filtrar rankings e consultar o histórico de um atleta.
- Como responsável pelo ETL, quero carregar resultados de forma repetível e transacional.
- Como responsável por reconciliação, quero revisar pendências e candidatos antes de associar
  resultados ambíguos a um atleta.

## Publicação

- Como operador, quero publicar um snapshot filtrado e reproduzível sem conceder escrita ao site
  estático.
- Como operador, quero que build falhe claramente quando uma coleção ou arquivo referenciado
  estiver ausente.

## Lacunas para validação de produto

- Comentários dos depoimentos são locais e efêmeros; não há requisito confirmado para persistência.
- O modelo de autenticação atual contém risco explicitamente documentado; não é uma recomendação de
  produto.
- A revisão de pendências do ETL não possui interface web identificada.
