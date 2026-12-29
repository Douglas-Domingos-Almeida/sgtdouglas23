# Avaliação de segurança e pré-produção — Assistente UCA

Data: 29/12/2026. Escopo: estado atual do repositório e da versão funcional homologada. A correção aprovada alterou a autenticação de membros e seus textos; esta etapa também tornou equivalente e analisável a expressão de comentários em notícias. A integração oficial, o histórico individual e o link `Consultar Ranking Brasil` foram preservados.

## Consolidação da versão homologada

| Critério | Parecer |
|---|---|
| Homologação funcional | **Aprovada**: 486/486 testes; Chrome em quatro resoluções; TypeScript aprovado. |
| Análises estáticas e dependências | **Aprovadas no escopo executado**: Semgrep sem erros de parsing; CORS triado como falso positivo e três avisos exclusivos do skill local; npm e os 15 pins Python com zero vulnerabilidades. Não equivale a certificação Fortify/SAST completa. |
| Migração de autenticação | **Validada** em ambiente sintético: primeiro acesso, senha individual, rejeição de BRA legado e preservação de contas/senhas existentes. Migração operacional de contas sem senha permanece pendente. |
| DAST | **Pendente**: sem URL de homologação autorizada nem ZAP disponível; não executado. |
| MFA administrativo | **Pendente**: análise de viabilidade documentada; implementação não aprovada nem realizada. |
| Liberação para produção | **Não autorizada**. Nenhum deploy foi realizado. |

Referência Git: `homologacao-assistente-uca-20261229` (tag anotada; sem sobrescrita). O commit anterior à consolidação era `fd4638d7b5228eb18901496e9ce74e357bacb23f`; a tag identifica o commit que contém esta consolidação. Para registrar o hash exato, use `git rev-list -n 1 homologacao-assistente-uca-20261229`. O índice de resultados reproduzíveis está em [HOMOLOGACAO-RESULTADOS-20261229.json](HOMOLOGACAO-RESULTADOS-20261229.json); o relatório funcional está em [HOMOLOGACAO-FINAL-ASSISTENTE-UCA.md](HOMOLOGACAO-FINAL-ASSISTENTE-UCA.md).

## Parecer técnico

Esta avaliação não autoriza deploy nem declara segurança integral. A regressão funcional, SCA npm/Python e SAST foram executadas. O achado de autenticação de membros foi corrigido após aprovação explícita do usuário; a migração operacional de contas sem senha, MFA administrativo e DAST autorizado continuam pendentes.

## Escopo e ferramentas

- Aplicação: Assistente UCA, handler Vercel, roteador/serviço esportivo e cache/limite; autenticação, autorização, sessão, logs e variáveis de ambiente da API UCA; carteira ABRAM como superfície de dados pessoais relacionada.
- Inventário: `npm ls --all --json` e `npm sbom --sbom-format=cyclonedx --package-lock-only` para raiz e `BackEnd`; `pip list --format=json` para o `.venv`.
- SCA: `npm audit --json` na raiz e no backend; `npm audit --omit=dev --json` na raiz. Inventários e evidências foram gerados fora do repositório.
- SAST: Semgrep Community 1.190.0 instalado somente na sessão, com `--metrics=off --disable-version-check`; `fortify` e `fcli` não disponíveis no PATH.
- DAST: OWASP ZAP não executado; URL autorizada e ferramenta não disponíveis. Não foi feita varredura ativa, carga, brute force nem modificação de dados reais.

## SCA e dependências

| Escopo | Resultado comprovado |
|---|---|
| npm raiz | 218 componentes no SBOM CycloneDX 1.5; auditoria: 0 vulnerabilidades, incluindo desenvolvimento e dependências opcionais. |
| npm backend | 137 componentes no SBOM CycloneDX 1.5; auditoria: 0 vulnerabilidades. |
| npm raiz com `--omit=dev` | Comando executado: 0 vulnerabilidades. O npm 11.19.1 ainda reportou 69 produção, 143 desenvolvimento e 63 opcionais nos metadados; não afirmar exclusão completa de desenvolvimento a partir desse contador. |
| Python | Inventário atual: 15 pacotes instalados no `.venv`; `pip 24.0` foi atualizado para `26.2.2`. Auditoria explícita dos 15 pins com `--disable-pip --no-deps`: 0 vulnerabilidades. `setuptools 84.1.0` consta no manifesto e não teve achados. |

As versões instaladas incluem `vite 7.3.8`, `mysql2 3.25.0`, `body-parser 1.20.9` e `react 19.3.1`. A auditoria atual não reproduziu os advisories anteriores de Vite, `mysql2` e `body-parser`; não se deve presumir que todas as versões anteriores foram corrigidas por esta etapa, pois nenhum pacote foi alterado.

