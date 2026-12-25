# 0009: Papéis e registro de atividades

- **Status:** aceito
- **Data:** 2026-12-25

## Contexto

Com mais de uma pessoa na instalação, é preciso decidir quem administra, e saber depois quem mudou o quê.

## Decisão

- Três papéis, em ordem: membro, admin e dono. Cada um pode tudo o que o anterior pode. Quem configura a instalação é o dono, e uma conta nova começa como membro.
- **Só o dono** mexe em domínios, inclusive no provedor de envio, e no token do Cloudflare. O admin cuida de caixas, endereços e pessoas.
- **Papel não dá acesso a mensagem.** A função única de acesso continua olhando só quem é membro da caixa.
- O papel é lido do banco a cada pedido, junto com a sessão. Uma mudança vale no pedido seguinte.
- Cada ação de administração grava uma linha em `audit_log` no mesmo lote da mudança: não existe uma sem a outra.
- O registro diz quem, o quê e quando, sem assunto nem corpo de mensagem. Guarda o nome da pessoa naquele momento, para continuar legível depois que ela sair. Nenhuma rota o altera ou apaga.

## Consequências

- O provedor de envio deixa de depender de acessar todas as caixas do domínio, como dizia o [ADR 0007](0007-provedores-de-envio.md).
- Um tipo de atividade já publicado não muda de formato nem sai: há registros antigos com ele.
- Toda rota de administração entra na lista de `audit.test.ts`, que confere a recusa de cada papel.
