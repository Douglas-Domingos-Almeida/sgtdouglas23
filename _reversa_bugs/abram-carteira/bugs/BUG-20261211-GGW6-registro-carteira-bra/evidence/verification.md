# Verificação do Nº Registro

## Aprovações

- Rota expressa, plano e gate combinado dos três diffs aprovados pelo usuário.
- Reinício autorizado somente dos serviços iniciados pelo agente.
- Nenhuma autorização de alteração de cadastro foi solicitada ou utilizada.

## Vermelho e verde

Antes da correção:

```powershell
node --test scripts\carteira-feedback.test.js BackEnd\test\carteira-local.test.js
```

Resultado: 19 testes, 15 passaram, 4 falharam, saída 1.
Falhas: BRA ausente na consulta local, no retorno sem registro e na consulta
autenticada; campo de registro ausente na interface.

Após a correção:

```powershell
node --test scripts\carteira-feedback.test.js scripts\carteira-local-config.test.js scripts\dev-origin.test.js BackEnd\test\carteira-local.test.js
```

Resultado: 30 testes passaram, zero falhas, saída 0. Sintaxe da API e do script
válida. `npm run build` concluído, com avisos existentes de scripts clássicos.
Os três diffs aprovados conferem com os arquivos aplicados por verificação
reversa em modo check; nenhum arquivo foi revertido. Diff sem erro de whitespace.

## Verificação real

- Encerrado somente o processo da sessão uca-real-carteira.
- Serviços reiniciados em uca-real-carteira-bra, portas 3000, 3001 e 5181.
- Consulta parametrizada somente de BRA no MySQL e consulta HTTP da carteira
  comparadas em memória: cadastro único, BRA preenchido, igualdade exata, HTTP 200.
- Navegador: BRA retornado coincide com o texto na arte e na descrição acessível.
- Não foram gravados valores pessoais nos resultados nem nesta evidência.
- A página foi recarregada após o teste real para remover dados exibidos.
- Nenhum schema ou registro de associado foi alterado.
- A API mantém apenas suas gravações auxiliares de limites e limpeza já autorizadas.

## Interface

Verificações com dados sintéticos e interceptação removida ao terminar:

- 360, 768 e 1280 pixels: sem overflow horizontal; registro dentro do espaço da arte.
- BRA 0007 preserva zeros e mantém a mesma fonte, cor e alinhamento dos demais campos.
- BRA longo ajusta-se à largura disponível e permanece completo no texto acessível.
- BRA nulo exibe Não informado, sem substituir pelo CPF.
- Encerrar consulta limpa ambas as representações e devolve foco ao CPF.
- Consulta por Enter funciona; foco do resultado é preservado.
- Movimento reduzido respeitado, sem animações novas.
- Contraste medido entre texto e fundo da arte: 18,61:1.
- Captura visual revisada usando somente dados sintéticos.

Uma tentativa de simular atraso com callback assíncrono da ferramenta não
finalizou a interceptação e levou ao timeout esperado da interface. A rota foi
removida; a repetição com resposta sintética direta passou. Não houve falha da
consulta real nem alteração para contornar essa limitação de teste.

### Design QA do ajuste

Escopo: campo Nº Registro, não uma auditoria completa do site.

- Brief e hierarquia: 20/20, campo da arte original preenchido sem redesenho.
- Funcionamento: 20/20, consulta real, nulo, longo e limpeza verificados.
- Responsividade: 15/15, três larguras verificadas e limites SVG respeitados.
- Acessibilidade: 18/20, texto equivalente, teclado, foco e contraste verificados;
  sem ensaio manual com leitor de tela dedicado.
- Estados: 10/10, sucesso, ausência, falha e limpeza observados.
- Desempenho: 8/10, apenas texto e campo JSON adicionais, sem novos assets;
  sem medição formal de Core Web Vitals.
- Consistência: 5/5, estilo e arte preservados.
- DESIGN_QA_SCORE: 96/100. VERDICT: READY. Nenhum bloqueador no ajuste.

Detector executado uma vez nos arquivos de interface alterados: saída 2, com
alertas do site preexistentes (contraste fora da carteira, estilos decorativos e
imagens dinâmicas sem src). Não foram alterados CSS, assets ou componentes
dessas áreas; nenhuma supressão foi adicionada.

## Revisão de segurança estática

Escopo: projeção de BRA na API e exibição na interface.
Consultas permanecem parametrizadas; GET continua limitado ao associado da
sessão; modo CPF continua opt-in local; BRA é renderizado por textContent.
Nenhum achado de alta confiança no escopo. Não é uma varredura SAST/SCA/DAST.

## Encerramento

O usuário aprovou spec-gap e as regras do adendo v001 nesta sessão.
Política local-software satisfeita. O bug anterior encerrado foi preservado.