Python: `pip-audit 2.10.1 --local` e `-r requirements-atletismo.txt` retornaram zero, mas cobriram somente 8 dependências cada e omitiram pacotes do inventário completo. A auditoria explícita de todos os 15 pins com `--disable-pip --no-deps` cobriu os 15, inclusive `requests` e `defusedxml`, e retornou zero após a atualização. Antes da atualização, encontrou 12 registros, correspondentes a 6 IDs únicos no `pip 24.0`:

| Advisory | Fix mínimo informado | Alcance |
|---|---:|---|
| CVE-2025-8869 / GHSA-4xh5-x5gv-qwph | 25.3 | Extração de tar com fallback vulnerável; Python 3.11.9 do `.venv` implementa PEP 706, mitigando essa variante. |
| CVE-2026-1703 / GHSA-6vgw-5pg2-w6jp | 26.0 | Extração de wheel malicioso fora do diretório de instalação, com alcance limitado. |
| CVE-2026-3219 / GHSA-58qw-9mgm-455v | 26.1 | Arquivo concatenado tar/ZIP pode ser instalado de forma ambígua. |
| CVE-2026-6357 / GHSA-jp4c-xjxw-mgf9 | 26.1 | Importação de módulo recém-instalado durante self-update. |
| CVE-2026-8643 / GHSA-wf93-45jw-7689 | 26.1.2 | Entry points tratados como caminhos; possível escrita fora do diretório. |
| CVE-2026-13346 / GHSA-qwm4-qh6w-59xr | 26.2 | URLs duplamente codificadas de índice malicioso; exige índice não confiável e é especialmente relevante para `pip download --only-binary`. |

O pip-audit não forneceu severidade. `pip 26.2.2` foi instalado somente no `.venv` do projeto (Python 3.11.9); `pip check` retornou `No broken requirements found`. Os 15 pacotes pinados, incluindo `pip`, tiveram zero advisories na auditoria final. Não houve alteração do manifesto nem da aplicação; recomenda-se usar índices confiáveis e repetir a auditoria em CI.

## SAST

- JavaScript/TypeScript: 101 arquivos rastreados por Git, 80 regras executadas, 100% das linhas analisadas e zero erros de parsing. Um aviso CORS em `BackEnd/server.js:192` foi triado como falso positivo: o header reflete origem somente após `allowedOrigins.has(...)` (`BackEnd/server.js:186–193`; `BackEnd/origin-policy.js:16–32`), e o teste de CORS passou.
- Python: 11 arquivos rastreados, 156 regras, 100% das linhas analisadas, zero achados e zero erros.
- A reexecução completa com 30 s terminou sem erros de parsing: `js/news.js:227` foi corrigido por escape equivalente `\x21` para o `!` em `<!--`; o parser do Semgrep confundia o literal do comentário HTML dentro da expressão regular. `node --check` e teste de resumo passaram; comportamento de remoção de comentários e fallback foi preservado. O script do skill Impeccable (`.agents/skills/impeccable/scripts/live-browser.js`) gerou três avisos de `postMessage('*')` em linhas 12539, 12566 e 12719; são mensagens de controle da ferramenta local, não código da aplicação nem da API. Não foram alterados.
- Não foi executado Fortify SAST, pois `fortify` e `fcli` não estavam no PATH. Semgrep não substitui varredura Fortify, revisão de taint completa ou cobertura de todos os caminhos.
- Após a correção aprovada, a reexecução direcionada de `BackEnd/associados-auth.js` e `BackEnd/server.js` executou 73 regras e manteve somente o aviso CORS já triado como falso positivo.
- CORS: `isAdminOrigin` exige `allowedOrigins.has(request.headers.origin)` antes de refletir o header; a configuração de origem exige URL válida e a origem adicional só é permitida em loopback fora de produção. O teste `CORS aceita as duas origens locais configuradas e rejeita outras` passou. O aviso Semgrep é falso positivo neste fluxo.

## Vulnerabilidades e riscos

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟡 MEDIUM | `BackEnd/associados-auth.js` | 25-36 (estado inicial) | Dados cadastrais conhecidos (data de nascimento e BRA) permitiam obter sessão `member` e alterar conteúdo público. **Corrigido**: agora exige senha individual da carteira; o fluxo não concede `admin`. | 9/10 |

