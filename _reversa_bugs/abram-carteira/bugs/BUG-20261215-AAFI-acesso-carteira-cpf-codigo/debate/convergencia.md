# Convergência do debate

## Rodada 0

- Três propostas independentes.
- Convergência: todas exigem um método de sessão específico para CPF + código, preservam o admin, mantêm CPF-only local e impedem que sessões genéricas ganhem acesso à carteira.
- Divergência: duas propostas preservavam sessões `password` antigas até expirarem; outra recomendava revogá-las no corte. A separação da finalidade do código foi considerada necessária, mas houve divergência entre coluna `purpose` e tabela dedicada.

## Rodada 1

- Três propostas revisadas após crítica cruzada.
- Convergência: todas agora recomendam revogar/rejeitar sessões `password` de associados no corte, preservar sessões administrativas, desativar rotas antigas, não aceitar `email_code` na carteira, separar os códigos por propósito e manter a consulta CPF-only bloqueada em produção.
- Divergência remanescente: duas propostas preferem tabela dedicada para códigos da carteira por isolamento; uma prefere coluna `purpose` e chave composta na tabela existente por menor mudança. Duas destacam que a confirmação genérica pode promover e-mail `pending`; a solução final deve tratar esse caminho e revisar `/auth/member/password`.
- Nenhuma alteração de código, teste ou banco foi realizada.

## Rodada 2

- Três propostas finais.
- Convergência: todas escolheram uma tabela dedicada para desafios CPF+OTP, um método de sessão próprio, corte imediato dos métodos antigos para associados, preservação do admin, manutenção da confirmação separada de e-mail pending sem conceder acesso à carteira, e bloqueio contínuo de CPF-only em produção.
- Convergência adicional: desativar `/auth/member/password`; revogar sessões antigas de associados sem converter métodos; preservar sessões administrativas e não apagar contas/hash de senha.
- A alternativa de coluna `purpose` foi descartada por aumentar o risco de filtros esquecidos nas queries compartilhadas com o admin. Dois solvers propuseram solicitação somente por CPF; o terceiro incluiu BRA, em contradição direta ao requisito confirmado, e essa parte deve ser rejeitada pelo juiz.
- Nenhum teste, migração ou alteração do projeto foi aplicado.
