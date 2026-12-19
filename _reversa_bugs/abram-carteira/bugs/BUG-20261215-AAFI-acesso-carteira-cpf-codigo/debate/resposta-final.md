---
protocol_version: 1
debate_id: BUG-20261215-AAFI-r2
bug_id: BUG-20261215-AAFI
role: judge
engine: local
round: 2
status: ok
started_at: "2026-12-15"
finished_at: "2026-12-15"
---

## Vencedora

Proposta A. Ela oferece a estratégia mais completa e coerente com o requisito: desafio dedicado de CPF+OTP, sessão exclusiva para esse método e corte explícito dos caminhos antigos de associado. A escolha não aprova a spec: há uma lacuna, pois a spec vigente não define CPF+OTP e o adendo atual não permite CPF-only em produção. Recomenda-se um novo adendo, sujeito à aprovação humana.

## Síntese da estratégia

Aceitar **somente CPF** para iniciar o fluxo; enviar o código temporário apenas ao e-mail validado cadastrado; confirmar o desafio e liberar somente a carteira da conta correspondente. Sem BRA, senha individual ou acesso à carteira por sessão genérica. Separar esse fluxo dos códigos genéricos e do login administrativo.

No corte, bloquear os métodos antigos de associado e revogar suas sessões, sem conversão ou janela de compatibilidade. Preservar o acesso administrativo e não apagar hashes ou contas.

## Enxertos úteis

- **Proposta B:** explicitar tratamento não enumerável para falhas de envio, invalidar desafios em reset, assegurar `no-store` e avaliar identificações ambíguas e ausência de e-mail validado. Definir o significado de “e-mail validado” e a confirmação genérica de endereço como decisões do adendo.
- **Proposta C:** considerar respostas `410` para endpoints antigos, atualizar o harness sintético e cobrir falhas de ordem entre migração e código, rollback e diferenças de tempo no envio. Descartar integralmente qualquer exigência de BRA.

## Justificativa pelos critérios

1. **Elimina a causa:** institui CPF+OTP como único fluxo normal de associado; não depende do OTP genérico recusado pela carteira.
2. **Menor mudança coerente e separação:** usa tabela e método de sessão dedicados, separa códigos genéricos e preserva o login admin.
3. **Identidade e proteções:** vincula desafio a conta e e-mail validado, revalida na confirmação transacional e consome atomicamente. Inclui expiração, tentativas, uso único, troca de e-mail, ownership, limites e proteção de dados nos testes.
4. **Migração e sessões:** prevê corte, revogação das sessões antigas de associados e ausência de conversão ou compatibilidade; não cria acesso retroativo. O deploy de schema antes do código precisa ser cuidadosamente coordenado.
5. **Reversibilidade:** mantém CPF-only fora de produção e alerta que rollback não deve reabrir o fluxo antigo. O adendo deve definir como reverter sem enfraquecer o corte.
6. **Testes sintéticos:** cobre casos elegíveis e inelegíveis, isolamento, expiração, reenvio, vínculo, migração, admin e logs; B e C acrescentam casos úteis de ambiguidade, envio e harness.
7. **Adendo e veredito:** A e B propõem adendo sem editar a spec original e deixam a decisão humana em aberto; C também o faz, mas sua exigência de BRA contradiz o requisito. O veredito de spec permanece com o usuário.

## Divergências e rejeições

- Rejeitar o BRA da proposta C: não é requisito nem deve aparecer na solicitação ou confirmação. O contrato correto começa apenas com CPF.
- Não usar sessão genérica para liberar carteira: mesmo uma confirmação genérica de posse de e-mail não deve equivaler à confirmação do desafio CPF+OTP.
- Não reabrir o fluxo antigo no rollback: evitar que uma reversão restaure acesso por senha, e-mail ou método legado.
- Manter em aberto a semântica de “e-mail validado”: o adendo deve esclarecer como ela se relaciona à confirmação genérica já existente, sem decidir isso pela spec ou pelo usuário nesta avaliação.

## Confiança

Alta. A vence pelos detalhes de corte, isolamento e cobertura; os enxertos sugeridos tratam lacunas operacionais sem alterar o requisito humano.