Evidência original: a consulta comparava data de nascimento e BRA; o login emite cookie e CSRF em `BackEnd/server.js:290–334`; o middleware autoriza mutações de `member` em `BackEnd/server.js:357–372`. O servidor escuta em loopback; não foi comprovada exposição externa nem acesso de terceiros aos dados cadastrais. A correção reutiliza `carteira_accounts` e `verifyPassword` (scrypt), mantém a data como identificador e exige senha individual de pelo menos 10 caracteres. Se houver mais de uma conta com a mesma data, somente uma senha correspondente única é aceita; duplicidade não autentica. BRA, inclusive o reservado, nunca é senha. A tabela existente foi confirmada em `ABRAM_SC` por consulta read-only; nenhuma credencial nem dado real foi alterado.

Migração operacional: membros que já ativaram senha na carteira podem usar a mesma senha no Acesso UCA; membros sem senha devem concluir o primeiro acesso existente (BRA, cinco últimos dígitos do CPF e código enviado ao e-mail validado pela UCA). A API principal usa `CARTEIRA_DATABASE` quando configurado, ou `ABRAM_SC` por padrão, e falha fechada com `503` se a tabela/permissão estiver ausente. Não foi criada tabela nem conta automaticamente. A ativação depende da administração vincular o e-mail com `POST /admin/associados/:id/email` e de SMTP/configuração da carteira. A política foi alterada somente após aprovação explícita do usuário.

Validação sintética desta etapa: o teste de primeiro acesso agora confirma BRA, cinco dígitos do CPF, e-mail e código; após ativação, a mesma credencial autentica no Acesso UCA. BRA como senha continua rejeitado, código reutilizado retorna `401`, e repetir o primeiro acesso depois da ativação não envia novo e-mail nem altera a senha existente. Foram usados somente schemas temporários e dados sintéticos; nenhuma conta real foi alterada.

Riscos residuais e controles:

- O BRA reservado não concede mais administração; a conta administrativa usa scrypt e comparação em tempo constante (`BackEnd/associados-auth.js:8–36`). MFA administrativo continua ausente e é recomendação separada.
- Mensagens e histórico são redactados para CPF, e-mail e telefone nas rotas esportiva e documental, mas não nas rotas geral, calendário e associações (`BackEnd/assistente-service.js:552–558`). Se o visitante colar dados pessoais em pergunta geral, eles podem chegar ao Gemini. O nome e a foto de perfil não são enviados pelo frontend (`src/components/AssistenteUca.tsx:47–50, 390–399`). Recomenda-se redigir antes de qualquer envio ao provedor e documentar retenção, sem alterar o ranking.
- O chat registra metadados e IDs de requisição validados, sem prompt ou credenciais (`BackEnd/assistente-service.js:282–295, 586–605`). A API geral registra objeto de erro no servidor (`BackEnd/server.js:916–929`); logs de produção não foram inspecionados. Recomenda-se validar redaction e retenção no ambiente autorizado.
- A API esportiva fixa origem e endpoints, bloqueia redirecionamentos, usa `credentials: omit`, timeout de 5 s e limite de 2 MiB; o payload remove nascimento e notas livres antes do cache/Gemini (`BackEnd/assistente-resultados.js:43–53, 235–275`). Não há nova vulnerabilidade identificada nessa integração.
- A variante `/noticias/:id/` já aplica a mesma projeção pública da rota sem barra; rascunhos e notícias futuras não são retornados (`BackEnd/server.js:636–646`). O alerta anterior de notícias foi corrigido e não foi reaberto.
- O snapshot projeta campos públicos e a planilha de associados é bloqueada no Vite e excluída da cópia do build (`scripts/public-snapshot.js:15–22`; `vite.config.js:32–35, 92–105`). Não foi verificada exposição por proxy ou hospedagem.
- `vercel.json` não informa hostname; a configuração de produção, HTTPS, headers e limites externos não foi verificada. `APP_ORIGIN`, `STAGING_URL`, `HOMOLOGACAO_URL`, `UCA_ASSISTENTE_API_BASE` e as variáveis de Gemini/Upstash estavam ausentes no processo consultado; isso não prova ausência no ambiente de deploy.

## MFA administrativo — viabilidade e impacto

Não foi alterada a autenticação administrativa. A API principal usa `ADMIN_USERNAME`/`ADMIN_PASSWORD_HASH` ou arquivo local e cria sessão imediatamente após a senha; `admin-config.js` só aceita usuário e hash scrypt, e as sessões atuais ficam em memória (`BackEnd/server.js:264–344`). A carteira tem fluxo separado de senha administrativa e código por e-mail; não deve ser confundido com MFA do Acesso UCA principal.

