# Verificações e histórico de testes — CADMIV

## Alcance deste documento

Este documento reúne os resultados anteriormente registrados, as confirmações posteriores do proprietário e as pendências conhecidas. Ele substitui a apresentação de uma única contagem antiga como se descrevesse toda a plataforma atual.

Nesta revisão dos documentos não houve nova execução da suíte completa, auditoria de dependências, cobrança, envio de aviso, restauração de banco ou publicação. Não existe uma nova contagem global de testes aprovada nesta rodada.

Os registros abaixo distinguem:

- **Teste local registrado:** executado anteriormente em ambiente isolado, com adaptadores ou serviços simulados quando indicado.
- **Confirmação do proprietário:** comportamento relatado ou mostrado no serviço/aparelho utilizado durante o trabalho.
- **Pendente:** falta confirmação suficiente do cenário atual; não significa necessariamente que a função esteja ausente ou com defeito.

## Confirmações no serviço e nos aparelhos

| Cenário | Evidência e alcance |
| --- | --- |
| Publicação | O proprietário confirmou GitHub atualizado e Render Live nas entregas recentes. Live não comprova todas as funções. |
| Salvamento do cadastro | Cadastro de teste preenchido avançou de `cadastro.html` para `validar.html`. A Área do Cliente posteriormente exibiu os dados esperados e a situação PENDENTE. |
| Carregamento da conta | Após a correção registrada de `/api/me`, o proprietário conferiu nome, telefone e modelo do veículo na Área do Cliente. |
| Formulário incompleto | Mensagem “Preencha as lacunas para Prosseguir” confirmada pelo proprietário. |
| Alinhamento dos planos | Layout confirmado no laptop e em iPhone, com as descrições e os valores nas posições aprovadas. |
| Quadro de agradecimento | Publicado como imagem separada; proprietário confirmou moldura inteira e letras visíveis no laptop e no celular. Etapa concluída. |
| Instalação | Ícone e abertura da página inicial confirmados no laptop e no iPhone. Ícone antigo do celular foi removido pelo proprietário. |
| Escolha inicial dos avisos | No cadastro publicado, as duas opções foram observadas inicialmente desmarcadas. |
| Persistência da escolha | Na Área do Cliente, “não receber” e “autorizar” permaneceram após atualização da página. A troca entre as opções foi confirmada. |
| Notificação no aparelho | Recebimento no Windows e na central de notificações confirmado durante o teste preparado. O telefone usado como login não é o destinatário de um SMS nesse fluxo. |
| Aviso por vencimento | E-mail e notificação recebidos em simulação controlada de validade de um cadastro fictício. Essa evidência não comprova renovação paga. |
| Encerramento da simulação | Ferramenta informou encerramento, cadastro fictício novamente PENDENTE, sem datas de ativação e com histórico dos avisos preservado. |
| Recuperação de login | O proprietário relatou funcionamento após a publicação da função. |
| PIX de adesão | O histórico registra um pagamento real controlado, confirmação da adesão e conferência do crédito. Não é prova do fluxo completo de renovação. |
| Backup e recuperação | Backup manual e restauração em destino isolado confirmados pelo proprietário; foram conferidas quantidades de 15 tabelas. Agendamento e segunda cópia continuam pendentes. |

Não repetir essas etapas apenas para revisar a redação dos documentos. Uma mudança funcional, falha nova ou dúvida específica pode justificar nova verificação.

## Verificações locais posteriores registradas

### Preferência de renovação

Os registros da implementação documentam testes locais de HTTP/Express, PostgreSQL embarcado e navegador para:

- Recusa de escolha ausente ou inválida e de versão incompatível; registro de “sim” e “não”.
- Exigência de autenticação e isolamento entre contas.
- Respeito à recusa nos envios de renovação por e-mail e por notificação, inclusive quando a preferência muda durante o processamento de itens pendentes.
- Preservação dos avisos já enviados e tratamento de resultado incerto sem repetição cega.
- Reautorização sem reenviar automaticamente uma entrega concluída.
- Edição autenticada sem apagar os demais dados privados e sem sobrescrever uma escolha posterior feita em outra janela.
- Escolha na conta separada da permissão de notificação no aparelho.
- Atualização da preferência mesmo quando a notificação no aparelho não está disponível; restauração da interface quando o salvamento falha.
- Cadastro sem escolha bloqueado e cadastro com recusa aceita quando os demais campos são válidos.

