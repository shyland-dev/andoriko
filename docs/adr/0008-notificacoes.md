# ADR 0008: notificações por Web Push, sem serviço no meio

- **Status:** aceito
- **Data:** 2026-12-25

## Contexto

Sem aviso, a pessoa abre o app só para conferir se chegou mensagem. O navegador já oferece notificação com o app fechado (Web Push), entregue pelo serviço de cada fabricante: Google, Mozilla, Apple e Microsoft.

## Decisão

- **O Worker fala direto com o serviço do navegador.** A cifra (RFC 8291) e a assinatura (RFC 8292) são código do projeto, sobre o WebCrypto, conferidas com o exemplo da RFC. A biblioteca mais usada depende da criptografia do Node.
- **O conteúdo vai cifrado para o aparelho.** O serviço que entrega vê a hora e o tamanho, mas não o remetente nem o assunto.
- **O aparelho é a sessão.** `push_devices` tem uma linha por sessão e some com ela: sair, encerrar a sessão ou recuperar a conta desliga as notificações sem nenhum passo a mais.
- **O acesso é conferido a cada aviso.** Só recebe quem acessa a caixa naquele momento, com a sessão ainda válida.
- **Só os endereços dos serviços conhecidos são aceitos.** O Worker faz um pedido ao endereço que o navegador informa, e sem a lista ele serviria para alcançar qualquer outro.
- **O aparelho que já mostra o Andoriko não é avisado; os outros são.** A tela diz ao Durable Object se está à vista. Se ela parar de responder, deixa de contar.
- **A chave que assina (`PUSH_KEY`) é criada na instalação** e fica como segredo do Worker.

## Consequências

- Se a `PUSH_KEY` mudar, cada aparelho precisa desligar e ligar de novo.
- Um aviso que falha não é repetido. A mensagem está na caixa, e a falha aparece no log sem o endereço do aparelho.
- No iPhone e no iPad, só funciona com o app instalado. No Brave, a pessoa precisa antes liberar o serviço do Google.
- Um navegador com serviço próprio, fora da lista, não consegue ligar.
