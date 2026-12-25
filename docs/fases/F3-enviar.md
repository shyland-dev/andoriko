# F3: enviar

Objetivo: escrever, responder e encaminhar, sabendo sempre o que aconteceu com cada mensagem.

Recursos: E01 a E10 de [02-funcionalidades.md](../02-funcionalidades.md) e a parte de E11 com Cloudflare, Resend e SMTP.

## PRs

| #   | Branch                         | Entrega                                                                                                | Pronto quando                                                                                        |
| --- | ------------------------------ | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| 1   | `feature/f3-fila-de-envio`     | Tabela `outbox`, fila `outbound`, envio pelo Cloudflare, desfazer e a pasta Enviados                   | A mesma entrega da fila processada duas vezes envia uma vez; desfazer no prazo nunca envia           |
| 2   | `feature/f3-dominio-de-envio`  | Comando da CLI que ativa o envio em um domínio e assina os eventos de entrega. Estado por destinatário | Mostra os registros DNS antes; avisa sobre o DMARC; evento repetido ou fora de ordem não muda o fim  |
| 3   | `feature/f3-api-rascunhos`     | Criar, salvar, listar e apagar rascunho, com anexos no R2                                              | Duas abas no mesmo rascunho não se sobrescrevem em silêncio; toda rota tem teste negativo de acesso  |
| 4   | `feature/f3-editor`            | Tela de escrever: destinatários, assunto, texto formatado, rascunho automático, enviar e desfazer      | Fechar a aba não perde texto; tudo alcançável pelo teclado; tela inteira no celular                  |
| 5   | `feature/f3-responder`         | Responder, responder a todos e encaminhar, com texto citado, anexos e escolha do endereço de envio     | A resposta fica na mesma conversa no Gmail e no Andoriko; responder a todos não inclui o próprio     |
| 6   | `feature/f3-anexos`            | Anexos e imagens no corpo. Arquivo grande vira link com validade                                       | Passar do limite nunca falha depois de enviar; link vencido ou adulterado não abre                   |
| 7   | `feature/f3-assinatura`        | Assinatura por caixa e sugestão de destinatários                                                       | Trocar de endereço troca a assinatura sem mexer no texto; a sugestão só usa caixas que a pessoa abre |
| 8   | `feature/f3-agendar-e-falhas`  | Agendar, pasta Agendados e falha visível na lista, na conversa e no menu, com nova tentativa           | O agendado sai no horário mesmo com tudo fechado; nenhuma falha fica sem aviso                       |
| 9   | `feature/f3-outros-provedores` | Resend e SMTP, com credenciais cifradas                                                                | Trocar de provedor não muda o resto do código; a credencial nunca volta para a tela nem vai para log |

A ordem é a da tabela. O PR 3 pode andar em paralelo com o 2, e o 9 com o 7 e o 8.

O PR 4 saiu em duas partes: a rota de enviar (`feature/f3-enviar-rascunho`) e a tela (`feature/f3-editor`). O PR 6 também: anexos e imagens (`feature/f3-anexos`) e o link para arquivo grande (`feature/f3-arquivo-grande`).

## Decisões da fase

- **Uma vez só, mesmo com a fila repetindo.** A fila entrega pelo menos uma vez. O Worker marca a mensagem como `sending` em um comando condicional antes de chamar o provedor. Se cair entre o envio e a resposta, ela vira `unknown` e só sai de novo se a pessoa pedir.
- **Desfazer é um atraso.** A mensagem espera 10 segundos na fila antes de sair. Desfazer a devolve ao rascunho, e a tela só confirma depois que o servidor confirmar.
- **Agendar não depende só da fila,** que adia no máximo 24 horas. O horário fica no banco, e o cron de 15 minutos põe na fila, com o atraso exato, o que vence até a próxima passada.
- **Limite somado.** São 25 MiB por mensagem, já codificada, então cerca de 18 MiB de arquivos. A conta é feita antes de enviar.
- **O HTML do que sai é montado no servidor,** a partir de uma lista fechada de elementos, porque o rascunho vem do navegador. Toda mensagem leva também a versão em texto.
- **O texto citado vem do servidor.** O rascunho guarda só qual mensagem é citada. O Worker confere o acesso, limpa o HTML da original e junta as imagens do corpo na hora de enviar. A pessoa vê e pode tirar a citação, mas não a edita.
- **Cópia oculta** só aparece para quem enviou. Nunca vai em cabeçalho nem em link.
- **SMTP só em 465 e 587, com TLS obrigatório.** O Workers não abre conexão na porta 25.
- **Domínio por comando.** Ativar o envio ganha tela na F4, como os endereços na F2.

## Dependências

| Biblioteca    | Uso    | Licença |
| ------------- | ------ | ------- |
| `prosemirror` | Editor | MIT     |

O campo com chips e o seletor de data e hora nascem na `@shyland-dev/ui`, em uma versão só, antes dos PRs 4 e 8.

## O que precisa do dono

- Antes do PR 4: ok para publicar a versão nova da `@shyland-dev/ui`.
- No fim do PR 2: escolher o domínio de envio e autorizar a ativação, que cria registros DNS.
- No gate: uma conta do Outlook para o teste.

## Gate

O dono conversa com o Gmail e com o Outlook, com anexo e imagem no corpo, e nada cai no spam. Desfaz um envio, agenda outro e vê a falha de um endereço que não existe, no celular e no desktop.
