# Resultado das provas (F0)

> Concluído em 2026-12-23. As perguntas estão em [F0](fases/F0-provas.md). O código era descartável e já foi removido do repositório.

| #                             | Estado              | Resumo                                                                   |
| ----------------------------- | ------------------- | ------------------------------------------------------------------------ |
| 1 Senha e passkey             | Respondido          | scrypt; senha não cabe no Free                                           |
| 2 Leitura de MIME             | Respondido          | Cabe no Paid; no Free fica no limite                                     |
| 3 Falha no recebimento        | Respondido          | O Gmail tentou de novo e nada se perdeu                                  |
| 4 Endereço com regra própria  | Respondido          | Recebeu no Worker de teste sem mudar as outras regras                    |
| 5 Binding de envio            | Respondido          | Texto, HTML, anexo e resposta funcionam; `Message-ID` próprio é recusado |
| 6 Ativar envio por API        | Respondido          | Funciona sem permissão de editar DNS                                     |
| 7 Rejeição e reclamação       | Rejeição respondida | A reclamação só foi vista na documentação                                |
| 8 Busca com 100 mil mensagens | Respondido          | Até 104 ms no D1                                                         |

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

## Medições no Cloudflare (2026-12-23)

Worker publicado, no plano Paid. CPU lida pelo `wrangler tail`, com três execuções por item.

### Senha e passkey

| Operação                            | CPU                                  |
| ----------------------------------- | ------------------------------------ |
| PBKDF2-SHA256, 100 mil iterações    | 18 a 32 ms                           |
| PBKDF2-SHA256, 600 mil iterações    | Recusado: o Workers limita a 100 mil |
| scrypt N=2^14, p=5                  | 143 a 263 ms                         |
| scrypt N=2^15, p=3                  | 166 a 205 ms                         |
| scrypt N=2^16, p=2                  | 241 a 364 ms                         |
| scrypt N=2^17, p=1                  | 245 a 331 ms                         |
| Argon2id em JavaScript, 19 MiB, t=2 | 132 a 296 ms                         |
| Verificar uma assinatura ES256      | até 1 ms                             |

- PBKDF2 está descartado: o limite do Workers fica bem abaixo das 600 mil iterações recomendadas pelo OWASP.
- **Decisão:** scrypt N=2^15, r=8, p=3. É nativo, sem dependência, e usa cerca de 32 MB, com folga no limite de 128 MB do Worker.
- **Plano Free:** login com senha não cabe em 10 ms de CPU. **Decisão:** exigir o Workers Paid. A instalação pode conferir o plano ao publicar com `limits.cpu_ms`.

### Leitura de mensagens

| Tamanho | CPU          |
| ------- | ------------ |
| 10 KB   | 8 a 9 ms     |
| 1 MB    | 28 a 40 ms   |
| 25 MiB  | 523 a 972 ms |

No Paid, sobra muito. No Free, até uma mensagem de 10 KB fica no limite, antes de gravar qualquer coisa. O pico de memória não aparece no `tail`; a mensagem de 25 MiB foi lida sem erro.

### Busca

| Busca                  | Tempo no SQL | Linhas lidas |
| ---------------------- | ------------ | ------------ |
| Termo raro             | 0,5 ms       | 46           |
| Prefixo `reun*`        | 28 ms        | 11.667       |
| Sem acento (`reuniao`) | 26 ms        | 11.667       |
| Termo muito comum      | 104 ms       | 70.001       |

A resposta é boa. O modelo do índice serve, e o termo comum continua sendo o ponto de atenção no custo.

### Regra de endereço

A regra nova foi criada por API em um domínio com e-mail em uso. As regras existentes e o catch-all ficaram idênticos à cópia feita antes. As 4 mensagens de teste chegaram ao Worker novo, e uma mensagem de controle para um endereço antigo chegou ao sistema de sempre.

### Falha e nova tentativa

Mensagens reais enviadas pelo Gmail. O Worker falhou de propósito nas duas primeiras tentativas.

| Caso                             | 1ª tentativa | 2ª       | 3ª, aceita |
| -------------------------------- | ------------ | -------- | ---------- |
| Erro antes de gravar o original  | 22:10:57     | 22:16:49 | 22:39:34   |
| Erro depois de gravar o original | 22:11:15     | 22:16:36 | 22:38:17   |

