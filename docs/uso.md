# Uso

[Read in English](usage.md)

O que vale conhecer depois de [instalar](instalacao.md).

## Backup

O Andoriko faz uma cópia por dia no bucket `andoriko-backup` e a guarda por 7 dias. Em **Backup**, dono e admin veem cada uma e pedem outra na hora. Se uma falha, a tela diz o motivo, e quem ligou as notificações recebe um aviso. As cópias ficam na mesma conta do Cloudflare: não protegem da perda dela.

Para se proteger disso, o dono baixa uma cópia pelo botão **Baixar** e guarda o arquivo em outro lugar. Ele tem todas as mensagens de todas as caixas, sem cifra, e quem o tiver lê tudo.

### Restaurar

Uma cópia baixada volta em uma instalação nova, antes de criar a primeira conta:

```bash
pnpm andoriko install --domain mail.example.com
pnpm andoriko restore andoriko-2026-12-25T12-00.tar --domain mail.example.com
```

O comando confere o arquivo inteiro, mostra o que há nele, pede o código de configuração que a instalação mostrou e envia tudo. Se a conexão cair, rode de novo com o mesmo arquivo: ele continua. No fim, entre com o e-mail e a senha de antes.

- **A versão precisa ser a mesma.** Se o Andoriko mudou desde a cópia, instale a versão em que ela foi feita, restaure e só depois atualize.
- **Não voltam:** a verificação em duas etapas, as credenciais do Resend, do Amazon SES e do SMTP e o token do Cloudflare. Passkeys só funcionam se o endereço for o mesmo.
- **Mensagens agendadas voltam como não enviadas**, para não saírem duas vezes. Abra cada uma e envie de novo, se ainda for o caso.
- **As regras de recebimento não mudam.** Em outra conta do Cloudflare, ative cada domínio e endereço de novo, como na [instalação](instalacao.md#receber-em-um-endereço).

## Enviar pelo Amazon SES

Em **Envio**, o dono escolhe por onde sai o que cada domínio envia. Para o Amazon SES:

1. Na AWS, escolha a região e verifique o domínio no SES.
2. Peça a saída do ambiente de teste (_sandbox_). Até lá, o SES só entrega a endereços verificados e recusa os outros.
3. Crie um usuário no IAM só para isso, com as permissões `ses:SendEmail` e `ses:SendRawEmail`, e uma chave de acesso.
4. No Andoriko, digite a região, o ID da chave e a chave secreta. Ela é conferida antes de salvar e não aparece de novo.

## Filtro de spam

O filtro vem ligado no nível normal. Em **Filtro de spam**, cada pessoa muda o nível das caixas que acessa ou o desliga. Toda mensagem no spam diz por que está lá, e **Não é spam** devolve a mensagem e ensina o filtro. Confira a pasta nos primeiros dias.

## Filtros e bloqueios

Em **Filtros e bloqueios**, cada pessoa diz o que as caixas que acessa fazem sozinhas com o que chega: arquivar, excluir, marcar como lida ou com estrela. Antes de salvar, a tela mostra quais mensagens já recebidas combinam, e dá para mudar essas também. Um filtro vale para todos os que acessam a caixa.

Um endereço ou domínio bloqueado vai direto para o spam. Também dá para bloquear pelo botão nos detalhes de uma mensagem.

## Limpeza automática

Nada sai da lixeira nem do spam sozinho até alguém escolher um prazo em **Limpeza automática**: 7, 30 ou 90 dias, por caixa e por pasta. Se já houver mensagens vencidas, a tela diz quantas antes de salvar. O prazo vale para todos os que acessam a caixa, e o que é apagado só volta por um backup.

## Importar mensagens

Em **Importar mensagens**, cada pessoa traz arquivos `.mbox` e `.eml` para uma caixa que acessa. Para sair do Gmail, peça só "E-mail" no [Google Takeout](https://takeout.google.com), extraia o arquivo compactado e escolha o `.mbox` de dentro. Do Outlook, é preciso converter antes para `.mbox`.

A aba precisa ficar aberta. Se a importação parar, escolha o mesmo arquivo no mesmo navegador para continuar. Mensagens acima de 35 MB, ou que não são e-mails válidos, ficam de fora, e a tela diz quais.

## Exportar mensagens

Em **Exportar mensagens**, cada pessoa baixa as caixas que acessa em um arquivo `.mbox`, que o Thunderbird, o Apple Mail e outros programas abrem. Ele leva recebidas e enviadas, com os anexos, inclusive as do spam e da lixeira. Rascunhos, agendadas e destinatários em cópia oculta ficam de fora.

## Domínios

Em **Domínios**, o dono pode guardar um token do Cloudflare. O botão abre a criação dele com as permissões marcadas: troque "All Domains" por "Specified Domains" e escolha só os que o Andoriko vai usar. A tela mostra o que falta em cada um, sem mudar nada.

Se o recebimento está desligado ou falta um registro, o botão **Resolver** mostra o que o Cloudflare vai criar no DNS. Nada muda até apertar **Ligar recebimento**. Se outro serviço recebe hoje pelo domínio, a tela diz qual e para: o token não edita o DNS, então os registros dele saem pelo painel do Cloudflare.

Na mesma tela, um endereço ou a regra geral que hoje vai a outro sistema pode passar para o Andoriko. A pergunta mostra para onde vai agora, e o destino anterior fica em **Atividades**. As etiquetas (`nome+etiqueta@`) valem para o domínio inteiro, inclusive para os endereços de outros sistemas.