Opção recomendada: TOTP (RFC 6238) por administrador, com segredo cifrado/armazenado fora do repositório, enrolamento autenticado, códigos de recuperação de uso único e janela/replay controlados. Impacto: adaptar configuração/CLI de setup, criar desafio pendente sem emitir cookie/CSRF antes do segundo fator, alterar UI e testes, e definir recuperação segura. WebAuthn/passkeys é alternativa mais resistente a phishing, mas exige origem HTTPS, política de dispositivos e fluxo de recuperação; não é recomendável sem ambiente de implantação definido. O fluxo de e-mail da carteira pode informar o desenho, mas não deve ser reutilizado como MFA do administrador principal sem aprovação e isolamento de contas. Não houve alteração de política ou dependência nesta etapa.

## Regressões

| Comando | Resultado |
|---|---:|
| `npm test` | 486/486 após a correção: Assistente 207, backend 268, Central/navegação 7 e notícias 4; nenhum ignorado. |
| `npm run typecheck` | TypeScript passou. |
| `npm run test:assistente:browser` | Chrome passou em 360×640, 667×375, 768×1024 e 1280×720. A abertura inicial falhou em tentativas isoladas com espera de 30 s; o teste agora aguarda até 90 s para a renderização inicial do Vite/React, sem alterar asserts ou comportamento da aplicação. |
| `node --test scripts/registration-access.test.js` | 17/17 passaram; rótulos e comportamento de acesso preservados. |
| `node --test scripts/news-carousel-autoplay.test.js` | 4/4 passaram; remoção de comentários multilinha e fallback de resumo preservados. |
| Python após `pip 26.2.2` | 7 testes de importação/resultado e 2 do leitor ODS passaram; `pip check`: `No broken requirements found`. |
| `git diff --check` | Sem erros; avisos LF/CRLF de arquivos preexistentes do skill Impeccable, não alterados nesta etapa. |

## Plano DAST autorizado

1. Obter URL explícita de homologação, responsável, janela e escopo; separar site público, função Vercel, API administrativa e carteira. Nenhuma variável `APP_ORIGIN`, `STAGING_URL`, `HOMOLOGACAO_URL` ou `UCA_ASSISTENTE_API_BASE` estava definida no processo consultado; `vercel.json` não informa hostname.
2. Usar OWASP ZAP baseline passivo em ambiente autorizado, com conta sintética e tráfego mínimo; registrar status, headers, cookies, CORS, CSRF e contratos, sem CPF, nascimento, tokens ou credenciais.
3. Em etapa separadamente aprovada, testar origem não permitida, ausência de sessão/token CSRF, permissões `admin`/`member`, mutações anônimas e limites do chat. Não executar brute force, DoS, carga, escrita em dados reais ou ataques destrutivos.
4. Verificar HTTPS e redirecionamentos no proxy, `SameSite=Strict`, `HttpOnly`, `Secure`, cache de dados privados e headers de segurança. Não inferir configuração de produção a partir do loopback.

## Pendências

- DAST: aguarda URL e janela de homologação autorizadas, além de ZAP disponível.
- Análise de segurança: a correção do achado de autenticação de membros foi aprovada e implementada; a migração operacional das contas sem senha continua pendente.
- SAST: parsing de `js/news.js:227` fechado; o aviso CORS permanece triado como falso positivo e os três avisos restantes são exclusivos do script local do skill Impeccable.
- SCA Python: pendência fechada no `.venv` com `pip 26.2.2`; repetir em CI e manter inventário pinado e índices confiáveis.
- MFA administrativo: análise concluída; implementação depende de aprovação separada.
- Produção: não liberar deploy com base apenas em testes funcionais ou auditoria de dependências.

## Arquivos da correção aprovada

- `BackEnd/associados-auth.js`: autenticação de membros por senha individual da carteira; rejeição de BRA legado e duplicidade.
- `BackEnd/server.js`: resposta `503` quando a migração/permissão da carteira está indisponível.
- `BackEnd/test/associados-auth.test.js`, `BackEnd/test/carteira-integracao.test.js`, `BackEnd/test/server.test.js`: regressões da correção e integração sintética com a carteira.
- `index.html`, `html/index.html`, `scripts/registration-access.test.js`: orientação de senha/ativação sem mudar o visual ou os fluxos homologados.
- `js/news.js`, `scripts/news-carousel-autoplay.test.js`: escape equivalente para análise SAST e teste de preservação do resumo.
- `package.json`: inclui os testes de notícias na regressão padrão.
- `scripts/assistente-browser.test.js`: espera inicial ampliada para 90 s após falhas de abertura em ambiente compartilhado; nenhuma assertiva foi removida.
- `README.md`: migração, configuração e impacto operacional.
- `docs/AVALIACAO-SEGURANCA-PRE-PRODUCAO.md`: este relatório.
