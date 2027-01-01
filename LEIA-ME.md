# Plataforma CADMIV

## Objetivo e situação desta documentação

A CADMIV oferece cadastro de titular e veículo, Cartão Digital, Área do Cliente, pagamento por PIX, consulta por identificação/QR-code e avisos de renovação.

Este documento substitui as orientações antigas de preparação inicial. Ele reúne as implementações e as confirmações registradas durante o desenvolvimento. O resultado e o alcance de cada verificação estão em [TESTES.md](TESTES.md).

O serviço `cadmiv-teste` está publicado no Render. O proprietário confirmou a exibição do quadro de agradecimento no laptop e no celular. Essa confirmação visual não equivale à aprovação de todas as funções para lançamento comercial.

O ambiente é usado para desenvolvimento e cadastros de teste. Entretanto, a integração financeira já foi utilizada em um pagamento real controlado. O nome do serviço não garante que uma cobrança seja simulada.

## O que está implementado

| Área | Situação registrada |
| --- | --- |
| Cadastro | Persistência em PostgreSQL, validação no servidor, identificação normalizada do veículo e recusa de duplicidade. Novo cadastro começa como PENDENTE. |
| Acesso do cliente | Login, sessão, carregamento dos próprios dados, edição permitida e exclusão autenticada. |
| Recuperação de acesso | Recuperação de senha e de login por e-mail implementadas. A recuperação de login foi confirmada pelo proprietário no serviço publicado. |
| Cartão Digital | QR individual, fotos opcionais, situação e validade verificadas pelo servidor; preparação para visualização e impressão. |
| PIX | Integração Efí implementada, com confirmação no servidor. Houve pagamento controlado com ativação e crédito confirmados no histórico do projeto. |
| Renovação | Telas, regras de validade, cobrança e confirmação implementadas; falta encerrar a validação completa do fluxo financeiro de renovação publicado. |
| Administração | Acesso administrativo e painel financeiro implementados. O painel não deve mais ser descrito como uma página simplesmente indisponível. |
| Avisos | Preferência de recebimento no cadastro e na Área do Cliente; envio por e-mail e notificação nos aparelhos. Recebimento por vencimento confirmado em simulação controlada. |
| Instalação | Instalação como aplicação web confirmada em laptop e iPhone. O ícone atual abre a página inicial. |
| Cópias de segurança | Backup manual e restauração isolada confirmados. Agendamento, retenção e segunda cópia protegida ainda precisam ser concluídos. |

Implementado não significa que todas as combinações de uso já foram verificadas no serviço publicado. Consulte as distinções em TESTES.md antes de planejar novos testes.

## Fluxo das páginas

- Entrada: `index.html` → `apresentacao.html`.
- Novo cadastro: orientações de `fiscalizacao.html` e `termos.html` → `cadastro.html` → `validar.html` → acesso à Área do Cliente, conforme autenticação e situação.
- Cliente cadastrado: `login.html` → `botao.html`, com os encaminhamentos previstos para vencimento e renovação.
- A Área do Cliente permite conferir os dados, a situação, as ações disponíveis e a escolha dos avisos.
- `cartao.html` depende das condições verificadas pelo servidor; abrir um endereço diretamente não confirma pagamento nem ativa cadastro.
- A consulta pública informa a situação e os campos permitidos do veículo. Ela não substitui conferência de identidade ou consulta a bases externas.

## Cadastro e situação do veículo

O servidor valida os campos obrigatórios, a maioridade e a identificação do veículo. A verificação antecipada no formulário ajuda no preenchimento; a restrição de duplicidade no banco também protege o envio direto à API.

Na edição, as alterações devem respeitar os campos permitidos pelo servidor. Dados de identificação, plano, situação e datas protegidas não podem ser alterados apenas modificando o HTML ou o pedido enviado pelo navegador.

