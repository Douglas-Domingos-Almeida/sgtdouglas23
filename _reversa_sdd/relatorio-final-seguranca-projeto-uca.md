# Relatório final de segurança — Projeto UCA

> Data: 2026-12-25. Nenhum serviço, dependência, credencial, banco de produção ou funcionalidade foi alterado. Não houve deploy, commit ou push. Esta etapa executou somente verificações read-only e criou documentação.

## Parecer

**DAST não executado:** não há URL de homologação autorizada e OWASP ZAP não está instalado no PATH. **Fortify SAST não executado:** `fcli`/`fortify` ausentes, sem sessão FoD/SSC e sem implementação registrada no conector disponível. **SCA atual: zero vulnerabilidades**. O SAST alternativo Semgrep foi executado separadamente e não substitui Fortify.

Recomendação: manter produção bloqueada e não declarar homologação web liberada. O backend isolado e as integrações preservadas têm evidência técnica; faltam URL autorizada, DAST e Fortify completo.

## 1. DAST e preparação de homologação

| Verificação | Resultado |
|---|---|
| URL autorizada | Ausente. `APP_ORIGIN`, `UCA_ASSISTENTE_API_BASE`, `STAGING_URL`, `HOMOLOGACAO_URL` e `VERCEL` não estão configurados no processo; [vercel.json](../vercel.json) não informa hostname. |
| OWASP ZAP | `zap`/`zap-baseline`, Docker e Podman ausentes no PATH; não foi localizado em caminhos comuns do Windows. |
| Execução | Nenhuma análise passiva ou ativa foi feita. Não foi usado preview local nem produção como alternativa. |

### Procedimento de instalação — somente após autorização