Esses cenários usaram serviços de envio simulados e banco isolado. Não geraram cobrança nem envio externo. A persistência no serviço publicado foi confirmada separadamente pelo proprietário, conforme a tabela anterior.

Cadastros legados sem a nova preferência conservam o tratamento anterior até registrar uma escolha. Não se deve interpretar ausência de escolha como uma autorização nova comprovada.

### Interface do cadastro e imagem

- Houve conferência local das linhas dos planos em larguras de 320 a 1440 pixels, seguida de confirmação do layout pelo proprietário em aparelhos reais.
- O quadro horizontal foi renderizado em imagem com fundo branco e letras pretas; a revisão final reforçou os traços e aumentou as letras.
- A imagem separada carregou sem ultrapassar a largura do formulário nas verificações locais de 320, 390, 760 e 1440 pixels.
- Os controles, campos e scripts do cadastro foram comparados com o arquivo enviado para a alteração da moldura; a mudança visual não substituiu suas funções.
- A inclusão do nome da imagem na lista pública do servidor e a sintaxe do arquivo alterado foram verificadas na entrega.

Uma captura local ou um teste automatizado de largura não equivale, sozinho, a teste em Safari, câmera física ou impressão. A aprovação do quadro em laptop e celular veio depois, por confirmação explícita do proprietário.

## Histórico das execuções de setembro de 2026

As contagens abaixo pertencem a versões e conjuntos diferentes. **Não devem ser somadas**, tratadas como contagem atual ou interpretadas como uma única execução integral.

| Etapa histórica | Resultado registrado |
| --- | --- |
| Fundação inicial | 30 testes reportados: 28 cenários e dois agrupadores; zero falhas e ignorados naquela execução. |
| 18/09 — cartão e consulta | 31 testes locais aprovados. |
| 18/09 — recuperação de senha | 35 testes reportados: 33 da suíte ampliada e dois adicionais. Provedor de e-mail simulado. |
| 19/09 — fotos e cartões | 37 testes reportados, com o teste de cartões corrigido e reexecutado. |
| 20/09 — formulário com fotos | Registro de 38 testes, seguido de 39 após a inclusão da verificação do formulário. |
| 20/09 — edição e exclusão | 42 testes reportados, com reexecuções dos conjuntos de formulário/edição e integração. |
| 22/09 — alertas | 36 testes dos conjuntos selecionados de frontend, edição e integração; não era uma nova contagem global. |
| 24/09 — renovação e nota fiscal | 49 testes na suíte e um teste adicional de telas aprovado isoladamente; total reportado de 50 no conjunto daquela etapa. Uma tentativa combinada teve falta de memória. |
| 24/09 — setas de preenchimento | 11 testes selecionados de formulário e edição aprovados. |

As verificações históricas usaram Node.js 24, Express, PGlite e jsdom, conforme a etapa. PGlite executou SQL em PostgreSQL embarcado isolado; jsdom verificou estrutura e comportamento, com APIs de imagem/câmera simuladas quando necessário.

### Cobertura histórica preservada

- Normalização da identificação, caracteres inválidos, tamanhos e duplicidade pela API e pela restrição UNIQUE.
- Requisições concorrentes no ambiente embarcado e desfazimento de cadastro incompleto após erro.
- Maioridade, datas, CPF, telefone, e-mail, senha, marca e responsabilidade por dependentes.
- Hash de senha, autenticação, sessão, logout, isolamento de contas e limitação de tentativas.
- Edição dos campos permitidos, preservação dos campos protegidos e invalidação dos links anteriores nas condições testadas.
- Exclusão autenticada, cancelamento da confirmação, remoção dos dados relacionados e invalidação do QR antigo.
- Foto válida, imagem corrompida, isolamento, persistência, remoção e desfazimento da gravação em caso de erro.
- Validade, aniversário de um ano, 29/02 e recusa de confirmação financeira forjada nos cenários daquela versão.
- Nota fiscal e origem sem nota, doação/presente, erros de preenchimento, foco e botões de mostrar/ocultar senha.

