# Testes antes da correção

Gate 1 aprovado pelo usuário nesta sessão.

Comando: `node --test scripts\dev-origin.test.js scripts\carteira-feedback.test.js`.

Código de saída: 1. Resultado: 11 testes, 6 passaram e 5 falharam.

- A mensagem de erro de rede ainda era genérica, sem orientação para iniciar a API.
- Quatro casos de configuração falharam porque a configuração coordenada do
  modo local ainda não estava implementada.
- Os testes existentes de origem e o feedback de validação/limites passaram.

Nenhum serviço foi iniciado e nenhum banco foi alterado para executar esses testes.
