# F5: confiar

Objetivo: não perder nada, poder sair quando quiser e deixar a caixa de entrada só com o que importa.

Recursos: B01 a B05, D01, D02, D04, O05 e O06 de [02-funcionalidades.md](../02-funcionalidades.md).

## PRs

| #   | Branch                 | Entrega                                                                  | Pronto quando                                                                                                          |
| --- | ---------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| 1   | `feature/f5-backup`    | Backup automático e manual do banco e dos arquivos, com verificação      | Uma cópia interrompida nunca aparece como boa; um arquivo trocado ou faltando é apontado; a falha avisa dono e admin   |
| 2   | `feature/f5-restaurar` | Baixar o backup e restaurar em uma instalação vazia, pela CLI            | A instalação restaurada tem as mesmas mensagens e pessoas; recusa versão incompatível e instalação que já tem dados    |
| 3   | `feature/f5-exportar`  | Exportar uma caixa em `.mbox`                                            | Outro programa abre o arquivo; só quem acessa a caixa exporta                                                          |
| 4   | `feature/f5-importar`  | Importar `.eml` e `.mbox`, inclusive do Google Takeout                   | Repetir a importação não duplica; uma mensagem ruim não para as outras; continua de onde parou                         |
| 5   | `feature/f5-spam`      | Pontuação de spam com motivo e nível ajustável, que aprende com a pessoa | Todo spam diz por quê; nada é recusado nem apagado pela pontuação                                                      |
| 6   | `feature/f5-filtros`   | Filtros com condições, ações e prévia; bloquear remetente ou domínio     | A prévia mostra o que seria afetado antes de salvar; um filtro nunca leva mensagem a uma caixa que a pessoa não acessa |
| 7   | `feature/f5-supressao` | Endereços que devolveram ou reclamaram                                   | O envio a um endereço suprimido avisa antes de sair                                                                    |
| 8   | `feature/f5-prazos`    | Prazo da lixeira e do spam, por caixa                                    | Mudar o prazo mostra quantas mensagens serão apagadas; sem prazo escolhido, nada é apagado                             |

A ordem é a da tabela: o backup vem antes de tudo o que apaga ou move mensagens sozinho.

## Decisões da fase

- **O backup fica em outro bucket da mesma conta e pode ser baixado.** A cópia na conta protege de erro e de defeito. Só a baixada protege da perda da conta, e a tela lembra disso.
- **O backup não leva a `ENCRYPTION_KEY`.** Sem ela, as credenciais de envio, o token do Cloudflare e a verificação em duas etapas precisam ser refeitos. As mensagens não dependem dela.
- **Restaurar só em instalação vazia.** Voltar o banco de uma instalação em uso continua sendo o Time Travel do D1.
- **Spam nunca some.** A pontuação só escolhe a pasta. A pessoa vê o motivo e corrige com um botão.
- **Um filtro só age dentro da caixa dele.** Ele não encaminha nem leva a outra caixa: assim, nunca mostra uma mensagem a quem não a acessa.
- **Um endereço suprimido avisa, mas não impede.** Um endereço pode voltar a existir, e quem escreve sabe disso melhor do que a lista.
- **A limpeza começa desligada.** Apagar de vez é uma escolha de quem usa a caixa, e a tela mostra antes quantas mensagens saem.
- **O que a pessoa ensina vale para a caixa dela** e não sai da instalação.

- **Uma cópia por dia, guardada por 7 dias.** A última boa nunca é apagada. Um original ou anexo é copiado uma vez só ([ADR 0011](../adr/0011-backup.md)).

## O que foi para a F5.5

O dono decidiu em 2026-12-25: R17, R18, O04, E11 (Amazon SES, Brevo e Mailjet), E12, E13, E14, A07, A08 e A14 ficam para a [F5.5](F5.5-conforto.md), depois da v0.1, junto com as fotos de perfil.

## Gate

Restaurar um backup em uma instalação vazia e encontrar nela as mesmas mensagens, com os anexos.

**Aprovado em 2026-12-25**, em uma conta real.
