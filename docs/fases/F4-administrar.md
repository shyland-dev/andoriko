# F4: administrar

Objetivo: cuidar de domínios, caixas, endereços e pessoas pela tela, sabendo o que muda antes de mudar.

Recursos: A01 a A06, A09 a A13 e S04 de [02-funcionalidades.md](../02-funcionalidades.md).

## PRs

| #   | Branch                   | Entrega                                                                                           | Pronto quando                                                                                                         |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 1   | `feature/f4-papeis`      | Papéis (dono, admin e membro), registro de atividades e a tela dele                               | Um membro não alcança nenhuma rota de administração; toda ação de administração fica registrada                       |
| 2   | `feature/f4-usuarios`    | Convidar por link, mudar o papel, desativar e excluir com prazo                                   | O convite vale uma vez e vence; desativar encerra as sessões na hora; ninguém remove o último dono                    |
| 3   | `feature/f4-caixas`      | Criar, renomear e excluir caixas, com endereços e pessoas                                         | O admin não lê uma caixa sem se adicionar, e isso fica registrado; excluir tem prazo para voltar atrás                |
| 4   | `feature/f4-dominios`    | Guardar o token do Cloudflare e diagnosticar cada domínio, sem alterar nada                       | O token nunca volta da API; cada problema diz o que é e o que resolve; aponta regras que desviam mensagens            |
| 5   | `feature/f4-conectar`    | Conectar um domínio ao recebimento, com a prévia do DNS e reparo por item                         | Nada muda sem a prévia e a confirmação; repetir depois de uma falha continua de onde parou                            |
| 6   | `feature/f4-enderecos`   | A regra do endereço criada pela tela, `nome+etiqueta@` e catch-all                                | Uma regra de outro sistema nunca é trocada sem a pessoa escolher; endereço criado recebe sem abrir o Cloudflare       |
| 7   | `feature/f4-visao-geral` | Visão geral (tráfego, entregas e limites), entregas com falha e nova tentativa, redefinir a senha | Uma entrega com falha pode ser reprocessada sem duplicar; o link de redefinição vale uma vez e não revela quem existe |

A ordem é a da tabela. Os PRs 1 a 3 não tocam no Cloudflare.

## Decisões da fase

- **O token é opcional e limitado.** Ele fica cifrado com a `ENCRYPTION_KEY`, só alcança os domínios escolhidos ao criá-lo e nunca volta da API. Cada mudança feita com ele exige a identidade confirmada. Sem ele, tudo continua possível pela CLI.
- **Permissões do token, todas por domínio:** Zone (ler), Zone Settings (editar) e Email Routing Rules (editar). Email Sending só existe para a conta inteira e fica de fora: ativar o envio continua na CLI ([ADR 0010](../adr/0010-token-do-cloudflare.md)). Editar o DNS também fica de fora.
- **Os avisos de entrega continuam na CLI.** Assiná-los exige editar todas as filas da conta, e isso é mais do que um token na aplicação deve poder. O diagnóstico mostra quando faltam e qual comando rodar.
- **Só o dono mexe no token e nos domínios.** O admin cuida de caixas, endereços e pessoas.
- **Administrar não é ler.** Para abrir uma caixa alheia, o admin precisa se adicionar a ela. A função única de acesso não conhece papéis.
- **O registro de atividades diz quem, o quê e quando,** sem assunto nem corpo de mensagem. Ninguém o apaga pela tela.
- **O que já recebe em outro sistema não é tocado.** Uma regra ou um catch-all que não é do Andoriko aparece no diagnóstico e só muda se a pessoa escolher, vendo para onde vai hoje.
- **O Cloudflare aceita 200 regras por domínio.** Acima disso, o caminho é o catch-all apontado para o Andoriko, que recusa o endereço que não existe.

## O que precisa do dono

- Antes de testar o PR 4: criar o token por um link que já traz as permissões, escolher os domínios e colá-lo na tela.
- No gate: um segundo domínio para conectar.

## Gate

O dono conecta um segundo domínio, cria uma caixa com dois endereços e convida outra pessoa, sem abrir o painel do Cloudflare além da criação do token.