Um cadastro PENDENTE foi salvo, mas ainda não está ativo. Escolher receber avisos, instalar o ícone ou concluir o formulário não comprova pagamento. A exclusão do cadastro também não executa reembolso ou transferência automática de titularidade.

As fotos opcionais são tratadas pela aplicação e armazenadas no banco. Não devem ser consideradas documentos de comprovação de identidade. As condições atuais de câmera, upload e impressão precisam ser conferidas no aparelho quando houver alteração nesses recursos.

## Pagamento e renovação

As afirmações antigas de que “PIX não está integrado” e “não há ativação automática” pertencem à preparação inicial e não descrevem mais a implementação atual.

A confirmação financeira deve vir do processamento no servidor com o provedor. O navegador não pode declarar uma cobrança paga por conta própria. O sucesso anterior de uma adesão não comprova, sozinho, o fluxo completo de uma renovação paga.

Antes de disponibilizar a operação comercial, ainda é necessário encerrar a conferência dos preços de adesão e renovação, do ambiente financeiro pretendido e do fluxo publicado de renovação. Preços vistos em esboços ou utilizados em testes não devem ser tratados como preços comerciais definitivos.

Não repita um pagamento real apenas para conferir uma correção visual ou documental. Testes financeiros precisam ter ambiente, valor e objetivo definidos antes da execução.

## Escolha e recebimento dos avisos

- No cadastro novo, as duas opções começam desmarcadas. O cliente escolhe receber ou não receber avisos de renovação; ambas as escolhas permitem prosseguir quando os demais dados estão corretos.
- A escolha fica registrada no servidor e pode ser alterada na Área do Cliente. O proprietário confirmou que “sim” e “não” permanecem após atualizar a página.
- A recusa explícita impede novos envios de renovação por e-mail e por notificações nos aparelhos, inclusive itens pendentes tratados pela rotina. Ela não apaga mensagens já entregues nem interrompe um envio que já tenha sido encaminhado ao provedor.
- A escolha dos avisos de renovação não desativa os e-mails de recuperação de acesso. A informação de situação dentro da Área do Cliente continua disponível.
- Permitir avisos na conta e autorizar notificações em um aparelho são ações diferentes. O botão de ativação no aparelho pode solicitar a permissão do navegador.
- Desativar a notificação de um aparelho não equivale a recusar globalmente os avisos da conta.
- Instalar o ícone não autentica automaticamente o cliente, não concede permissão de notificação e não dispensa acesso à internet para consultar dados atualizados.
- Cadastros anteriores sem escolha registrada não devem ser apresentados como se tivessem dado um novo consentimento. A implementação conserva o tratamento anterior até que uma escolha seja registrada; esse comportamento merece consideração na preparação comercial.

O aviso é destinado ao período de proximidade do vencimento, conforme as regras do servidor. Resposta HTTP 200 do processo ou mensagem aceita pelo serviço de envio não comprova leitura no aparelho. Não há garantia de entrega em horário exato ou com o dispositivo desconectado.

## Dados exibidos na consulta pública

A descrição antiga de que a consulta pública nunca retorna telefone ou dados de saúde precisa ser substituída pelas condições atuais:

- O retorno básico inclui situação, mensagem e identificação permitida do veículo, como marca, modelo, cor, chassi e tipo de identificação.
- Na situação ROUBO, o código atual inclui o telefone de contato do titular na consulta pública.
- Dados de saúde e emergência podem ser incluídos quando houver autorização expressa registrada e compatível com a versão do aviso utilizada pela aplicação.
- Nome, CPF, endereço e o objeto privado completo não fazem parte desse retorno público.
- A escolha de divulgar saúde/emergência é diferente da escolha de receber avisos de renovação.

Estas são condições de funcionamento observadas no código consultado, não uma declaração de certificação jurídica ou de segurança. A revisão para lançamento precisa considerar essas divulgações e os respectivos textos de autorização.

## Arquivos principais

