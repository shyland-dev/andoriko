# ADR 0005: Imagens remotas pelo Worker

- **Estado:** aceito
- **Data:** 2026-12-24

## Contexto

Imagem buscada pelo navegador entrega a quem enviou o IP da pessoa, o programa que ela usa e a hora da leitura. Bloquear tudo deixa boletins e notas fiscais ilegíveis.

## Decisão

- As imagens remotas começam bloqueadas. A pessoa libera por mensagem, ou sempre para um remetente.
- Depois de liberadas, quem busca é o Worker, por `POST /api/messages/:id/remote-image`. O navegador nunca acessa o endereço de fora.
- "Sempre mostrar" só existe com DMARC aprovado, e é por pessoa. Sem DMARC, qualquer um poderia usar o endereço liberado. No spam, a pergunta aparece sempre.
- O iframe da mensagem não busca nada: as imagens entram nele como `data:`.
- Imagem de 1 ponto e imagem de fundo em CSS nunca carregam.

## Consequências

- Quem enviou ainda descobre que a imagem foi aberta, se o endereço dela for único. Não descobre de onde nem com que programa.
- Cada imagem é uma requisição do Worker, com limite de 5 MB, 10 segundos e 3 redirecionamentos, só para host público.
- Boletins que dependem de imagem de fundo aparecem sem ela.
