# Cápsula de reprodução

- Bug: `BUG-20261215-AAFI`.
- Commit base: `e6187ea89d87c5a2bc89fb231bbd4402965c7eca`.
- Branch: `main`.
- Ambiente: Windows, Node.js `v24.22.0`, página local `http://127.0.0.1:5173/#resultado-carteira`.
- Ação: leitura da página aberta, sem preencher ou enviar formulários.
- Resultado: reproduzido em 1/1 observação. “Acesso do associado” pede Número BRA e Senha individual; os botões aparecem desabilitados com a mensagem de que o serviço da carteira precisa ser configurado.
- Verificação do serviço: consulta local somente leitura ao estado de escuta da porta `3001`; nenhum listener encontrado.
- Taxa: o usuário relata que o formulário apresenta esse fluxo sempre; a apresentação foi observada uma vez nesta sessão.
- Classificação: determinístico para os campos exibidos; a disponibilidade do backend depende do ambiente.
- Mitigação solicitada: a API da carteira já estava indisponível e a interface não permitia envio; nenhum processo foi encerrado e nenhum código foi alterado para mitigar.
- Dados: nenhum CPF, e-mail, código ou credencial foi inserido, observado ou registrado.
