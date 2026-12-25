# Funcionalidades

> A coluna Fase segue o [planejamento](01-planejamento.md). F1 a F6 formam a v1.0. "Avaliar" só entra se houver demanda.

## 1. Receber e ler

| ID  | Recurso                                                                   | Fase |
| --- | ------------------------------------------------------------------------- | ---- |
| R01 | Receber em qualquer domínio conectado                                     | F2   |
| R02 | Guardar o original antes de processar e reprocessar se a leitura falhar   | F2   |
| R03 | Descartar duplicadas                                                      | F2   |
| R04 | Agrupar em conversas, com opção de ver mensagem a mensagem                | F2   |
| R05 | Entrada, Enviados, Rascunhos, Agendados, Arquivados, Spam, Lixeira, Todos | F2   |
| R06 | Caixa unificada, sem limite de quantidade de caixas                       | F2   |
| R07 | Não lidas, estrela, arquivar, excluir e mover, com desfazer               | F2   |
| R08 | Ações em massa e "selecionar tudo" na pasta inteira                       | F2   |
| R09 | HTML sanitizado e isolado, legível no tema escuro                         | F2   |
| R10 | Imagens remotas bloqueadas, com exceção por remetente                     | F2   |
| R11 | Anexos: ver, baixar e alertar sobre arquivos perigosos                    | F2   |
| R12 | Resultado de SPF, DKIM e DMARC visível na mensagem                        | F2   |
| R13 | Tempo real                                                                | F2   |
| R14 | Baixar e ver o original                                                   | F2   |
| R15 | Texto citado recolhido                                                    | F2   |
| R16 | Leitura em duas ou três colunas                                           | F2   |
| R17 | Descadastro em um clique                                                  | F5.5 |
| R18 | Adiar mensagem                                                            | F5.5 |
| R19 | Logo do remetente (BIMI), buscado pelo servidor                           | F9   |

## 2. Organizar e buscar

| ID  | Recurso                                                            | Fase |
| --- | ------------------------------------------------------------------ | ---- |
| O01 | Busca por palavra, prefixo, frase exata e exclusão                 | F2   |
| O02 | Operadores: remetente, destinatário, assunto, anexo, estado e data | F2   |
| O03 | Resultados sem falhar com muitos itens (acima de 100)              | F2   |
| O04 | Pastas e etiquetas: criar, renomear e excluir                      | F5.5 |
| O05 | Filtros com condições e ações, com prévia do que seria afetado     | F5   |
| O06 | Bloquear remetente ou domínio                                      | F5   |
| O07 | Atalhos de teclado e paleta de comandos                            | F2   |
| O08 | Aba de promoções e gestão de assinaturas de newsletter             | F9   |

## 3. Escrever e enviar

| ID  | Recurso                                                           | Fase                                            |
| --- | ----------------------------------------------------------------- | ----------------------------------------------- |
| E01 | Editor rico, com versão em texto simples                          | F3                                              |
| E02 | Responder, responder a todos e encaminhar com anexos              | F3                                              |
| E03 | Rascunho salvo automaticamente                                    | F3                                              |
| E04 | Assinatura por caixa, que não some ao digitar                     | F3                                              |
| E05 | Sugestão de destinatários                                         | F3                                              |
| E06 | Desfazer envio                                                    | F3                                              |
| E07 | Agendar envio                                                     | F3                                              |
| E08 | Anexos e imagens no corpo; arquivo grande vira link com validade  | F3                                              |
| E09 | Escolher o endereço de envio entre caixa e aliases                | F3                                              |
| E10 | Falha de envio sempre visível, com nova tentativa                 | F3                                              |
| E11 | Provedores: Cloudflare, Resend, Amazon SES, Brevo, Mailjet e SMTP | Cloudflare, Resend e SMTP na F3; demais na F5.5 |
| E12 | Troca automática de provedor no limite                            | F5.5                                            |
| E13 | Modelos de mensagem                                               | F5.5                                            |
| E14 | Resposta automática, no máximo uma por dia por remetente          | F5.5                                            |
| E15 | Lembrete se ninguém responder                                     | F7                                              |
| E16 | Grupos de destinatários                                           | F7                                              |
| E17 | Enviar por endereço externo verificado                            | Avaliar                                         |
| E18 | Criptografia OpenPGP                                              | Avaliar                                         |
| E19 | Confirmação de leitura                                            | Não: conflita com a privacidade                 |

## 4. Domínios, caixas e usuários