- As duas mensagens chegaram, com um registro cada. O intervalo depende do remetente: aqui foi de cerca de 5 e depois 22 minutos.
- A recusa explícita não gerou nova tentativa em quase meia hora, como a documentação descreve.
- Quando o erro vem depois de gravar, cada tentativa deixa um original a mais no R2. O cron que recupera originais sem mensagem precisa passar pela mesma checagem de duplicadas.

### Envio

Domínio novo, ativado por API, com envio para o Gmail e para o endereço de teste.

| Caso                                      | Resultado                                |
| ----------------------------------------- | ---------------------------------------- |
| Texto e HTML para dois destinatários      | Entregue aos dois, com um só `messageId` |
| Anexo com acento no assunto e no nome     | Entregue, com o nome intacto             |
| Resposta com `In-Reply-To` e `References` | Aceita e entregue                        |
| `Message-ID` próprio                      | Recusado com `E_VALIDATION_ERROR`        |

- O `messageId` devolvido é o mesmo que chega ao destinatário. DKIM e DMARC passaram. No Gmail, as mensagens caíram na caixa de entrada, e a resposta ficou na mesma conversa.
- `send()` levou de 0,7 a 2 segundos. O envio precisa ficar na fila, fora da resposta para a tela.
- O evento traz o assunto codificado em MIME. É preciso decodificar antes de mostrar.

### Ativação do domínio e token

- A rota de prévia listou exatamente os registros criados: 3 MX, SPF, DKIM e DMARC.
- A permissão **Email Sending Edit** bastou para prever, ativar e enviar. **DNS Edit não foi necessária**, e o token nem conseguia ler os registros DNS.
- A ativação cria DMARC com `p=reject` se o domínio não tiver um. Quem envia por outros serviços pode ter mensagens recusadas: a tela precisa avisar antes.

### Rejeição

- `send()` responde com sucesso mesmo quando o destinatário recusa depois. A rejeição chega só pelo evento `message.bounced`, com o tipo (`hard`), o código e a resposta do servidor.
- Os eventos chegaram fora da ordem de envio. O estado da mensagem é por destinatário e não depende da ordem.
- A recusa do nosso Worker chega ao remetente como `555 5.7.1`, com o texto que escolhemos. O Gmail mostra esse texto na devolução.

## O que a documentação já responde

- **Falha no recebimento:** erro não tratado em `email()` vira resposta temporária `4xx`, e o servidor do remetente pode tentar de novo. `setReject()` vira `5xx`, definitivo. ([Email handler](https://developers.cloudflare.com/email-service/api/route-emails/email-handler/))
- **Duplicadas:** cada execução atende um destinatário, e uma nova tentativa pode repetir quem já recebeu. O hash do original não serve para comparar, porque cabeçalhos de trânsito mudam. O `Message-ID` pode faltar ou ser reutilizado. (mesma página)
- **Regras:** a regra de um endereço sempre tem prioridade sobre o catch-all. ([Regras](https://developers.cloudflare.com/email-service/configuration/email-routing-addresses/))
- **Envio:** até 50 destinatários somados e 32 anexos. `In-Reply-To` e `References` são aceitos. ([Workers API](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/))
- **`Message-ID` no envio:** o serviço atribui um próprio e não mantém o nosso. ([REST API](https://developers.cloudflare.com/email-service/api/send-emails/rest-api/))
- **Ativar envio por API:** há rotas para criar o domínio de envio e para **prever os registros DNS antes de criar**, com a permissão Email Sending Write. (especificação OpenAPI)
- **Reclamações:** o evento `message.complained` avisa quando alguém marca como spam. Não foi provocado na prova.
- **Rejeições:** chegam por eventos em uma fila, separando falha temporária de definitiva. ([Eventos](https://developers.cloudflare.com/email-service/reference/event-subscriptions/))

## O que mudou no plano

1. O original recebe uma chave única por tentativa. Chave derivada do `Message-ID` permitiria que uma mensagem diferente, com o mesmo ID, apagasse a primeira.
2. A comparação de duplicadas usa destinatário, `Message-ID` e conteúdo, sem os cabeçalhos de trânsito. Na dúvida, guarda as duas.
3. O `Message-ID` devolvido no envio é gravado na mensagem enviada. Sem isso, a resposta não entra na conversa certa.
4. A prévia de DNS (A02) pode usar a rota de prévia do Cloudflare no envio.
