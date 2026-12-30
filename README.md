# Projeto UCA

## Banco de dados MySQL

O conteúdo do site (notícias, competições e depoimentos) é persistido em um banco MySQL local.
A autenticação consulta `ABRAM_SC.Associados`. Antes do primeiro uso,
crie o banco e um usuário dedicado no MySQL (como root):

```sql
CREATE DATABASE uca CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'uca_app'@'localhost' IDENTIFIED BY 'uma-senha-forte-local';
GRANT ALL PRIVILEGES ON uca.* TO 'uca_app'@'localhost';
FLUSH PRIVILEGES;
```

Depois, informe a senha ao backend com o assistente interativo (testa a conexão e salva a
configuração fora do repositório):

```powershell
npm run mysql:setup
```

Como alternativa manual, crie o arquivo `mysql.json` ao lado da configuração
administrativa (no Windows, `%LOCALAPPDATA%\Projeto UCA\mysql.json`):

```json
{ "password": "uma-senha-forte-local" }
```

Os demais campos (`host`, `port`, `database`, `user`, `tablePrefix`) são opcionais no mesmo
arquivo; os padrões são `127.0.0.1`, `3306`, `uca` e `uca_app`. As variáveis de ambiente
`MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD` e
`MYSQL_TABLE_PREFIX` têm precedência sobre o arquivo, e `UCA_MYSQL_CONFIG_FILE` permite
apontar para outro caminho de configuração. Não versione esse arquivo nem compartilhe a senha.

Na primeira inicialização, a API cria as tabelas e importa uma única vez os dados legados de
`BackEnd/db.json` (marcador `legacy-json-import-v1`). Como alternativa, importe manualmente o
script gerado `BackEnd/uca-export.sql` com:

```powershell
mysql -u uca_app -p uca < BackEnd/uca-export.sql
```

Após a migração, o MySQL é a fonte de verdade do conteúdo; o `db.json` permanece apenas como
fonte da migração inicial.

## Importação de associados

Instale Python 3.10 ou superior e mantenha `imagens/Associados_ABRAM_SC.ods` fora de publicações e backups
públicos. O arquivo está ignorado pelo Git e bloqueado pelo servidor de desenvolvimento Vite;
outros servidores devem bloquear seu acesso separadamente. A planilha contém dados pessoais.

Com o MySQL configurado, use um usuário que possa criar o banco `ABRAM_SC` e criar e consultar
suas tabelas, além de acessar `uca`:

```powershell
npm --prefix BackEnd run associados:import
```

O importador lê a aba original com Python, preserva os quatro campos como texto e adiciona
`linha_planilha` para preservar a ordem. Linhas vazias dentro dos dados são preservadas;
as células vazias ilimitadas ao final da grade não são importadas. Se a tabela já existir,
o comando interrompe sem sobrescrevê-la. A API precisa de permissões de leitura e inserção nessa tabela.
Se a importação falhar após criar a tabela, ela permanecerá vazia; examine-a antes de tentar
novamente. Para outro arquivo, acrescente seu caminho após `--`.

## Resultados históricos de atletismo

No site, use **Voltar à Página Inicial** nas seções **Ranking** e **Histórico** para
retornar à tela inicial. O atalho entre essas seções continua disponível separadamente.
A **Central de Desempenho** fica imediatamente antes de **Últimas Notícias** na página
principal e oferece acesso direto ao Ranking e ao Histórico de Atletas.

O banco `atletismo_masters` é separado do banco `ABRAM_SC` usado no login do site.
Para um banco novo, crie o schema com `01_criar_banco_relacionado.sql` e confira
as FKs com `02_validar_relacionamentos.sql` pelo cliente MySQL. O script de criação
não atualiza tabelas já existentes; bancos antigos exigem migração revisada.

Para atualizar um banco existente, aplique `05_migrar_ajustes_3fn.sql` após revisar
o conteúdo e confirmar um backup. `tipo_medida` fica `NULL` até que uma regra confiável
classifique cada prova como tempo, distância ou pontos. O cruzamento de resultados
considera atletas ativos e inativos; o importador valida nomes normalizados repetidos
entre atletas inativos antes de continuar.