| ID  | Recurso                                                                   | Fase    |
| --- | ------------------------------------------------------------------------- | ------- |
| A01 | Conectar domínio com DNS e rotas configurados                             | F4      |
| A02 | Mostrar o que será alterado no DNS antes de aplicar                       | F4      |
| A03 | Diagnóstico do domínio e reparo por item                                  | F4      |
| A04 | Avisar sobre regras que desviam mensagens                                 | F4      |
| A05 | Caixas sem limite                                                         | F4      |
| A06 | Aliases, `nome+etiqueta@` e catch-all                                     | F4      |
| A07 | Endereço mascarado que pode ser desligado                                 | F5.5    |
| A08 | Encaminhar cópia para endereço verificado                                 | F5.5    |
| A09 | Usuários sem limite, com papéis: dono, admin e membro                     | F4      |
| A10 | Admin não lê caixas alheias sem se adicionar, e isso fica registrado      | F4      |
| A11 | Desativar e excluir com prazo de recuperação                              | F4      |
| A12 | Painel com tráfego, entregas e uso dos limites do Cloudflare              | F4      |
| A13 | Registro de atividades e de entregas                                      | F4      |
| A14 | Nome, logo e favicon próprios                                             | F5.5    |
| A15 | Caixas compartilhadas com permissão de ler, enviar e gerenciar            | F8      |
| A16 | Atribuir conversa e notas internas                                        | F8      |
| A17 | Criar e desativar contas em lote                                          | F8      |
| A18 | Domínios em outras contas Cloudflare                                      | Avaliar |
| A19 | Foto da pessoa e da caixa, com recorte                                    | F5.5    |
| A20 | Avatares prontos, com cores e desenhos                                    | F5.5    |
| A21 | Foto de quem escreve: logo da empresa (BIMI) e, para quem ligar, Gravatar | F5.5    |
| A22 | Guia para a foto aparecer em outros serviços                              | F5.5    |

## 5. Conta e segurança

| ID  | Recurso                                                    | Fase |
| --- | ---------------------------------------------------------- | ---- |
| S01 | Passkey, senha e TOTP com códigos de recuperação           | F1   |
| S02 | Chave de recuperação do dono                               | F1   |
| S03 | Sessões ativas, com sair de um ou de todos os dispositivos | F1   |
| S04 | Redefinição de senha por e-mail de recuperação             | F4   |
| S05 | Confirmar identidade em ações sensíveis                    | F1   |
| S06 | SSO com OpenID Connect                                     | F8   |
| S07 | Senhas de aplicativo                                       | F10  |

## 6. Spam e entregabilidade

| ID  | Recurso                                                | Fase |
| --- | ------------------------------------------------------ | ---- |
| D01 | Pontuação de spam com motivo visível e nível ajustável | F5   |
| D02 | Aprender com "é spam" e "não é spam"                   | F5   |
| D03 | Listas externas de reputação, desligadas por padrão    | F9   |
| D04 | Lista de supressão por rejeição e reclamação           | F5   |
| D05 | Relatórios DMARC com gráficos e alertas                | F9   |
| D06 | Relatórios TLS e MTA-STS                               | F9   |
| D07 | Publicar o logo do domínio (BIMI)                      | F9   |

## 7. Dados

| ID  | Recurso                                                    | Fase    |
| --- | ---------------------------------------------------------- | ------- |
| B01 | Backup automático e manual, com verificação de integridade | F5      |
| B02 | Restaurar tudo, com checagem de versão                     | F5      |
| B03 | Importar `.eml` e `.mbox`, inclusive do Google Takeout     | F5      |
| B04 | Exportar caixa em `.mbox`                                  | F5      |
| B05 | Retenção de lixeira e spam configurável                    | F5      |
| B06 | Importar por IMAP                                          | Avaliar |

## 8. Integrações e IA

| ID  | Recurso                                                                                   | Fase    |
| --- | ----------------------------------------------------------------------------------------- | ------- |
| I01 | API REST com chaves por escopo e por caixa                                                | F7      |
| I02 | Webhooks assinados, com nova tentativa                                                    | F7      |
| I03 | Notificações push no celular e no desktop                                                 | F3.5    |
| I04 | Servidor MCP com escopos                                                                  | F7      |
| I05 | Assistente opcional: resumir, rascunhar e mudar o tom, com Workers AI ou provedor próprio | F7      |
| I06 | IA nunca envia sem aprovação humana                                                       | F7      |
| I07 | JMAP para aplicativos de e-mail                                                           | F10     |
| I08 | Sistema de plugins                                                                        | Avaliar |

## 9. Instalação e plataforma

| ID  | Recurso                                                          | Fase    |
| --- | ---------------------------------------------------------------- | ------- |
| P01 | Instalação guiada por CLI, com token mínimo                      | F1      |
| P02 | Botão de deploy, com um pacote por versão (ADR 0014)              | v0.1    |
| P03 | Atualização escolhida pelo admin, com aviso de versão nova       | v0.1    |
| P04 | Migrations seguras: a versão nova funciona com o schema anterior | F1      |
| P05 | App web instalável                                               | F2      |
| P06 | Tema escuro e claro                                              | F1      |
| P07 | Português e inglês; estrutura pronta para outros idiomas         | F1      |
| P08 | Acessibilidade WCAG 2.2 AA                                       | Todas   |
| P09 | Docker e outros bancos                                           | Avaliar |
| P10 | Convite para instalar o app, com passo a passo no iPhone         | F3      |
| P11 | Abrir sem internet                                               | F3.5    |
| P12 | Ler mensagens sem internet                                       | Avaliar |

## 10. Além do e-mail

| ID  | Recurso                                        | Fase    |
| --- | ---------------------------------------------- | ------- |
| X01 | Contatos, com importação de `.vcf` e CSV       | F10     |
| X02 | Calendário com repetição, convites e lembretes | F10     |
| X03 | Sincronização CalDAV e CardDAV                 | F10     |
| X04 | Página de agendamento                          | F10     |
| X05 | Arquivos com compartilhamento                  | Avaliar |
| X06 | Chamadas de vídeo (link externo no evento)     | Avaliar |
| X07 | Tarefas                                        | Avaliar |
