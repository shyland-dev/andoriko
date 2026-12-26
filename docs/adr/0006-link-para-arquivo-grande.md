# ADR 0006: arquivo grande vai como link

- **Status:** aceito
- **Data:** 2026-12-25

## Contexto

O provedor aceita mensagens de até 25 MiB já codificadas, cerca de 18 MiB de arquivos. O que passa disso precisa de outro caminho, e quem recebe não tem conta no Andoriko.

## Decisão

- O arquivo fica no R2 da instalação, e a mensagem leva um link para `/file/<id>#<token>`, que vence 30 dias depois do envio.
- O token é um HMAC do id, com uma chave derivada da `ENCRYPTION_KEY`. Ele fica depois do `#` e segue no corpo dos pedidos, então não aparece em log nem em endereço.
- O link abre uma página com nome, tamanho e validade. Só o botão baixa, para o antivírus de e-mail que visita links não baixar o arquivo.
- Vencido, adulterado e inexistente têm a mesma resposta. O arquivo sempre baixa, e nunca abre como página no endereço do Andoriko.
- O cron apaga o que venceu e o que ficou sem rascunho.

## Consequências

- Estas são as únicas rotas de arquivo abertas a quem não tem conta. Quem tiver o link baixa, inclusive se a mensagem for encaminhada.
- O limite é de 95 MiB por arquivo, porque o Cloudflare recusa pedidos acima de 100 MB nos planos Free e Pro.
- Trocar a `ENCRYPTION_KEY` invalida os links já enviados.
- Ainda não há tela para cancelar um link antes do prazo.