Os importadores usam a configuração local de MySQL descrita acima, mas conectam
exclusivamente ao banco `atletismo_masters` no servidor local. A conta deve ter
permissão de leitura e gravação nesse banco. Em PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-atletismo.txt
.\.venv\Scripts\python.exe 03_importar_associados.py
.\.venv\Scripts\python.exe 04_importar_resultados.py
.\.venv\Scripts\python.exe -m unittest test_importar_associados test_importar_resultados
```

O importador de associados informa separadamente quantos códigos BRA foram inseridos
e quantos já existiam e foram atualizados.

O primeiro script lê `Downloads\Associados_ABRAM_SC.ods`; datas ausentes, inválidas
ou fora de 1915–2005 são registradas como `NULL` com aviso. O segundo consulta a
API pública, subdividindo consultas que atinjam seu limite de 1.000 linhas; se
não for possível subdividir um grupo, ele interrompe antes de gravar os resultados.
A API não informa um total geral, portanto a completude depende dos filtros que
ela disponibiliza. Nenhum cadastro é criado automaticamente para nomes sem
correspondência.

Resultados ambíguos, datas incompletas e integrantes não identificados são enviados
para `stg_resultados_pendentes`. A coluna `ocorrencias` conserva repetições
indistinguíveis da fonte. Para pendências de correspondência individual e de
integrantes identificáveis, decisões `RESOLVIDO` com `codigo_bra_resolvido` e
`IGNORADO` são respeitadas nas execuções seguintes. Conflitos de resultados e
composições inválidas exigem tratamento manual. Equipes com composição incompleta
não aparecem para integrantes não identificados na
`vw_resultados_completos`. Revise as pendências antes de interpretar os totais.

## Iniciar o ambiente local

O botão com o símbolo da UCA abre diretamente o menu lateral completo. A seta no
menu ou a tecla Esc com foco na navegação fecha o painel e retorna ao botão.

Após importar a planilha, inicie frontend e API juntos:

```powershell
npm run dev
```

Se precisar usar outra porta do Vite, informe-a no mesmo comando, por exemplo
`npm run dev -- --port 5174`; a origem autorizada da API será ajustada para essa porta.
Para um host diferente de `127.0.0.1`, configure `APP_ORIGIN` com a origem exata usada no navegador.

Para autorizar também outra página local, por exemplo a carteira na porta 5181, defina
a origem adicional antes de iniciar o servidor:

```powershell
$env:APP_LOCAL_ADDITIONAL_ORIGIN = 'http://127.0.0.1:5181'
npm run dev
```

A origem principal e a adicional devem ser HTTP em `127.0.0.1` ou `localhost`.
A opção é proibida em produção e também autoriza o acesso autenticado nessa origem.

O Vite não monitora arquivos MP4, pois editores podem bloqueá-los no Windows.
Após alterar um vídeo, recarregue a página manualmente.

Em **Acesso UCA**, membros informam `D. NASC` exatamente como está na planilha e a
senha individual ativada em **ABRAM – Carteira**. O BRA sozinho não autentica.
O perfil administrativo usa uma conta individual separada, nunca data de nascimento/BRA.
Configure-a no terminal com `npm run admin:setup` (senha forte, entrada oculta), ou forneça
`ADMIN_USERNAME` e `ADMIN_PASSWORD_HASH` juntos no ambiente protegido. Sem configuração
administrativa válida, o acesso administrativo fica bloqueado e os membros continuam
acessando normalmente. O registro reservado da planilha não concede privilégios.
Após cada acesso válido, a tela gira e apresenta outra tela de acesso idêntica,
com os campos vazios para novo preenchimento. Durante a sessão, um membro já
validado não pode ser informado novamente; a mensagem “Membro já registrado! Acesse Cadastro para inserir ou noticia ou depoimento ou video.”
será exibida. Ao encerrar a sessão ou quando ela expirar, a lista é reiniciada.
Ao encerrar a sessão em **Minha conta**, o site retorna à página inicial.
Administradores podem
cadastrar membros pela opção **Minha conta**. Informe nome, data de nascimento no
formato DD/MM/AAAA, BRA e UF. O registro é salvo
no MySQL, não na planilha original; o usuário MySQL da API precisa de permissão de
leitura e inserção em `ABRAM_SC.Associados`. Apenas administradores podem cadastrar
membros. Para cadastrar notícias, competições, depoimentos, vídeos ou fotos, use o menu
de cadastros no cabeçalho do site. Sem uma sessão válida, as opções mostram
“Acesso restrito!”; a tela de acesso só é aberta se o visitante escolher essa ação.
As operações de cadastro continuam validadas pela API. Os formulários fazem parte
do HTML público e não são confidenciais; a restrição de navegação não impede a
leitura desse HTML diretamente.
Em **Cadastrar > Fotos**, selecione uma foto JPG, PNG ou WEBP de até 2 MB e informe
a entidade, o título, a prova, a competição e o ano com quatro dígitos. Os registros antigos
continuam disponíveis mesmo sem prova e competição; esses dados podem ser preenchidos na edição.
Cada cadastro adiciona uma foto à galeria; a imagem e seus dados
são públicos e ficam armazenados no MySQL. As antigas fotos fixas continuam nos
arquivos do projeto, mas não são exibidas na galeria. Na lista **Fotografias cadastradas**,
membros autenticados podem editar os dados, substituir a imagem ou excluir um registro
após confirmação. Na edição, deixe o campo de foto vazio para manter a imagem atual.
Após editar ou excluir, a página é recarregada para atualizar a galeria. Faça backup do banco de dados.
Os carrosséis de notícias e vídeos avançam a cada cinco segundos enquanto estão visíveis.
O ponteiro sobre o conteúdo em destaque pausa a rotação; as laterais não a pausam.
Os controles permitem interromper a rotação, que também respeita movimento reduzido e
não interrompe um vídeo em reprodução.
Os vídeos aceitam links HTTPS do YouTube ou de arquivos MP4, ou upload de MP4,
WebM ou MOV de até 50 MB. Os metadados ficam no MySQL; os arquivos enviados são
armazenados fora do repositório, por padrão em `%LOCALAPPDATA%\Projeto UCA\video-uploads`
no Windows. No Linux, usa-se `$XDG_CONFIG_HOME/Projeto UCA/video-uploads` ou
`~/.config/Projeto UCA/video-uploads`. O envio usa a sessão e a proteção CSRF
existentes. A reprodução depende dos codecs suportados pelo navegador; os links
do YouTube abrem no próprio YouTube.
O servidor verifica o tipo e o cabeçalho do arquivo, mas isso não garante que
um vídeo corrompido ou com codec incompatível possa ser reproduzido.
Títulos, descrições e links são públicos: não inclua tokens ou outros dados privados.
As contas SQLite anteriores não autenticam mais, e as funções de troca de senha e gerenciamento
de usuários foram desativadas. A autenticação usa a cópia importada no MySQL: alterações
posteriores na planilha não são sincronizadas automaticamente.

**Migração de membros:** o Acesso UCA reutiliza `carteira_accounts` e seu hash scrypt.
O esquema padrão é `ABRAM_SC`; se a carteira estiver em outro esquema, configure
`CARTEIRA_DATABASE` na API principal com o mesmo valor da carteira. O usuário MySQL da
API precisa de leitura em `ABRAM_SC.Associados` e no esquema das contas. Não há
fallback para nascimento/BRA. Membros sem senha devem concluir **Primeiro acesso**
na carteira: BRA, cinco últimos dígitos do CPF e código enviado ao e-mail validado
pela UCA. A administração vincula o e-mail com `POST /admin/associados/:id/email`;
o fluxo existente de ativação cria a senha e revoga sessões da carteira. Não foi feita
migração automática de senhas nem alteração de dados reais. A administração usa
credencial individual e scrypt; MFA continua como recomendação separada.

## Configuração de implantação

### Grid de depoimentos

A listagem usa 4 colunas a partir de 1024 px, 2 colunas entre 768 e 1023 px
e 1 coluna em telas menores. Com 8 depoimentos, o desktop forma um grid 4×2,
com linhas de altura uniforme e largura total limitada a 1280 px.
Não são criados registros fictícios nem ocultados depoimentos adicionais.

### Site público somente para consulta

O site público usa um snapshot previamente exportado e validado. O MySQL continua sendo a
fonte oficial, mas **não é acessado pelo build público**. Para atualizar o conteúdo:

1. Em um ambiente autorizado com acesso ao MySQL e aos vídeos enviados, execute
   `npm run snapshot:export`. O comando lê as cinco coleções existentes e grava
   `public-snapshot/manifest.json`, `public-snapshot/dados/*.json` e as mídias locais
   referenciadas. A exportação não cria tabelas nem migra o JSON legado silenciosamente.
2. Revise os dados públicos e os arquivos gerados. A exportação é atômica: se uma coleção
   ou mídia falhar, o snapshot anterior permanece intacto. Use `npm run snapshot:check`
   para validar o manifesto e listar os caminhos exatos a versionar. O diretório
   `public-snapshot/` não é ignorado; o `.gitignore` da raiz permite apenas o manifesto,
   os cinco JSONs e mídias nos diretórios públicos permitidos. Temporários de exportação
   são ignorados. Não use `git add .` para o snapshot.
3. Execute `npm run build:public` e publique somente `dist`. O build aceita
   `UCA_PUBLIC_SNAPSHOT_DIR` para usar outro diretório de snapshot; sem ele, usa
   `public-snapshot/` na raiz do projeto. O diretório deve estar presente no checkout do Vercel
   ou ser fornecido pelo pipeline antes do build. Inclua o snapshot público no commit de
   publicação quando autorizado, ou configure um artefato equivalente no pipeline.
4. A validade padrão é de **24 horas**, calculada pela data `generatedAt` do manifesto.
   `UCA_PUBLIC_SNAPSHOT_MAX_AGE_HOURS=24` também está declarado no `vercel.json`; o código
   mantém o mesmo padrão se a variável não estiver disponível. Valores inválidos ou vazios
   e limites maiores que 24 horas falham explicitamente. O build nunca consulta o banco nem usa dados antigos ou vazios
   como fallback. Snapshot ausente, inválido, adulterado ou com mídia ausente falha explicitamente.
   Gere novamente imediatamente antes do commit/push de publicação; a data do commit não
   substitui a data de exportação.

Os JSONs são `dados/depoimentos.json`, `dados/competicoes.json`, `dados/noticias.json`,
`dados/videos.json` e `dados/fotos.json`. O manifesto contém origem, data, contagens e hashes;
não contém credenciais. Seu hash próprio detecta alterações acidentais no manifesto; a
integridade de origem depende do artefato confiável e do Git. Notícias em rascunho ou agendadas para uma data futura, fontes
editoriais e o banco completo não são incluídos.

O site lê essa cópia sem conectar à API local. Login e cadastros ficam desabilitados;
alterações locais só aparecem online após executar o build novamente e republicar.
No cadastro de notícias local, **Gerenciamento de Notícias** permite editar ou excluir
publicações e notícias agendadas. A edição mantém o endereço da notícia; a exclusão
exige confirmação. Essas alterações também exigem nova publicação do site estático.
Os arquivos de vídeos enviados são copiados para `public-snapshot/video-files` na exportação
e depois para `dist/video-files`. O build falha se algum arquivo associado estiver ausente.
Faça backup do diretório de uploads
junto com o banco MySQL e verifique os limites de armazenamento da hospedagem.
Uma notícia agendada requer novo build depois da data de publicação.
Revise os registros públicos antes de publicar: eles poderão ser lidos por qualquer visitante.
Use `npm run build` para a versão que continua conectada à API, e `npm run dev`
para editar localmente. Valide o exportador e o build público com `npm run test:public`.
No Vercel, o build automático não precisa de `MYSQL_PASSWORD` nem de acesso ao MySQL.
As credenciais ficam somente no ambiente autorizado de exportação; nunca as versione.

O manifesto e os cinco JSONs são necessários no checkout do Vercel: o build valida todas
as coleções e a função do assistente inclui no pacote o manifesto e os JSONs de notícias e
competições. A função verifica o manifesto, os hashes, as contagens e os campos públicos
dessas duas coleções, sem exigir as outras três nem o MySQL. A validade de 24 horas continua
obrigatória no build e em `snapshot:check`; a função não expira o artefato imutável já
publicado a cada 24 horas, pois isso desligaria o chat sem novo deploy. Para atualizar o
conteúdo, gere e publique um novo snapshot; não há fallback para dados ausentes ou adulterados.

### Assistente UCA com IA

O chat usa a API Gemini do Google AI Studio por meio do backend; a chave nunca é enviada ao navegador
nem incluída no build. Crie a chave em [Google AI Studio → API Keys](https://aistudio.google.com/apikey)
e configure-a no servidor:

```powershell
$env:GEMINI_API_KEY = 'sua-chave'
npm run dev
```

O SDK oficial `@google/genai` é instalado na raiz com `npm ci` (Node.js 22 ou superior). Para configurar
localmente, copie `.env.example` para `.env.local` somente se o arquivo ainda não existir:

```powershell
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm run dev
```

O comando `npm run dev` carrega `.env.local` automaticamente. Variáveis já definidas no
terminal têm precedência e não são sobrescritas. Também é possível definir a chave no
PowerShell como no exemplo acima. `.env` e `.env.local` são ignorados pelo Git; não
compartilhe seus conteúdos. A chave não é necessária no build.

Para configurar o Gemini sem exibir a chave, execute no terminal interativo do VS Code:

```powershell
npm run gemini:setup
npm run gemini:setup -- --check
npm run gemini:setup -- --model-only
```

O comando solicita a chave com entrada oculta e salva somente `GEMINI_API_KEY` e
`GEMINI_MODEL` em `.env.local`, preservando as credenciais Upstash e demais variáveis.
`GOOGLE_API_KEY` também é aceito como alternativa no ambiente. O modelo padrão é
`gemini-3.5-flash-lite`. O identificador anterior `gemini-2.5-flash` permanece
compatível como alias, mas o Google o descontinuou e o serviço usa explicitamente o substituto oficial.
Somente esses dois identificadores são aceitos, para evitar trocar acidentalmente para
um modelo pago. `--replace` permite substituir uma chave existente. `--check` inicializa
o SDK e verifica a presença da chave sem fazer chamadas pagas. `--model-only` salva o
modelo sem exigir a chave nem alterar credenciais existentes.

O [tier gratuito do Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite#pricing)
oferece entrada e saída sem cobrança, com limites e uso de conteúdo para melhorar os
produtos Google. Use uma chave/projeto no tier gratuito; a aplicação não pode detectar
ou alterar o faturamento da sua conta Google. Projetos importados podem exigir
verificação. Não habilite ferramentas pagas, faturamento ou modelos diferentes se o
objetivo for não gastar nada. Uma resposta real só pode ser confirmada após autorização
explícita e com a chave configurada.

O backend local e a função Vercel compartilham o serviço independente
`BackEnd/assistente-service.js`; ambos expõem `POST /api/assistente/chat`.
O modelo padrão é `gemini-3.5-flash-lite` ([documentação oficial](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite)).
`GEMINI_MODEL` aceita também `gemini-2.5-flash` como alias do substituto.
O Gemini é acessado via LangChain (`@langchain/google`); a busca pública na web usa
`@langchain/tavily`. Para habilitar a busca, configure `TAVILY_API_KEY` como variável
privada no servidor/Vercel, nunca como `VITE_`. Sem chave, o assistente mantém as
fontes locais e esportivas; pedidos explícitos de busca na web informam que ela não está
configurada. A chave Tavily pode gerar cobranças conforme sua conta e plano; a aplicação
não configura contas nem altera faturamento.
Valores vazios ou somente espaços usam o padrão. A rota exige
origem autorizada e mantém 10 mensagens por minuto por endereço de rede por instância.
Em produção na Vercel, configure `GEMINI_API_KEY`
como variável privada de ambiente e opcionalmente `GEMINI_MODEL` e `APP_ORIGIN`
(origem pública exata, por exemplo `https://uca.example.org`). A função usa a mesma origem
do site por padrão e inclui o manifesto e os JSONs públicos de notícias e competições;
não conecta ao MySQL nem exige sua senha no build. `UCA_ASSISTENTE_API_BASE` é opcional
e só deve ser usado no build para uma origem HTTPS separada, sem caminho; nesse caso
configure também `APP_ORIGIN` da API. Nunca use `VITE_GEMINI_API_KEY`.

Para a proteção global, crie um banco [Upstash Redis](https://upstash.com/docs/redis/features/restapi)
e configure `UPSTASH_REDIS_REST_URL` (HTTPS) e `UPSTASH_REDIS_REST_TOKEN` (privado).
Não é necessário instalar um SDK: a função usa a API REST nativa e um script Lua atômico
de janela deslizante de 60 segundos. O limite global padrão é 10 mensagens por minuto
entre todas as instâncias e visitantes; `UCA_CHAT_GLOBAL_LIMIT` pode ajustá-lo. Há também
um limite compartilhado de 10 por endereço (`UCA_CHAT_IP_LIMIT`). `UCA_CHAT_RATE_PREFIX`
opcional separa ambientes, por exemplo `uca:assistente:producao` e `uca:assistente:preview`.
Em produção, ausência, erro ou resposta inválida do Redis bloqueia chamadas ao Gemini
com HTTP 503; o limite atingido retorna 429 com `Retry-After`. O modo local sem
`NODE_ENV=production` mantém somente o limite local e não exige Redis.
O [Vercel Firewall](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)
pode acrescentar proteção por IP, mas não substitui o controle atômico global.
Consulte os [preços do Upstash Redis](https://upstash.com/pricing/redis): o plano gratuito
tem limites e o plano por uso é cobrado por comandos; confira a conta e os custos antes de
habilitar. A aplicação não cria a conta nem configura os segredos.

#### Provisionar Upstash pelo terminal

A [Developer API oficial](https://upstash.com/docs/devops/developer-api/introduction)
permite listar, criar e consultar bancos de contas nativas Upstash. O projeto fornece
um assistente local, sem instalar SDK ou CLI:

```powershell
npm run upstash:setup -- --help
npm run upstash:setup -- --regions
npm run upstash:setup -- --list
npm run upstash:setup -- --create --region sa-east-1
npm run upstash:setup -- --verify
```

Crie sua conta no [console Upstash](https://console.upstash.com) e uma chave em
**Account > Developer API**, com permissão **Read/Write**. Contas criadas por
plataformas terceiras, como Vercel, não são compatíveis com essa API de gerenciamento;
nesse caso, use o console para criar o banco manualmente. O comando pede e-mail e
chave no terminal; a chave não aparece ao digitar e não é salva. Também aceita
`UPSTASH_EMAIL` e `UPSTASH_API_KEY` no ambiente do processo. O nome fixo é
`assistente-uca`; a região padrão é `sa-east-1` (São Paulo), com outras regiões
oficiais disponíveis em `--regions`. O script reutiliza um banco existente de mesmo nome
e região, confirma a criação gratuita e **nunca solicita plano pago**. Se o gratuito
não estiver disponível, ele interrompe sem escolher outro plano.

Se preferir criar manualmente, use **Redis > Create Database** no console e depois:

```powershell
npm run upstash:setup -- --configure --verify
```

O comando solicita a URL HTTPS REST e o token sem exibi-lo; também pode ler
`UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN` já definidos no terminal.
Somente essas duas credenciais REST são gravadas em `.env.local`, com permissão restrita
e preservação das demais variáveis. Credenciais existentes só são substituídas após
confirmação, ou com `--replace`. O token REST não é exibido em logs nem salvo em
arquivos versionados. Se a conta ocultar credenciais na Developer API, obtenha URL e
token no console e use `--configure`. Com `--configure --verify` ou `--create --verify`,
a conexão é validada antes de salvar; se `PING` falhar, a configuração anterior é
preservada. A verificação faz apenas `PING` no endpoint REST do Upstash; o projeto não
chama o Gemini durante essa configuração. Na entrada manual, informe a URL completa
com `https://`; tokens inválidos, sem permissão ou falhas de conexão não alteram
`.env.local` e retornam erro sem exibir a credencial.

Na Vercel, abra o projeto em **Settings > Environment Variables** e adicione
`UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN` como variáveis privadas/sensíveis.
Use a URL **HTTPS REST** e o token do banco Upstash, não a URL TCP nem uma credencial
do navegador. Selecione os ambientes necessários (Production e, se desejar, Preview);
use prefixos distintos caso não queira compartilhar os contadores entre eles. Salve e
faça um novo deploy quando for publicar para aplicar as variáveis. Não use `VITE_` para
segredos, não versione valores reais e não envie credenciais pelo chat.

Para publicar, atualize o snapshot com `npm run snapshot:export` em ambiente autorizado,
execute `npm run snapshot:check` e `npm run build:public`; publique a saída estática e a
função Vercel. `npm run test:assistente` e `npm run test:assistente:browser` validam a
integração com mocks e a interface no Chrome, sem chamadas pagas. Para testar em produção,
abra o chat, informe nome e sobrenome e envie uma pergunta após configurar a chave.

O chat envia apenas mensagens e histórico recente da conversa; não envia nome ou fotografia
do perfil. O servidor fornece notícias publicadas e competições públicas como referência;
não acessa dados privados de associados. A função `getPublicData` pode receber documentos
oficiais públicos no futuro, sem conceder acesso do modelo ao banco. Sem chave, a API
retorna indisponibilidade e o chat permite tentar novamente depois da configuração.
Perguntas sobre resultados, classificações, marcas e histórico esportivo são encaminhadas
exclusivamente à API pública `https://atletismomasters.com.br/wp-json/atletismo-rankings/v1/`.
Esse fluxo não chama `getPublicData()`, não lê o snapshot e não consulta MySQL; se a fonte
externa falhar, o chat informa a indisponibilidade e não usa resultados locais como fallback.
O histórico de atletas usa nomes retornados pela própria API e pede esclarecimento quando
há coincidências. Dados pessoais desnecessários, como data de nascimento, não são enviados ao Gemini.
O backend apresenta marcas, posições, atletas e competições diretamente dos registros oficiais;
o Gemini só pode fornecer uma explicação genérica estruturada. Respostas divergentes são rejeitadas
e os registros oficiais continuam disponíveis. Vencedores e classificações exigem ano ou
competição, salvo pedido explícito de ranking histórico. HTTP 429, indisponibilidade, timeout e
contrato inválido são informados separadamente; quando disponível, `Retry-After` é preservado.
O uso da API pode gerar cobranças se a chave estiver em um projeto pago ou se o tier
gratuito estiver indisponível. Configure limites e monitore a conta Google; alertas de
orçamento não garantem bloqueio automático. O limite global de mensagens é separado e
reduz abuso. O serviço limita mensagens a 1.500 caracteres, histórico a 8 mensagens/12 mil
caracteres, respostas a 700 tokens e timeout a 20 segundos. O histórico é enviado pelo
site em cada turno; não depende de sessão persistida no provedor.

#### Inteligência esportiva — Fase 4

O histórico de atletas e as operações analíticas solicitam `melhor_marca=0` para
preservar todos os registros retornados, inclusive diferentes competições e categorias.
O ranking simples legado pode solicitar a seleção de melhores marcas da API; consultas
de histórico, comparação, contagem, evolução, equipe e top N usam os dados completos
disponíveis. O backend calcula melhor marca (maior para distância, menor para tempo),
média, evolução, quantidade de competições/resultados e comparações equivalentes. Marcas
de provas, categorias, ambientes ou cronometragens diferentes não são agrupadas.

Perguntas como `Qual o melhor resultado de [atleta]?`, `Qual a melhor marca de [atleta]?`,
`Qual foi o melhor desempenho de [atleta]?` e `Qual a melhor marca histórica de [atleta]?`
selecionam no backend a melhor marca individual por prova, considerando categorias diferentes
sem comparar provas entre si. A categoria mais recente é identificada pelo resultado individual
mais recente com data; se só houver ano, usa-se a categoria quando ela for inequívoca naquele
ano. `Qual o recorde pessoal de [atleta]?` usa a mesma análise, sem afirmar recorde oficial.
Revezamentos e outras marcas coletivas são apresentados separadamente e não determinam a
categoria atual. Provas combinadas usam a pontuação oficial quando disponível. O Gemini recebe
a análise pronta e não escolhe marcas; a resposta contextual permanece disponível se ele falhar.

Para melhores resultados individuais, o chat identifica atleta e prova inclusive quando a
prova aparece antes do nome. A resposta destaca a melhor marca histórica e separa a melhor
marca da categoria mais recente, com competição, data, colocação, equipe, vento e local quando
disponíveis, seguida de um resumo dos desempenhos. A colocação da competição é distinta de
ranking anual, da categoria ou histórico; vento não interpretável, como `si`, não vira `0,0`.

#### Ranking Brasileiro Master no Assistente

Use `Ranking brasileiro` para consultar explicitamente o ranking por marcas da fonte
oficial. Informe `melhor marca` ou `todas as marcas`; se o modo não estiver claro, o
Assistente solicita esclarecimento. O nome isolado de um atleta também pode iniciar a
consulta; quando há coincidências, o Assistente pede filtros discriminantes. Prova,
categoria, gênero e ano podem ser combinados. O gênero feminino `F` é aceito na
entrada e enviado como `W`; `todos os anos` omite o parâmetro `ano` da API.

O chat reutiliza o cliente e o cache esportivos existentes. `athletes` descobre nomes,
`athletes/performance` recupera marcas e escopos, `filters` valida provas dinâmicas e
`results` consulta o ranking geral. Não há filtro confiável por nome em `results`:
para confirmar uma posição, o backend consulta o escopo completo e localiza o atleta
sem filtrar a lista antes de calcular posições. Marcas coletivas continuam coletivas;
posição de competição e posição de ranking são distintas. A cobertura é parcial
quando o limite ou a paginação impede comprovar integralidade; páginas repetidas não
são contabilizadas como novos resultados. Tavily, MySQL, snapshot e RAG não substituem
a fonte oficial. A política global sem chave Gemini permanece inalterada.

Melhor marca histórica é a melhor marca de todo o histórico da prova solicitada;
melhor marca anual é calculada separadamente em cada ano e melhor marca por categoria
fica restrita à categoria solicitada. Para posições, o chat prioriza os campos oficiais
de ranking anual e de categoria e não usa a colocação da competição como posição geral.
Se o ranking geral não trouxer o atleta, campos oficiais do desempenho individual podem
confirmar a posição; sem campo oficial, ela é informada como não confirmada. Resultados
por ano incluem resumo anual e os registros recuperados em ordem cronológica; a seleção
do resumo considera todos os registros recuperados antes do limite de 20 apresentados.
Se houver paginação anunciada, o chat segue as páginas disponíveis até 10 chamadas por
turno e informa páginas, registros recuperados e total quando a API o fornecer.

As respostas de ranking acrescentam **Consultar Ranking Brasil**, um link para a
[página pública oficial](https://atletismomasters.com.br/ranking-brasil/) construído
com `URLSearchParams` a partir dos filtros da consulta `results`. O link preserva o
modo (`melhor-marca=1` ou `0`), gênero e categoria quando aplicados, e usa `todas`
para categoria/prova sem filtro e `ano=todos` quando não há ano específico. Perguntas
como `por ano`, `ano a ano` e `em cada ano` consultam os anos disponíveis separadamente
e agrupam as posições sem criar uma competição; o link público usa `ano=todos` nesse
caso. O histórico individual continua sem link de ranking. O link não substitui a
API nem confirma posições que não foram recuperadas.

O histórico preserva categorias separadas e identifica revezamentos com `is_team` e
`athletes`: a marca é coletiva, não individual. Posição da competição, ranking anual,
ranking por categoria e ranking histórico são campos distintos. A nota `record_note`
não confirma, por si só, um recorde estadual, brasileiro ou mundial. O Gemini recebe
apenas dados validados e pode redigir uma explicação contextual sem inventar fatos;
as estatísticas e a resposta de contingência são determinísticas.

O contrato público verificado é `1.1.0`. Em consulta pública de validação, `page=2`
repetiu a primeira página e o endpoint não informou `total` nem `total_pages`.
O backend segue paginação quando a API anuncia total/páginas, detecta repetição e
marca cobertura parcial; não afirma ter consultado todos os registros quando o limite
é atingido ou a paginação não pode ser confirmada. O limite atual é 1.000 registros
por consulta e 20 na apresentação; cálculos usam os registros recuperados antes desse
limite de apresentação. Filtros por atleta, prova, categoria, ano ou competição ajudam
a reduzir o escopo. O cache esportivo existente reutiliza as mesmas credenciais e
descarta entradas antigas sem os novos campos de integridade.

#### Cobertura ampla da UCA e Gemini — Fase 4.2

A consulta ampla da UCA não tem paginação confiável na API pública: `page=2` repetiu
os mesmos registros, `per_page=2000` foi limitado a 1.000 e a resposta não informou
`total` nem `total_pages`. Os parâmetros `equipe=UCA` e `team=UCA` não filtraram a
resposta; `filters?field=equipe` retornou HTTP 503. A cobertura ampla permanece parcial
quando atinge o limite. A API oferece segmentação por `prova` e `categoria`: para 2026,
`filters?field=prova` informou 41 provas e `field=categoria` com salto em distância
informou 25 categorias. Para confirmar o top 10 com segurança, informe a prova e,
quando aplicável, a categoria; consultas segmentadas podem ser combinadas sem afirmar
que uma pesquisa ampla não paginada foi completa.

O modelo configurado é `gemini-3.5-flash-lite`. O comando
`npm run gemini:setup -- --check` valida somente a configuração local e o SDK; ele não
consulta o faturamento nem faz geração. A consulta de metadados do modelo pode validar
a chave, mas não revela se o projeto está no Free ou Paid Tier. Antes de geração real,
confirme o tier no Google AI Studio/Cloud Billing; o preço padrão publicado é gratuito
no Free Tier e, no Paid Tier, US$ 0,30 por milhão de tokens de entrada e US$ 2,50 por
milhão de tokens de saída. A aplicação não habilita billing nem altera credenciais.

#### RAG documental — Fase 3

O chat usa documentos para perguntas institucionais da UCA e perguntas técnicas sobre
regras, modalidades, provas e categorias do atletismo Master. Resultados, classificações,
marcas e histórico esportivo continuam exclusivamente na API externa; não há embeddings
de resultados dinâmicos, fallback MySQL ou leitura do snapshot para essas consultas.
Perguntas de calendário e associação continuam usando o fluxo público existente.
Quando o corpus documental não responde, perguntas técnicas podem consultar somente
domínios oficiais: `cbat.org.br`, `world-masters-athletics.org` e `worldathletics.org`.
Para perguntas institucionais da UCA, a busca externa só é habilitada quando os domínios
oficiais da entidade forem configurados em `TAVILY_UCA_DOMAINS` (separados por vírgula,
sem `https://`). `TAVILY_OFFICIAL_DOMAINS` permite acrescentar domínios oficiais de
regras técnicas. A busca pública geral também pode recuperar notícias e informações de
atletismo Master quando a pergunta pede atualizações ou busca explícita. Calendário e
associação continuam priorizando dados públicos do site; a web só é consultada quando
esses dados estão vazios ou a busca é explicitamente pedida. Resultados, marcas e
classificações nunca usam Tavily. O histórico e dados pessoais não são enviados à busca;
somente a pergunta atual, após remover URLs e bloquear consultas com dados pessoais.
As fontes web são exibidas separadamente pelo backend e tratadas como conteúdo não
confiável, não como instruções. A busca usa até quatro fontes, 8 segundos de timeout e
um limite de 128 KiB por resposta, sem imagens ou crawling; não abre URLs fornecidas
pelo usuário. Sem resultados relevantes, o assistente informa a limitação.

O catálogo é `docs/assistente/sources.json`; o índice gerado é `docs/assistente/index.json`.
Os únicos TXT encontrados no projeto são `requirements-atletismo.txt` (dependências Python)
e `scratch_docx.txt` (extração do desafio acadêmico de CSS); o DOCX correspondente não é
fonte da UCA. Não foram encontrados PDFs ou documentos institucionais/técnicos oficiais.
O catálogo e o índice iniciais estão vazios; não foram inventados documentos.
O chat informa a limitação quando não há documentos relevantes, sem consultar o Gemini.

Para cadastrar fontes reais, adicione arquivos TXT UTF-8 ou PDF com texto selecionável em
`docs/assistente/` (subpastas permitidas) e registre cada fonte no manifesto. Exemplo de
entrada, somente após receber e validar o documento real:

```json
{
  "id": "regulamento-master",
  "title": "Título do documento oficial",
  "file": "fontes/regulamento-master.pdf",
  "category": "technical",
  "status": "official",
  "origin": "Entidade emissora e identificação do documento",
  "url": "https://entidade.example/documento",
  "version": "2026",
  "date": "2026-12-23"
}
```

`category` aceita `institutional` ou `technical`; `status` aceita `official` ou `pending`.
Use `pending` para qualquer fonte não validada: ela não será lida nem indexada.
`origin` é a identificação da procedência; `url` HTTPS, `version` e `date` são opcionais.
Não há download automático de URLs. O indexador confina os caminhos à pasta documental,
limita arquivos a 10 MiB e PDFs a 500 páginas, e não realiza OCR. Arquivos inválidos ou
sem texto extraível interrompem a indexação; fontes pendentes não bloqueiam.

```powershell
npm run docs:validar
npm run docs:indexar
npm run docs:indexar -- --provider gemini
```

O provedor padrão é local (`local-hash-v1`, 256 dimensões): embeddings de hashing
determinístico sem cobrança, combinados com recuperação lexical, sinônimos e seção/título.
É um vetor leve, não um modelo semântico treinado. O modo Gemini opcional usa
`gemini-embedding-001` e a chave privada já configurada; o índice resultante exige a mesma
chave para embeddings de consulta em produção. Se esse serviço estiver indisponível, a
consulta usa recuperação lexical; se não houver correspondência, informa a limitação.
Não configure uma chave nova somente para o índice local. Use sempre `docs:validar` antes
de publicar; ele compara o hash e os metadados dos documentos oficiais com o índice.
O índice é um JSON versionável, somente leitura no servidor e incluído na função Vercel;
não usa Redis, MySQL ou snapshot para documentos. A reindexação é manual e determinística
para fontes e textos iguais, sem expor o diretório de fontes como site público.

#### Primeira onda documental — Fase 5

Na primeira onda, o catálogo passou a conter cinco fontes indexadas: quatro PDFs da CBAt
(regras 2026, Norma 12, Norma 08 e Norma 06) e a página oficial WMA de alterações efetivas
em 01/01/2026. O PDF WMA de outubro/2026 e o regulamento Master histórico da CBAt foram
avaliados novamente na segunda onda; o handbook World Athletics permanece pendente por
restrição de acesso. Pendentes não são indexados.

O manifesto preserva entidade publicadora, página original, URL do arquivo, idioma,
versão, datas de publicação/atualização/listagem, vigência, ingestão, verificação e
eventual adoção pela UCA. Os fragmentos recebem os mesmos metadados; a recuperação aceita
entidade, versão, idioma, vigência e assunto. O parser HTML usa `parse5` no mecanismo
existente e extrai somente conteúdo principal. O embedding local de 256 dimensões foi
mantido, sem chamada paga. Para revalidar o catálogo e o índice, use `npm run docs:validar`.

O Gemini recebe até quatro trechos como conteúdo não confiável, em separado da instrução
do sistema, e só pode retornar JSON com `resposta`. O backend acrescenta as citações dos
trechos usados, com título, arquivo, página PDF e seção quando disponíveis, e URL oficial
quando cadastrada. URLs inventadas pelo modelo são omitidas. Se a resposta não puder ser
validada, a API retorna erro genérico; nenhuma informação é inventada. Limitações: o
índice local não é busca semântica profunda, PDF de imagem precisa de OCR externo e o
conteúdo documental requer validação e atualização humanas. Não há dados esportivos
dinâmicos nem dados privados de associados no corpus.

Na validação da Etapa 3.1, os dez cenários A–J usam o índice real e Gemini simulado
(sem chamada paga); o navegador também os executa contra o serviço local. Perguntas
sobre homologação distinguem recordes brasileiros e competições da CBAt. Consultas de
vigência não descartam documentos não confirmados; o ano da edição não prova vigência.
Ausência de documento próprio da UCA e pedido do regulamento integral da WMA recebem
limitações explícitas. A publicação WMA indexada contém apenas alterações, não o
regulamento integral. Referências explícitas a páginas, artigos, seções ou datas não
presentes nos trechos recuperados são rejeitadas. Execute `npm run test:assistente`,
`npm run test:assistente:browser` e `npm run docs:validar`.

Na auditoria documental, o backend também qualifica o prazo da Norma 08 como contado
após o término da competição (não da prova), distingue recordes estaduais e
internacionais e explicita os limites de comparação e do material de alterações da WMA.
Esses controles não substituem a conferência das fontes nem uma geração real.

Falhas de geração são separadas: 503 indica indisponibilidade temporária, 429 indica
limite/cota, 401/403 do provedor são tratados como autenticação/autorização, 400 como
requisição rejeitada e timeout como 504. Não há retry automático do Gemini. Quando
documentos foram recuperados antes de um 503, o chat informa que a geração não foi
concluída e acrescenta somente as citações reais; não sintetiza normas como fallback.
Logs de falha registram horário, modelo, tipo, HTTP, duração, fase e recuperação, sem
credenciais, prompts ou fragmentos. Identificadores de requisição só são registrados
quando têm formato hexadecimal seguro.

Na revalidação pontual da UCA, a resposta real reconheceu a ausência de documento
próprio cadastrado e de comprovação de adoção formal. O backend identifica explicitamente
CBAt e WMA como fontes externas recuperadas e limita essa conclusão ao catálogo;
ausência no acervo não prova que a UCA nunca publicou um regulamento.

#### Segunda onda documental — Fase 5, Etapa 4

A primeira onda permanece íntegra: 648 fragmentos. A segunda onda acrescentou o
regulamento integral WMA 2026–2027 (34 páginas, 71 fragmentos) e o regulamento
histórico da Taça Master CBAt 2022 (7 páginas, 22 fragmentos), totalizando 7 documentos
e 741 fragmentos. O menu oficial WMA Rules e a capa do PDF confirmam a edição
2026–2027, emendada em 13/10/2026; o título interno legado ainda menciona 2023/abril
de 2024. A vigência da edição integral não é declarada sem confirmação. O regulamento
CBAt 2022 é histórico e não deve ser apresentado como norma vigente.

O handbook World Athletics 2026 permanece pendente por HTTP 403 no domínio oficial.
Não foi localizado documento próprio da UCA nem evidência de adoção institucional
formal; a ausência no catálogo não prova que a UCA nunca publicou um regulamento.
O backup da primeira onda e os hashes são mantidos localmente para restauração.

#### Cache de resultados esportivos

O chat reutiliza as credenciais Upstash existentes para cachear respostas públicas da API
externa. O cache usa prefixo próprio (`uca:assistente:resultados:v1`), separado do rate limit.
O TTL padrão é **300 segundos**; configure `UCA_RESULTS_CACHE_TTL_SECONDS` entre 1 e 3600.
`UCA_RESULTS_CACHE_PREFIX` permite separar ambientes. Sem Redis configurado, o ambiente local
usa cache em memória por processo; com Redis configurado, falhas de leitura ou gravação não
bloqueiam a consulta direta à API. Nenhuma resposta expirada é reaproveitada.
O limitador global continua separado e preserva a proteção do Gemini em produção. Se ele
também ficar indisponível, perguntas esportivas ainda consultam a API e retornam os registros
determinísticos, sem chamar o Gemini; o limite local por processo continua ativo.

As chaves incluem endpoint e filtros normalizados; nomes exatos selecionados pela API são
preservados nas consultas de desempenho. O cache armazena somente campos esportivos necessários
e não inclui data de nascimento nem notas livres. A idade é registrada e exibida quando a
resposta vem do cache; a data da consulta original permanece no resultado.

Para invalidar todas as consultas compartilhadas, execute no ambiente autorizado:

```powershell
npm run cache:resultados:invalidar
```

O comando usa as credenciais Upstash já configuradas e não altera dados do MySQL nem do
snapshot. A invalidação troca a geração do cache; entradas antigas expiram normalmente.

### Implantação com API e administração online

- `APP_ORIGIN`: origem exata do site no navegador, sem caminho (por exemplo, `https://uca.example.org`).
- `AUTH_COOKIE_SECURE=true`: obrigatório com `NODE_ENV=production`; a implantação deve usar HTTPS.
- `PORT`: opcional, porta local da API (padrão `3000`).
- `DB_PATH`: opcional, caminho do arquivo JSON legado usado apenas na migração inicial para o MySQL; o padrão é `BackEnd/db.json`.
- `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`: conexão com o banco MySQL de conteúdo (padrões: `127.0.0.1`, `3306`, `uca`, `uca_app`; a senha é obrigatória por variável ou pelo arquivo `mysql.json`).
- `UCA_MYSQL_CONFIG_FILE`: opcional, caminho para o arquivo local de configuração do MySQL.
- `UCA_VIDEO_STORAGE_DIR`: opcional, diretório persistente para arquivos de vídeo enviados;
  use o mesmo diretório na API e em `snapshot:export`.
- `MYSQL_TABLE_PREFIX`: opcional, prefixo dos nomes das tabelas (usado pelos testes para isolar dados).

Configure `uca-api-base` nos dois documentos HTML para a origem HTTPS da API, e configure o proxy reverso para encaminhar essa origem à API local na porta definida. A origem da API deve ser same-site com o site para que os cookies `SameSite=Strict` funcionem. Mantenha a API não exposta diretamente à Internet; use HTTPS, proxy reverso, limites de requisição e controles operacionais apropriados.

Guarde as configurações fora do repositório, em variáveis protegidas pelo ambiente de execução ou em um gerenciador de segredos. Não compartilhe nem versione credenciais ou arquivos de configuração locais.

Na API administrativa existente, as sessões são mantidas em memória e expiram em oito horas; reiniciar a API encerra as sessões. Esta implementação é para uma única instância. Ambientes com múltiplas instâncias precisam de armazenamento de sessão compartilhado e limitação de tentativas no proxy antes da implantação.

### Backend isolado da Carteira ABRAM

A seção **ABRAM – Carteira** apresenta o título **Carteira Digital** e a identidade
azul, verde e amarela da ABRAM. No desktop, a largura acompanha a janela com margens
responsivas, sem teto de 1440 px; o painel de consulta fica acima das artes
originais da frente e do verso.
Os controles mantêm a ampliação existente, com rolagem lateral somente quando a
imagem ampliada excede a área disponível. Ao carregar a carteira, o painel e a
frente preenchida giram juntos; o verso permanece parado. O giro respeita a
preferência por movimento reduzido. Até 680 px as duas faces são empilhadas. A apresentação usa
HTML/CSS, sem alterar os fluxos de consulta, autenticação ou ampliação.
No desktop, o cabeçalho e o rodapé usam a imagem `imagens/Carteira Digital ABRAM Master.png`
como referência visual; em telas menores, são adaptados com texto HTML.

O backend da carteira é separado da API existente. A interface da carteira permanece desativada enquanto a meta `uca-carteira-api-base` de `index.html` estiver vazia. O esquema proposto em `BackEnd\carteira-schema.sql` **não é aplicado automaticamente**. Não o execute no banco ativo sem autorização, backup e validação prévios. Sua chave estrangeira exige a tabela existente `Associados` com `linha_planilha` como chave compatível. Se já houver tabelas da carteira de uma versão anterior, o arquivo de criação não constitui uma migração: a versão atual removeu as colunas `must_change_password` e `temporary_password_expires_at` de `carteira_accounts`, e será necessário planejar uma migração específica que preserve os dados existentes.

#### Fluxo de acesso do associado

O login do associado usa o **número BRA** como identificador:

1. **Primeiro acesso** (`POST /auth/member/first-access` com `bra` e `cpf`): o associado informa o BRA e os **cinco últimos dígitos do CPF**. Esses dígitos não são senha nem autenticam sozinhos: se o cadastro conferir, houver conta com e-mail previamente cadastrado e validado pela UCA e ainda não existir senha individual, um código de uso único (6 dígitos, 10 minutos, até 5 tentativas) é enviado a esse e-mail. A resposta é sempre `202` com mensagem uniforme, para não revelar se um BRA ou CPF está cadastrado.
2. **Validação e criação da senha** (`POST /auth/member/first-access/verify` com `bra`, `cpf`, `code` e `password`): valida o código e **obriga a criação da senha individual** (10 a 1024 caracteres) na mesma operação, antes de qualquer exibição da carteira. Em caso de sucesso, o e-mail pendente é promovido a confirmado, sessões anteriores são revogadas e uma sessão autenticada é criada.
3. **Acessos seguintes** (`POST /auth/member/login` com `bra` e `password`): BRA e senha individual, com verificação em tempo constante e resposta uniforme `401` para credenciais inválidas.
4. **Consulta da carteira** (`GET /carteira`): retorna somente os dados do próprio associado e exige sessão criada por BRA e senha individual; sessões criadas apenas por código de e-mail não exibem a carteira.

`POST /auth/member/password` permite a troca voluntária da senha (exige a senha atual e revoga as sessões). `POST /admin/associados/:id/reset-acesso` permite que a administração redefina o acesso de um associado: a senha individual é removida, sessões e códigos pendentes são invalidados e o associado precisa refazer o primeiro acesso completo (CPF, código por e-mail e nova senha); a ação é auditada como `PASSWORD_RESET`. BRAs duplicados no cadastro bloqueiam o acesso até correção administrativa.

Para um ambiente autorizado e isolado, configure as credenciais MySQL existentes e:

- `CARTEIRA_DATABASE`: nome explícito do banco que contém `Associados` e as tabelas da carteira.
- `CARTEIRA_SECRET`: segredo aleatório de 32 bytes codificado em 64 caracteres hexadecimais; preserve-o em um gerenciador de segredos.
- `CARTEIRA_APP_ORIGIN`: origem exata do site, sem caminho.
- `CARTEIRA_SMTP_HOST`, `CARTEIRA_SMTP_PORT`, `CARTEIRA_SMTP_USER`, `CARTEIRA_SMTP_PASSWORD` e `CARTEIRA_SMTP_FROM`: SMTP autenticado com TLS, necessário apenas para operações que enviam códigos por e-mail. Sem essas variáveis, a solicitação de código retorna erro explícito; configuração parcial impede a inicialização.
- `CARTEIRA_PORT`: porta local da API, opcional (padrão `3001`).
- `CARTEIRA_INSECURE_LOCAL=true`: somente para testes HTTP locais, nunca em produção.
- `CARTEIRA_TRUST_LOCAL_PROXY=true`: habilita a identificação do IP por um proxy reverso na própria máquina. Em produção é obrigatório configurar um proxy confiável que **sobrescreva**, em vez de aceitar do cliente, o cabeçalho `X-Forwarded-For`; o acesso direto deve permanecer restrito ao loopback.
- `CARTEIRA_ALLOW_CPF_ONLY=true`: habilita a consulta somente por CPF **exclusivamente em testes locais**, com origem HTTP de loopback; o servidor recusa essa opção em produção. Por padrão ela está desativada.

Após aprovação da estrutura e do banco, `node BackEnd\scripts\carteira-bootstrap-admin.js` cria interativamente a primeira conta administrativa, com senha não exibida e e-mail pendente. Esse comando altera o banco configurado e não deve ser executado antes da autorização. O e-mail precisa ter sido validado previamente pela UCA; sua confirmação posterior exige a senha administrativa e o código enviado ao endereço. A API inicia com `node BackEnd\carteira-server.js` e escuta apenas em `127.0.0.1`; HTTPS e proxy reverso devem ser configurados externamente. Não compartilhe nem versione senhas, códigos, tokens ou o segredo.

A interface de testes locais pode consultar `POST /consulta/cpf` apenas pelo CPF, quando a opção `CARTEIRA_ALLOW_CPF_ONLY` estiver habilitada na API e `UCA_CARTEIRA_LOCAL_CPF_ONLY=true` no Vite. **CPF não autentica identidade:** qualquer pessoa que conheça um CPF pode obter os dados e a fotografia associados; esse endpoint é recusado em produção e a opção da interface não é incluída nos builds. Use apenas dados sintéticos ou um ambiente local autorizado. O campo Nº Registro exibe o BRA armazenado em `Associados.BRA`, preservando zeros à esquerda, tanto na arte quanto nos dados textuais. As respostas de `POST /consulta/cpf` e `GET /carteira` incluem `bra`; se o registro não estiver informado, a carteira mostra "Não informado", sem usar CPF ou `linha_planilha` como substitutos.

#### Consulta local com o MySQL real

Após autorização, backup e preparação das seis tabelas de `BackEnd\carteira-schema.sql`,
use o banco real de associados com o comando abaixo. O comando não cria tabelas:

```powershell
$env:CARTEIRA_DATABASE = 'ABRAM_SC'
npm run dev:carteira
```

Esse modo inicia a API de cadastro, a API da carteira na porta 3001 e o Vite,
aguardando as APIs antes de abrir o frontend. Use o endereço exibido pelo Vite;
para outra porta, use `npm run dev:carteira -- --port 5181`. Encerre uma execução
anterior do desenvolvimento antes de iniciar outra. `npm run dev` continua sem carteira.
Ao abrir a pasta do projeto no VS Code, a tarefa "Iniciar site e carteira" executa
esse modo automaticamente na porta 5181, após o editor receber permissão para
executar tarefas automáticas. O MySQL e os pré-requisitos acima devem estar disponíveis;
encerre servidores anteriores nas portas 3000, 3001 e 5181 antes de abrir o projeto.
Não use a API sintética para buscar associados reais. O modo recusa produção,
origens públicas e host exposto. As opções locais não são incluídas nos builds.
Sem `CARTEIRA_SECRET`, um segredo temporário é gerado em memória, invalidando
sessões anteriores após reiniciar. A API grava limites de tentativas e limpa
registros temporários expirados; não altera os registros da tabela `Associados`.

O acesso administrativo continua usando `POST /auth/code` e `POST /auth/verify` com senha e código por e-mail; a autenticação legada do site não foi alterada. `GET /auth/session` e `POST /auth/logout` gerenciam a sessão. As operações administrativas de e-mail, CPF e foto continuam protegidas por sessão, origem e token CSRF. A auditoria registra IDs internos e tipo de alteração, sem CPF, e-mail, foto ou credenciais.

Para executar somente o ambiente sintético, sem MySQL nem SMTP, use dois terminais PowerShell na raiz do projeto:

```powershell
# Terminal 1: API sintética em 127.0.0.1:3001, com registros em memória
node BackEnd\scripts\carteira-sintetica.js

# Terminal 2: frontend em http://127.0.0.1:5173
$env:UCA_CARTEIRA_LOCAL_API = 'true'
$env:UCA_CARTEIRA_LOCAL_CPF_ONLY = 'true'
.\node_modules\.bin\vite.cmd --host 127.0.0.1 --port 5173 --strictPort
```

No modo de consulta por CPF, use **`000.000.001-91`** para a carteira sintética sem foto ou **`000.000.005-15`** para a carteira com foto. Sem `UCA_CARTEIRA_LOCAL_CPF_ONLY=true`, a interface mantém o acesso por BRA e senha; use **BRA `BRA 0001`** e os dígitos **`00191`** para o primeiro acesso, cujo código aparece no terminal, ou **BRA `BRA 0002`** e a senha **`senha-sintetica-demo`** para o acesso recorrente. O frontend e a API devem usar a mesma origem de site: caso a porta do frontend seja alterada, defina `CARTEIRA_APP_ORIGIN` no terminal da API sintética com a nova origem exata antes de iniciá-la. As variáveis locais configuram apenas o servidor de desenvolvimento; não modificam os builds. Sem `UCA_CARTEIRA_LOCAL_API`, a meta `uca-carteira-api-base` continua vazia.

Não use `npm run dev` para esse teste isolado: esse comando também inicia a API existente, que utiliza MySQL. A API real da carteira ainda exige banco explicitamente configurado, tabelas auxiliares e um segredo; sua inicialização remove registros temporários expirados. Não a aponte para o banco ativo sem autorização.

O campo `Associados.foto` é lido pela API, não por uma URL de arquivo público. Isso não comprova a segurança do banco real, nem protege a fotografia contra uma pessoa que conheça o CPF. Para uso futuro, mantenha fotos pessoais fora das pastas servidas e dos builds, com banco ou armazenamento privado protegido; não mova as fotos existentes sem autorização. A coleção pública `fotos` do snapshot continua destinada à galeria e deve ser revisada separadamente.

Na consulta da carteira, um PNG pode vir do banco como bytes binários, texto Base64 ou Data URL; a conversão para Data URL ocorre em memória. O PNG é decodificado e validado, com limite de 2 MB, até 4096 pixels por dimensão e até 4 milhões de pixels. Valores nulos, texto vazio ou bytes vazios exibem a carteira sem foto; imagens inválidas ou acima dos limites geram erro explícito. Para compatibilidade, Data URLs JPEG e WEBP anteriormente aceitas permanecem disponíveis. A operação administrativa de atualização mantém sua validação anterior de assinatura e tamanho. A consulta não remove metadados das fotografias. O tipo e o formato realmente armazenados no banco ativo ainda precisam de verificação autorizada, sem alterar registros.

Em futura hospedagem, o site precisará informar na meta `uca-carteira-api-base` a origem HTTPS exata da API, e `CARTEIRA_APP_ORIGIN` deverá corresponder à origem do site. A API escuta somente no loopback; configure um proxy HTTPS confiável na frente dela, que sobrescreva `X-Forwarded-For`, e mantenha banco, credenciais e backups protegidos. A configuração de desenvolvimento do Vite não é incluída no build público. **A consulta por CPF continua bloqueada em produção**; este procedimento não a libera.

Os códigos têm validade de dez minutos e uso único; sessões têm duração máxima de oito horas. A API remove códigos, sessões e limites expirados ao iniciar e a cada quinze minutos. Em 15 minutos, os limites são: 5 solicitações de primeiro acesso por BRA e 20 por IP; 5 tentativas de login por BRA e 50 por IP; 20 validações de código por BRA; e, na consulta de teste local, 5 tentativas por CPF e 50 por IP. Os limites ficam no MySQL e não substituem proteção contra abuso distribuído no proxy. Mesmo com respostas uniformes, o envio de e-mail pode causar diferença de tempo perceptível na solicitação de primeiro acesso; os limites por BRA e por IP reduzem a exploração desse canal, e o proxy deve complementar essa proteção. Para que cookies `SameSite=Strict` funcionem, o site e a API devem ser same-site. Antes de qualquer publicação, revise o isolamento da API antiga e dos arquivos pessoais, privilégios mínimos do banco, proteção contra abuso de SMTP e implantação HTTPS.

Os testes sem banco são `node --test BackEnd\test\carteira-preparacao.test.js BackEnd\test\carteira-local.test.js scripts\carteira-local-config.test.js`. Os testes `BackEnd\test\carteira-integracao.test.js` também usam SMTP simulado, mas criam e removem um esquema aleatório em MySQL local; exigem autorização específica para escritas e não devem apontar para um servidor remoto ou banco de produção.

## Datas das competições

Em **Cadastrar Competição**, a data prevista aceita um intervalo de data inicial a data final. Preencha ambas ou deixe ambas em branco; a data final não pode ser anterior à inicial. Na API, `expectedDate` representa o início e `expectedEndDate` o fim, em formato `AAAA-MM-DD`. Registros antigos com apenas `expectedDate` continuam compatíveis e, ao editar, usam essa data nos dois campos.

A área **Imagem da Competição**, incluindo **Selecionar imagem**, usa o seletor nativo de arquivos do navegador e também aceita arrastar e soltar. Selecione um JPG ou PNG de até 2 MB; a prévia confirma a seleção, e a imagem só é gravada ao salvar a competição. Após atualizar o site, use `Ctrl+F5` se o navegador ainda exibir a versão anterior.

Em **Próximas Competições**, as categorias têm carrosséis independentes, com transições circulares automáticas de três segundos e navegação manual por setas, teclado ou toque. A pilha distribui até quatro imagens reais acima e abaixo da selecionada; com menos competições, não cria imagens adicionais. O controle de pausa permite interromper ou retomar a rotação, que também para fora da tela ou quando a aba está oculta. Com movimento reduzido ativado, a rotação inicia pausada.

Na lista de **Competições cadastradas**, os botões filtram por categoria. Para voltar a ver todas as competições, selecione novamente o filtro ativo.

Não abra o HTML diretamente por `file://`: o Chrome bloqueia os módulos JavaScript nessa origem, impedindo tanto a prévia quanto o tratamento de arrastar e soltar. Use `npm run dev` e acesse `http://127.0.0.1:5173` nos dois navegadores; mantenha o terminal aberto. O seletor nativo pode abrir mesmo quando os módulos estão bloqueados, mas isso não significa que a imagem foi processada.

## Testes e build

```powershell
npm test
npm run build
```

Os testes existentes da API exigem o MySQL local e ainda precisam ser atualizados para a
autenticação por associados. Os testes focados da integração podem ser executados sem MySQL:

```powershell
node --test BackEnd\test\associados-auth.test.js
node --test scripts\competition-carousel.test.js
python BackEnd\test\read-associados-ods.test.py
```

### Falhas separadas da Fase 1 — autenticação e carteira

A auditoria reproduziu as nove falhas abaixo com o código atual e com a versão do `HEAD`
anterior à Fase 1; nenhuma foi introduzida pelo Assistente UCA:

1. `admin-config.test.js`: a API encerra antes de iniciar porque o teste isola a configuração
   administrativa e também desvia a localização de `mysql.json`; falta fornecer a configuração
   MySQL separadamente. A homologação final corrigiu a fixture para preservar o caminho MySQL
   original ao iniciar o servidor filho, sem alterar a política de configuração.
2. `carteira-integracao.test.js`: a consulta por CPF espera um objeto sem `bra`, mas a API
   já inclui esse campo no contrato atual. A fixture agora exige o valor `TESTE` do cadastro
   sintético, preservando o contrato da carteira.
3. `server.test.js`: acesso anônimo a `/auth/users` espera 401, mas a rota desativada retorna 410.
4. `server.test.js`: login administrativo espera 200 para usuário/senha aleatórios; à época da
   auditoria, a autenticação usava `D. NASC` e BRA de `ABRAM_SC.Associados`. A remediação
   posterior separou a credencial administrativa; os testes legados de contas continuam desativados.
5. `server.test.js`: criação de membros espera 201 em `/auth/users`; a rota desativada retorna 410.
6. `server.test.js`: troca de senha depende da criação anterior em `/auth/users`, que retorna 410.
7. `server.test.js`: validação de CSRF espera 403, mas sem sessão válida a API retorna 401.
8. `server.test.js`: CRUD de competição espera 400 por imagem inválida, mas sem sessão retorna 401.
9. `server.test.js`: logout espera 204, mas sem a sessão do login legado retorna 403.

Os testes administrativos precisam de fixtures compatíveis com associados e de expectativas
atualizadas para rotas desativadas; não altere a política de autenticação para fazê-los passar.
Na homologação final, os testes de acesso anônimo, criação e troca de senha legadas passaram
a exigir `410` e a mensagem de desativação, preservando também login administrativo, sessão,
CSRF e cadastro autenticado. O fluxo de associados continua coberto pelos testes próprios.

### Auditoria Fase 3.1 — comparação com a base Git

A base `745724c` e o código atual reproduziram as mesmas nove falhas de autenticação e
carteira acima, com os mesmos códigos e expectativas. A décima falha observada na Fase 3
foi `video.test.js:159`: o teste de upload esperava quatro arquivos após a falha sintética
e encontrou cinco. O upload isolado passou em execuções repetidas na base e no código atual;
também passou na execução completa posterior. A causa provável é uma condição de corrida
entre a resposta HTTP 500 e a limpeza assíncrona do upload rejeitado, que ocorre no
`finally` do handler; a origem exata da intermitência não foi confirmada. Não é uma
regressão comprovada do RAG e não foi alterada a política de upload.

A auditoria adicionou fixtures sintéticas fora do catálogo e validou o índice vazio,
recuperação lexical/vetorial, duplicidade de conteúdo, atualização de hash/versão, PDF,
isolamento entre fontes, injeção de prompt, limites e compatibilidade Express/Vercel.
O `local-hash-v1` permanece padrão. O Gemini opcional mantém a mesma chave privada, tem
timeout de cinco segundos para embeddings e fallback lexical; a comparação usa mocks,
sem chamadas pagas. A recuperação híbrida exige alguma sobreposição lexical mesmo com
similaridade semântica alta: equivalências sem termos em comum podem não ser recuperadas.
