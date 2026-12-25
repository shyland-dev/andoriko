# 0009: Papéis e registro de atividades

- **Status:** aceito
- **Data:** 2026-12-25

## Contexto

Com mais de uma pessoa na instalação, é preciso decidir quem administra, e saber depois quem mudou o quê.

## Decisão

- Três papéis, em ordem: membro, admin e dono. Cada um pode tudo o que o anterior pode. Quem configura a instalação é o dono, e uma conta nova começa como membro.
- **Só o dono** mexe em domínios, inclusive no provedor de envio, e no token do Cloudflare. O admin cuida de caixas, endereços e pessoas.
- **Papel não dá acesso a mensagem.** A função única de acesso continua olhando só quem é membro da caixa.
- **Convite:** link com token de uso único, que vence em 7 dias. O banco guarda só o hash, e o token fica depois do `#`. Um link nunca cria um dono, e deixa de valer se quem convidou perder o papel ou for desativado.
- **Quem cuida de quem:** o dono, de todos; o admin, só de membros, sem promover ninguém. Ninguém muda a própria conta por essa tela, e por isso sempre sobra um dono, mesmo com dois pedidos ao mesmo tempo.
- **Desativar** encerra as sessões no mesmo comando. **Excluir** faz o mesmo e apaga a conta em 30 dias, pelo cron; até lá, dá para reativar. Caixas e mensagens ficam, e o que a pessoa agendou sai no horário.
- **Caixas:** quem cria uma caixa não passa a lê-la. Dono e admin podem se incluir em qualquer uma, e isso fica registrado. Excluir fecha a caixa na hora e apaga tudo em 30 dias; até lá, dá para trazer de volta.
- O papel é lido do banco a cada pedido, junto com a sessão. Uma mudança vale no pedido seguinte.
- Cada ação de administração grava uma linha em `audit_log` no mesmo lote da mudança: não existe uma sem a outra.
- O registro diz quem, o quê e quando, sem assunto nem corpo de mensagem. Guarda o nome da pessoa naquele momento, para continuar legível depois que ela sair. Nenhuma rota o altera ou apaga.

## Consequências

- O provedor de envio deixa de depender de acessar todas as caixas do domínio, como dizia o [ADR 0007](0007-provedores-de-envio.md).
- Só quem agendou uma mensagem pode cancelá-la: depois de excluir a pessoa, o agendamento dela não tem mais quem cancele.
- Um tipo de atividade já publicado não muda de formato nem sai: há registros antigos com ele.
- Toda rota de administração entra na lista de `audit.test.ts`, que confere a recusa de cada papel.