1. Confirmar URL, responsável, janela e escopo de homologação; usar somente dados sintéticos e credenciais de teste.
2. Baixar o instalador Windows 64 de ZAP 2.17.1 na [página oficial](https://www.zaproxy.org/download/); verificar checksum na página da release. A documentação oficial indica Java 17+ para Windows.
3. Instalar em ambiente autorizado e verificar `zap.bat`/versão; não instalar nesta etapa.
4. Para execução em contêiner, quando Docker estiver autorizado/disponível, usar a imagem oficial `ghcr.io/zaproxy/zaproxy:stable` e o baseline passivo `zap-baseline.py -t <URL-autorizada>`; referência: [ZAP baseline](https://www.zaproxy.org/docs/docker/baseline-scan/).
5. Executar passivo primeiro, depois ativo limitado após aprovação explícita: autenticação/autorização, notícias com/sem barra, upload sintético, Assistente e rotas administrativas; verificar HTTPS, headers, CORS e sessões. Não executar brute force, DoS, uploads reais ou testes destrutivos.

Nenhuma instalação foi feita. A disponibilidade de ferramenta e a autorização de URL continuam pendentes.

## 2. Fortify SAST e alternativa

| Ferramenta | Resultado |
|---|---|
| Fortify FoD/SSC | `fcli` e `fortify` ausentes; URLs e sessões não configuradas; conector disponível retornou “does not have an implementation registered”. Não houve scan Fortify. |
| CodeQL | Ausente no PATH. |
| Semgrep 1.190.0 | Executado separadamente nesta etapa, com métricas desligadas e regras públicas; não substitui Fortify. |

### Cobertura Semgrep

- JavaScript/TypeScript e alvos do backend: 89 arquivos rastreados, 230 regras executadas, 99,9% das linhas analisadas; 16 arquivos ignorados por exclusões.
- Python: 6 arquivos, 156 regras; 0 achados e 0 erros.
- Aviso CORS em [server.js:192](../BackEnd/server.js#L192): falso positivo confirmado por allowlist explícita e teste de CORS aprovado; [origin-policy.js:1–30](../BackEnd/origin-policy.js#L1), [server.test.js:161–174](../BackEnd/test/server.test.js#L161).
- Aviso parcial de parsing em [news.js:227](../js/news.js#L227): `node --check` passou; o literal regex é válido e o aviso é limitação do scanner. Não foi classificado como vulnerabilidade.
- Não há cobertura Fortify completa, análise de taint enterprise, DAST ou garantia de ausência de vulnerabilidades.

### Requisitos de instalação/licenciamento Fortify

1. Confirmar FoD ou SSC/ScanCentral, tenant/URL, aplicação/release, permissões e licença/entitlements de SAST.
2. Após autorização, instalar fcli pelo procedimento oficial: `npx @fortify/setup env init --tools=fcli:auto`; referência: [fcli](https://fortify.github.io/fcli/latest/).
3. Autenticar com `fcli fod session login` ou `fcli ssc session login`; não compartilhar tokens no chat.
4. Selecionar release/app e preparar pacote de código conforme a ferramenta; iniciar scan SAST e aguardar resultado. Nenhum comando de instalação, autenticação ou scan foi executado nesta etapa.

## 3. SCA

SCA foi reexecutado sem modificar dependências:

| Escopo | Resultado |
|---|---|
| npm raiz | 0 vulnerabilidades |
| npm backend | 0 vulnerabilidades |
| Python `.venv`, `pip-audit --local` | 0 vulnerabilidades |

SCA não comprova explorabilidade nem substitui DAST/SAST. Os SBOMs e versões corrigidas permanecem documentados em [relatorio-homologacao-final.md](./relatorio-homologacao-final.md).

## 4. Falhas preexistentes

| ID | Esperado / observado | Classificação |
|---|---|---|
| F02 | Objeto sem `bra`; observado `bra: 'TESTE'` | **Teste desatualizado**; comportamento intencional do contrato atual. [carteira-integracao.test.js:531](../BackEnd/test/carteira-integracao.test.js#L531), [carteira-api.js:537](../BackEnd/carteira-api.js#L537). CPF-only continua bloqueado em produção. |
| F03 | `GET /auth/users` anônimo esperado `401`; observado `410` | **Teste desatualizado e comportamento intencional**; rota legada desativada, sem consultar usuários. [server.test.js:176](../BackEnd/test/server.test.js#L176), [server.js:345](../BackEnd/server.js#L345). |
| F05 | `POST /auth/users` esperado `201`; observado `410` | **Teste desatualizado e comportamento intencional**; criação de contas legadas desativada. [server.test.js:236](../BackEnd/test/server.test.js#L236). |
| F06 | Preparação de troca de senha esperava `201` em `/auth/users`; observado `410` | **Teste desatualizado e dependência de rota intencionalmente desativada**; não alcança a troca. [server.test.js:303](../BackEnd/test/server.test.js#L303). |

Não há evidência de problema funcional novo ou vulnerabilidade nessas quatro falhas. F01 passou na homologação isolada por configuração explícita; não foi corrigido no código. A última suíte completa isolada foi **220/224**, com exatamente F02/F03/F05/F06 restantes. Nenhuma correção foi feita nesta etapa.

## 5. API oficial preservada

As **11 consultas reais anteriores** foram preservadas e não repetidas: todas HTTP 200. Evidência: [relatorio-homologacao-final.md](./relatorio-homologacao-final.md).

- Filtros: 3 gêneros, 50 provas M55 e 16 categorias W.
- Sugestões `Silva`: 12; desempenho da primeira sugestão: 11 registros.
- 100m M55 2026: melhor marca 33, todas 59; W55 melhor 16.
- `ano=todos` literal: 0; omissão de `ano`: 248; `page=2`: os mesmos 248.
- Limites: não há total/páginas confiáveis, cobertura integral não é garantida e payloads reais contêm campos pessoais que o cliente exclui antes do cache/Gemini. Nenhuma chamada desnecessária foi feita nesta etapa.

## 6. Riscos residuais e recomendação

- DAST e Fortify SAST completos continuam pendentes; não declarar segurança completa.
- Autenticação de membros por data de nascimento/BRA e MFA administrativo permanecem riscos residuais preexistentes.
- F02/F03/F05/F06 são divergências de testes/contratos legados; não foram corrigidas automaticamente.
- A API oficial não garante cobertura integral nem paginação confiável; a implementação preserva avisos de parcialidade.
- **Homologação:** backend isolado e integrações estão tecnicamente validados; homologação web/segurança não liberada sem URL autorizada e ferramentas.
- **Produção:** permanece bloqueada até aprovação formal, DAST autorizado e decisão sobre Fortify/licenciamento.

Aguardando autorização humana para instalar ZAP/Fortify, informar URL autorizada ou executar qualquer alteração adicional.
