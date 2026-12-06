# Spec — Vídeos

> Baseline reversa do comportamento atual; não é uma proposta de mudança.

## Objetivo

Combinar vídeos editoriais locais com vídeos enviados por associados como links ou arquivos.

## Contrato funcional

- Registro: `id`, `title`, `url`, `description`, `createdAt`.
- Título obrigatório até 200 caracteres; descrição string até 1.000; URL até 2.048.
- Link exige HTTPS público, sem credenciais, IP ou localhost; aceita URL de YouTube reconhecida ou
  caminho terminado em `.mp4`.
- `GET /videos` é público; `POST /videos` requer sessão e CSRF. Não foram observadas rotas de
  edição/exclusão da coleção.
- `POST /videos/upload` recebe multipart (`file`, `title`, `description`), exige sessão e CSRF;
  aceita MP4/WebM/MOV de 1 byte a 50 MiB, com validação de MIME e assinatura.
- Arquivos são nomeados com UUID e armazenados fora do repositório. O URL público é
  `/video-files/{uuid}.{ext}`; o build copia somente arquivos referenciados.

## Critérios de aceite observados

1. Slider mantém a seleção ativa ao atualizar a lista, navega em ciclo e respeita movimento
   reduzido/aba oculta.
2. Links inválidos e arquivos incompatíveis são rejeitados.
3. Upload persiste metadados e arquivo; falhas limpam arquivo parcial.
4. Arquivo servido define tipo MIME, `nosniff` e CSP sandbox.
5. Snapshot inclui metadados permitidos e vídeo referenciado; build falha se o arquivo faltar.

Na página inicial, o slider apresenta texto e palco em colunas equilibradas em telas largas.
Até 1100 px, a apresentação passa a uma coluna; até 640 px, o palco precede o texto.
O fundo do slider usa tons sólidos associados ao vídeo; o palco vertical apresenta o vídeo
central e as prévias desfocadas acima e abaixo. Até 640 px, as setas ficam abaixo do palco.
A reprodução continua sob controle do visitante.
Durante a reprodução, o player ocupa temporariamente a seção, preservando a proporção do vídeo;
ao pausar, terminar ou falhar, retorna ao tamanho e à posição anteriores.

## Limites e rastreabilidade

- Vídeos editoriais e registros da API são fontes diferentes; metadados editoriais locais não são
  persistidos no MySQL.
- Evidência detalhada: [code-analysis.md](../../code-analysis.md),
  [server.js](../../../BackEnd/server.js), [video-validation.js](../../../BackEnd/video-validation.js),
  [video-uploads.js](../../../BackEnd/video-uploads.js).
