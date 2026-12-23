# F0: provas

Objetivo: trocar suposições sobre o Cloudflare por medições, antes de escrever o produto. O código desta fase é descartável e fica em `spikes/`, removido ao fim da F1.

## Perguntas

| #   | Pergunta                                                                                       | Como medir                                                | Decide                               |
| --- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------ |
| 1   | Quanta CPU custam o hash de senha e a verificação de passkey?                                  | Medir no Worker publicado, com parâmetros atuais do OWASP | Algoritmo de senha e plano Free      |
| 2   | Quanta CPU e memória custa ler mensagens de 10 KB, 1 MB e 25 MiB?                              | Mensagens fictícias pela fila                             | Limite de processamento e plano Free |
| 3   | O que o remetente recebe quando `email()` lança erro? E quando o R2 ou a fila falham?          | Forçar cada falha e ler a resposta SMTP                   | Garantia de não perder mensagem      |
| 4   | Um endereço com regra própria vai para outro Worker sem afetar os demais endereços do domínio? | Regra de um endereço só para o teste                      | Ambiente de teste e F2               |
| 5   | O que o binding de envio aceita: cabeçalhos, anexos, `In-Reply-To`, vários destinatários?      | Enviar para caixas de teste no Gmail e no Outlook         | Interface do provedor                |
| 6   | Dá para ativar o envio de um domínio por API? Com quais permissões?                            | Token criado do zero, somando permissões                  | Token mínimo e F4                    |
| 7   | Como o envio informa rejeição e reclamação?                                                    | Destinatário inexistente                                  | Supressão, na F5                     |
| 8   | A busca FTS5 responde bem com 100 mil mensagens?                                               | Base gerada                                               | Modelo do índice                     |

## PRs

1. **`feature/f0-recebimento-e-cpu`**: perguntas 1, 2, 3, 4 e 8.
2. **`feature/f0-envio-e-token`**: perguntas 5, 6 e 7.

Cada PR traz o código da prova e o resultado em `docs/provas.md`, com data, método e números.

## O que precisa do dono

- Domínio de teste: escolhido. Ele já recebe e-mail, então a F0 só cria endereços novos, usados apenas no teste. As regras existentes, o catch-all e os registros DNS atuais não mudam.
- Autorizar a criação dos recursos de teste na conta Cloudflare (Worker, D1, R2, Queue e regras dos endereços de teste), apagados ao fim da fase.
- Criar o token de teste.

## Gate

- As 8 perguntas respondidas com números.
- Decisão registrada sobre o plano Free e sobre o algoritmo de senha.
- [03-arquitetura.md](../03-arquitetura.md) corrigida onde a medição contradisser o texto.