### Limites e mudanças desde esses resultados

- PGlite não comprova concorrência entre processos nem comportamento de uma infraestrutura remota completa.
- A consulta pública e o painel mudaram desde a fundação. Os testes antigos de “nenhum telefone ou dado de saúde público” e “painel indisponível” não descrevem as regras atuais.
- A consulta atual inclui telefone na situação ROUBO e pode incluir saúde/emergência mediante autorização registrada. Esses ramos precisam ser considerados numa nova suíte completa.
- PIX passou a estar integrado posteriormente. O teste antigo de “PIX indisponível” pertence à preparação inicial.
- As notas antigas de “nenhuma publicação” e “nenhum pagamento real” descreviam aquelas rodadas locais. Posteriormente houve publicação e pagamento controlado.
- As auditorias npm sem vulnerabilidades reportadas eram resultados pontuais daquela data. Nenhuma nova auditoria foi executada nesta revisão e não há declaração de ausência atual de vulnerabilidades.

## Pendências conhecidas

| Prioridade | Próxima verificação |
| --- | --- |
| Cópias de segurança | Definir e conferir execução automática, retenção, segunda cópia protegida e recuperação. Backup manual restaurado não comprova que o agendamento exista. |
| Renovação financeira | Encerrar a validação do fluxo publicado: condições da renovação, valor, confirmação, datas e prevenção de repetição, com ambiente e escopo previamente definidos. Não criar novo pagamento real por iniciativa própria. |
| Preparação comercial | Conferir preços finais e ambiente financeiro, textos de autorização/divulgação e condições de uso. Não inferir esses itens a partir de esboços. |
| Regressão final | Executar e registrar a suíte compatível com os arquivos escolhidos para lançamento, incluindo as regras atuais de consulta pública e acesso administrativo. |
| Aparelhos e impressão | Encerrar as verificações de câmera, foto, impressão física e aparelhos pretendidos para os quais não haja evidência atual suficiente. |

O histórico relata teste físico de câmera pelo proprietário em etapa anterior. Isso não equivale a comprovar todos os aparelhos ou a paginação física atual. Recuperação de senha também tem cobertura local histórica, mas a recuperação de login confirmada não substitui a comprovação de todos os fluxos de recuperação.

## Reproduzir testes em ambiente separado

Os comandos dependem dos arquivos de teste e do `package-lock.json` da versão examinada. Não copie uma suíte antiga sobre os arquivos atuais apenas para reproduzir uma contagem.

1. Prepare uma cópia separada do projeto e instale as dependências com `npm ci`.
2. Execute `npm test` e leia o resultado completo, inclusive testes ignorados e requisitos de configuração. O comando sozinho não garante que todas as integrações foram executadas.
3. Para integração com PostgreSQL de servidor, use `CADMIV_TEST_DATABASE_URL` de um banco vazio exclusivo para testes. Nunca forneça a conexão do banco principal às suítes que criam ou alteram registros.
4. Na execução histórica embarcada/DOM, PGlite e jsdom eram instalados em pasta separada e indicados por `CADMIV_TEST_PGLITE` e `CADMIV_TEST_JSDOM`.
5. O comando histórico `node --test --test-isolation=none test/*.test.js` contornava uma restrição de processos no ambiente Windows utilizado. Sua necessidade e compatibilidade devem ser conferidas no ambiente da nova execução.
6. Registre versão, ambiente, cenários, quantidades, falhas e itens ignorados. Resultados locais, respostas de provedores e confirmações no aparelho devem permanecer identificados separadamente.

Não coloque dados de acesso, endereços de banco com senha, conteúdo de backups ou dados pessoais nos resultados publicados. Uma revisão de documentação não precisa de conexão ao banco principal ou de novos envios aos clientes.

## Como encerrar uma etapa

Marque como concluído somente o cenário com evidência suficiente. Registre a limitação quando o provedor foi simulado ou quando o resultado foi apenas visual. Se uma pendência for encerrada posteriormente, atualize este documento e o resumo de [LEIA-ME.md](LEIA-ME.md), sem apagar a diferença entre histórico e versão atual.
