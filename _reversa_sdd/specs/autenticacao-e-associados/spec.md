# Spec — Autenticação e associados

> Baseline reversa do comportamento atual; não é uma proposta de mudança.

## Objetivo

Autenticar associados existentes, autorizar mutações de conteúdo e permitir que somente
administradores incluam novos associados.

## Contrato funcional

- Login compara exatamente `D. NASC` e `BRA` em `ABRAM_SC.Associados`; BRA reservado determina
  `admin`, demais registros determinam `member`.
- Sessão em memória com validade de oito horas; cookie `HttpOnly`, `SameSite=Strict`, `Secure` em
  produção. A sessão retorna `csrfToken`; mutações verificam `Origin` e `X-CSRF-Token`.
- Login limitado a cinco tentativas por janela de 15 minutos e endereço de origem.
- `GET /auth/session`, `POST /auth/login`, `POST /auth/logout`.
- `POST /associados` exige papel `admin`; valida nome, data, BRA e UF e rejeita duplicidade.
- Rotas antigas `/auth/password` e `/auth/users...` respondem `410`.

## Critérios de aceite observados

1. Login inválido não expõe se usuário ou senha falhou; sessão válida retorna papel e CSRF.
2. Mutações sem sessão retornam `401`; CSRF/origem inválidos retornam `403`.
3. `member` pode operar as mutações de conteúdo implementadas, mas não cadastrar associado.
4. `admin` cadastra membro; BRA duplicado retorna conflito e falha de inserção reverte transação.
5. Logout remove sessão; reinício do processo invalida sessões existentes.

## Risco e limites

- Data de nascimento e BRA não são credenciais secretas. O README recomenda não expor a
  autenticação publicamente até adoção de credenciais individuais fortes.
- A planilha importada não sincroniza atualizações automaticamente.
- Testes de integração legados ainda esperam CRUD de contas SQLite que o servidor atual desativou.
- Evidência detalhada: [code-analysis.md](../../code-analysis.md),
  [server.js](../../../BackEnd/server.js), [associados-auth.js](../../../BackEnd/associados-auth.js),
  [associados-registration.js](../../../BackEnd/associados-registration.js).
