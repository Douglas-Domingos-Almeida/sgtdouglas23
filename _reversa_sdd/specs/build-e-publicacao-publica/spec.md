# Spec — Build e publicação pública

> Baseline reversa do comportamento atual; não é uma proposta de mudança.

## Objetivo

Gerar um site estático somente leitura com dados explicitamente permitidos e assets necessários.

## Contrato funcional

- `npm run build` gera a versão conectada à API; `npm run build:public` ativa `public-snapshot`.
- Exporta `depoimentos`, `competicoes`, `noticias`, `videos`, `fotos` para `dist/dados/*.json`.
- Cada coleção usa whitelist própria; notícia respeita a regra de visibilidade do backend.
- Copia vídeos editoriais e arquivos enviados referenciados; arquivo inválido/ausente falha o build.
- No snapshot, `UcaAdminAuth` não consulta sessão, omite cookies, bloqueia escritas e lê os JSONs.
- `vercel.json` configura `npm run build:public` e saída `dist`; README descreve build local e
  publicação da pasta.

## Critérios de aceite observados

1. Não exportar tabela de associados, configuração, sessões ou coleção completa.
2. Rejeitar dados malformados em vez de emitir snapshot parcial.
3. Rascunhos e agendamentos futuros não aparecem na exportação.
4. Modificações locais/agendadas exigem novo build e publicação para refletirem no snapshot.
5. `npm run test:public` valida projeções, filtro de notícias e cópia de vídeos.

## Riscos e decisões em aberto

- Build remoto na Vercel precisa alcançar MySQL e diretório de uploads; configuração remota
  correspondente não foi identificada.
- `MysqlStore.initialize()` pode criar tabelas e importar `BackEnd/db.json` se não houver marcador
  de migração. Build não é estritamente somente leitura.
- Definir se deploy é prebuilt (build local e upload de `dist`) ou build remoto com dados acessíveis.
- Evidência detalhada: [code-analysis.md](../../code-analysis.md),
  [vite.config.js](../../../vite.config.js), [public-snapshot.js](../../../scripts/public-snapshot.js),
  [vercel.json](../../../vercel.json), [README.md](../../../README.md).
