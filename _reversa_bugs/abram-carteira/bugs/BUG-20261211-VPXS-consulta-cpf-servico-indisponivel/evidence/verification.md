# Verificação da correção

## Aprovações

- Plano e Gate 1 aprovados na sessão.
- Gate 2: usuário aprovou CHG-002-code.diff e CHG-003-documentation.diff.
- Operação MySQL: usuário autorizou backup estrutural, criação das seis tabelas,
  teste real e manutenção dos serviços locais em execução.

## Testes isolados

Comando:

```powershell
node --test scripts\dev-origin.test.js scripts\carteira-feedback.test.js scripts\carteira-local-config.test.js BackEnd\test\carteira-local.test.js
```

Resultado: 29 testes passaram, zero falhas, código de saída 0.
Inclui restrição em produção, limites, validação de fotos, primeiro acesso,
configuração local e recuperação de erro de rede.
Verificações de sintaxe de `scripts/dev.js` e `BackEnd/carteira-server.js`: saída 0.
`npm run build`: saída 0, com avisos existentes de scripts clássicos sem type=module.

## Banco local

- Antes: somente a tabela associados, InnoDB, chave linha_planilha int unsigned.
- Backup somente estrutural salvo fora do repositório, no diretório local de
  backups do aplicativo, antes de executar qualquer CREATE.
- Arquivo: abram-sc-structure-before-carteira-2026-12-11T18-28-09-307Z.sql.
- SHA-256 verificado por releitura:
  d2c30031873a92469da8a130a588e67692d458953b164416bcf76983dbf27e21.
- Aplicado exatamente BackEnd/carteira-schema.sql: seis tabelas carteira_*.
- Nenhum UPDATE, DELETE ou ALTER foi executado na tabela de associados.
- Inicialização e consultas reais executaram somente as gravações auxiliares
  já autorizadas. Não houve necessidade de rollback.

## Serviços e navegador

Inicialização:

```powershell
$env:CARTEIRA_DATABASE = 'ABRAM_SC'
$env:APP_ORIGIN = 'http://127.0.0.1:5181'
npm run dev:carteira -- --port 5181
```

- API de cadastro: porta 3000, sessão respondeu HTTP 200.
- API da carteira: porta 3001, consulta real respondeu HTTP 200 e Cache-Control no-store.
- Site: porta 5181, HTTP 200, metadados do modo local presentes.
- Navegador: formulário consultou o cadastro real, mostrou carteira e campos,
  ocultou o acesso e posicionou o foco no título do resultado.
- Dados pessoais não foram incluídos nesta evidência nem no resultado das ferramentas.
- Falha de rede simulada somente no navegador: exibiu orientação da porta 3001
  e do comando de inicialização, reabilitou botão e manteve a carteira oculta.
- Após cada verificação, a página foi recarregada para não deixar dados pessoais exibidos.
- Larguras reais de 360, 768 e 1280 pixels: formulário visível e sem overflow horizontal.
- Serviços mantidos em execução a pedido do usuário, identificador uca-real-carteira.
- Build sem metadados de CPF local e sem URL da API local, confirmado por leitura.
- Os quatro diffs salvos conferem com os arquivos aplicados, por git apply reverso
  em modo check; nenhum arquivo foi revertido.

## Encerramento

O usuário aprovou `spec-gap` e o adendo CHG-004 nesta sessão.
Política local-software satisfeita por regressão verde, verificação real e
veredito humano. Nenhuma publicação em produção foi realizada.

## Revisão estática das alterações

Revisados autorização local, segredo temporário e erros/logs no change set e nos
chamadores imediatos. Segredo CSPRNG de 256 bits, bloqueios de produção e loopback
preservados; nenhuma credencial ou dado pessoal acrescentado aos logs.
Nenhum achado de segurança de alta confiança no escopo. Não substitui SAST/SCA/DAST.