| Arquivo | Função |
| --- | --- |
| `server.js` | Inicialização, autenticação, validações, APIs e lista dos arquivos que podem ser exibidos. |
| `schema.sql` e módulos de persistência | Estrutura e atualizações do banco utilizadas pela aplicação. |
| `cadastro.html`, `cadastro.js`, `cadastro-edicao.js` | Formulário, envio, edição e escolha dos avisos. |
| `botao.html`, `cliente.js` | Área do Cliente e suas ações. |
| `financeiro.js`, `efi-pix.js` | Regras financeiras e integração PIX. |
| `notificacoes.js`, `push-renovacao.js`, `lembretes.js`, `preferencia-renovacao.js` | Interface, envio e respeito à escolha de renovação. |
| `cadmiv-push-sw.js`, `cadmiv.webmanifest` e ícones | Recursos da aplicação instalada e das notificações. |
| `agradecimento-cadmiv.png` | Quadro horizontal de agradecimento, separado do HTML. |
| `LEIA-ME.md`, `TESTES.md` | Orientações e evidências; não executam a aplicação. |

Para abrir uma cópia local do cadastro e ver o quadro, `agradecimento-cadmiv.png` precisa estar na mesma pasta de `cadastro.html`. Essa abertura local serve à conferência visual; não substitui o serviço para salvar dados ou efetuar login.

No serviço publicado, o nome da imagem também está incluído na lista permitida do servidor. Não é necessário expor toda a pasta do projeto para disponibilizar essa imagem.

## Manutenção do serviço existente

1. Trabalhe a partir dos arquivos atuais da branch utilizada pelo serviço, preservando as demais alterações já publicadas.
2. Envie somente os arquivos da atualização pretendida, com os nomes e caminhos corretos. Não substitua a aplicação inteira por um pacote antigo.
3. Não recrie o serviço ou o banco para atualizar esta documentação ou uma imagem.
4. Preserve as variáveis existentes. Credenciais, certificados, URLs de banco com senha, cópias de banco, `.env` e `node_modules` não devem ser enviados ao repositório.
5. A inicialização é por `server.js`, com `npm start`. O projeto consultado declara Node.js 24; o comando de instalação utilizado no Render é `npm ci`.
6. Aguarde o deploy e confira apenas o comportamento afetado. O estado Live indica a publicação, mas não comprova todos os fluxos funcionais.

O serviço consultado utiliza PostgreSQL no Neon. As orientações antigas para criar obrigatoriamente um novo PostgreSQL no Render não são instruções para a instalação atual. Nunca publique o valor de `DATABASE_URL`.

O plano gratuito do Render tem limites de uso e não representa capacidade ilimitada. Esta revisão documental não altera planos, configuração de cobrança ou serviços. Confira o consumo e as regras atuais na documentação oficial: [Deploy for Free](https://render.com/docs/free).

## Pendências para a próxima etapa

1. Organizar backup automático, retenção e uma segunda cópia protegida, com verificação da recuperação.
2. Encerrar a validação do fluxo financeiro de renovação publicado e a conferência dos valores e do ambiente pretendidos.
3. Revisar os textos de divulgação de dados, as autorizações e as condições de uso antes do lançamento comercial.
4. Conferir impressão física, cobertura dos aparelhos pretendidos e demais cenários sem confirmação atual quando forem necessários para o lançamento.
5. Executar uma verificação final da versão escolhida para lançamento, registrando resultados e limitações. Não apresentar os totais históricos como uma suíte integral executada na versão atual.

## Como interpretar o histórico

As entregas de setembro documentavam a fundação do projeto. Desde então foram acrescentados PIX, administração, avisos, instalação e outras correções. As instruções antigas de primeira implantação e os estados “ainda não integrado” não devem substituir o estado resumido aqui.

Esta revisão foi documental: não executou novas cobranças, não repetiu a suíte completa, não acessou credenciais e não alterou a configuração do Render. Veja [TESTES.md](TESTES.md) para distinguir histórico local, confirmação do proprietário e pendências.
