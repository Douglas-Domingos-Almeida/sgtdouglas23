# Problema do debate

- Bug: `BUG-20261215-AAFI`, #5, contexto `abram-carteira`.
- Modo: `repair`.
- Solvers: 3 locais.
- Rodadas: 2, sem parada antecipada.
- Criação: 2026-12-15.
- Visibilidade: restrita. Nenhum dado pessoal, código real ou material será enviado a harness externo.
- Estado: nenhum teste, autenticação ou backend foi alterado.

## P: fatos e objetivo

O usuário aprovou o comportamento pretendido: associado inicia com CPF, recebe um código temporário somente no e-mail validado do cadastro e confirma esse código para acessar a própria carteira. Não deve usar BRA nem senha individual.

Evidências atuais:

- A interface envia BRA/senha ao login recorrente. O primeiro acesso exige BRA e cinco dígitos do CPF, depois código e criação de senha (`js/carteira.js`, `index.html`).
- O backend localiza o associado por BRA; a carteira permite apenas sessão `password` (`BackEnd/carteira-api.js`).
- Há código de seis dígitos com geração criptográfica, HMAC, expiração de dez minutos, tentativas limitadas e rate limit. O fluxo genérico por e-mail emite sessão `email_code`, atualmente recusada pela rota da carteira.
- O schema atual permite `auth_method` `email_code` e `password` (`BackEnd/carteira-schema.sql`).
- Consulta de carteira somente por CPF é opt-in e restrita a testes locais; o servidor a recusa em produção (`BackEnd/carteira-server.js`).
- A spec efetiva não define CPF + código como fluxo normal da carteira; o adendo `bug-BUG-20261211-VPXS-v001.md` não permite substituir autenticação por consulta CPF-only em produção.
- O serviço local não estava ouvindo na porta 3001; a página apresentava o formulário antigo, mas os botões estavam desabilitados. Nenhum dado foi submetido.

## Restrições

- Preservar autenticação administrativa e autorização de sessão.
- Não habilitar consulta CPF-only em produção.
- Evitar enumeração de associados, código reutilizado/expirado, acesso com código emitido para outro associado e exposição de dados antes da autenticação.
- Manter rate limit, respostas genéricas, cookie seguro, validade da sessão, CSRF nas mutações, `no-store` e ausência de CPF/código/segredo em logs.
- Considerar sessões existentes e impedir que sessões emitidas por autenticação genérica por e-mail ou pelo fluxo antigo BRA/senha ganhem acesso à carteira por acidente.
- Qualquer alteração no projeto exige aprovação de diff; a spec original e o adendo vigente são imutáveis.
- Preferir testes sintéticos sem MySQL real; não executar testes que alterem banco persistente sem gate específico.

## Rubrica congelada do juiz

1. Elimina a causa raiz: CPF + código no e-mail validado é o único fluxo normal de associado para a carteira.
2. Menor mudança coerente, com separação explícita entre login de associado, códigos genéricos por e-mail e login administrativo.
3. Preserva verificações de identidade/ownership, anti-enumeração, expiração, uso único, limite de tentativas, sessões e proteção de dados.
4. Considera migração e sessões já emitidas; não cria acesso retroativo por métodos antigos.
5. É reversível e mantém a consulta CPF-only fora de produção.
6. Define testes sintéticos de reprodução e regressão sem depender de dados reais.
7. Identifica impactos no adendo/spec sem alterar arquivos originais e reconhece que o veredito de spec cabe ao usuário.
