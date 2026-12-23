# Resultado das provas (F0)

> Em andamento. As perguntas estão em [F0](fases/F0-provas.md). O código fica em `spikes/` e é descartável.

| #                             | Estado                 | Resumo                                   |
| ----------------------------- | ---------------------- | ---------------------------------------- |
| 1 Senha e passkey             | Medido localmente      | Falta o tempo de CPU no Cloudflare       |
| 2 Leitura de MIME             | Medido localmente      | Falta CPU e memória no Cloudflare        |
| 3 Falha no recebimento        | Documentado e simulado | Falta a resposta SMTP real               |
| 4 Endereço com regra própria  | Documentado            | Falta confirmar com um endereço de teste |
| 5 Binding de envio            | Documentado            | Falta enviar de verdade                  |
| 6 Ativar envio por API        | Documentado            | Falta testar com o token mínimo          |
| 7 Rejeição e reclamação       | Documentado            | Falta provocar uma rejeição              |
| 8 Busca com 100 mil mensagens | Medido localmente      | Falta medir no D1                        |

## Medições locais (2026-12-22)

`wrangler dev` 4.177.0, em um computador comum. É tempo decorrido, não CPU do Cloudflare: serve para comparar as opções entre si, não para decidir sobre o plano Free. Cada item foi medido uma ou duas vezes.

### Senha e passkey

| Operação                            | Tempo         |
| ----------------------------------- | ------------- |
| PBKDF2-SHA256, 100 mil iterações    | 9 ms          |
| PBKDF2-SHA256, 600 mil iterações    | 54 ms         |
| Argon2id em JavaScript, 19 MiB, t=2 | 74 ms         |
| scrypt N=2^14, p=5                  | 108 ms        |
| scrypt N=2^15, p=3                  | 142 ms        |
| scrypt N=2^16, p=2                  | 196 ms        |
| scrypt N=2^17, p=1                  | 230 ms        |
| Verificar uma assinatura ES256      | menos de 1 ms |

A assinatura é a parte cara da passkey, e é barata. Qualquer hash de senha com parâmetro seguro ficou bem acima de 10 ms.

### Leitura de mensagens

| Tamanho | Tempo        |
| ------- | ------------ |
| 10 KB   | 2 a 4 ms     |
| 1 MB    | 10 a 12 ms   |
| 25 MiB  | 200 a 242 ms |

### Busca

100 mil mensagens em 3 caixas, banco de 205 MB, até 50 resultados por data.

| Busca                  | Tempo no SQL  | Linhas lidas |
| ---------------------- | ------------- | ------------ |
| Termo raro             | menos de 1 ms | 46           |
| Prefixo `reun*`        | 5 ms          | 11.667       |
| Sem acento (`reuniao`) | 4 ms          | 11.667       |
| Termo muito comum      | 21 ms         | 70.001       |

O tempo é bom. O ponto de atenção é o termo comum: ordenar por data obriga a ler todas as ocorrências, e o D1 cobra por linha lida.

### Falhas no recebimento

- A mesma mensagem entregue duas vezes gerou um registro só.
- Erro antes de gravar e erro depois de gravar chegaram ao remetente como falha.
- A recusa explícita chegou como recusa.

## O que a documentação já responde

- **Falha no recebimento:** erro não tratado em `email()` vira resposta temporária `4xx`, e o servidor do remetente pode tentar de novo. `setReject()` vira `5xx`, definitivo. ([Email handler](https://developers.cloudflare.com/email-service/api/route-emails/email-handler/))
- **Duplicadas:** cada execução atende um destinatário, e uma nova tentativa pode repetir quem já recebeu. O hash do original não serve para comparar, porque cabeçalhos de trânsito mudam. O `Message-ID` pode faltar ou ser reutilizado. (mesma página)
- **Regras:** a regra de um endereço sempre tem prioridade sobre o catch-all. ([Regras](https://developers.cloudflare.com/email-service/configuration/email-routing-addresses/))
- **Envio:** até 50 destinatários somados e 32 anexos. `In-Reply-To` e `References` são aceitos. ([Workers API](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/))
- **`Message-ID` no envio:** o serviço atribui um próprio e não mantém o nosso. ([REST API](https://developers.cloudflare.com/email-service/api/send-emails/rest-api/))
- **Ativar envio por API:** há rotas para criar o domínio de envio e para **prever os registros DNS antes de criar**, com a permissão Email Sending Write. (especificação OpenAPI)
- **Rejeições:** chegam por eventos em uma fila, separando falha temporária de definitiva. ([Eventos](https://developers.cloudflare.com/email-service/reference/event-subscriptions/))

## O que mudou no plano

1. O original recebe uma chave única por tentativa. Chave derivada do `Message-ID` permitiria que uma mensagem diferente, com o mesmo ID, apagasse a primeira.
2. A comparação de duplicadas usa destinatário, `Message-ID` e conteúdo, sem os cabeçalhos de trânsito. Na dúvida, guarda as duas.
3. O `Message-ID` devolvido no envio é gravado na mensagem enviada. Sem isso, a resposta não entra na conversa certa.
4. A prévia de DNS (A02) pode usar a rota de prévia do Cloudflare no envio.
