# Instalação

> Em desenvolvimento: já recebe, mostra e organiza e-mail, mas ainda não envia. Use só para testar.

## Experimentar antes

Com Git, Node 26.1 ou mais novo e pnpm 12, dá para abrir o Andoriko no próprio computador, sem conta no Cloudflare:

```bash
git clone https://github.com/shyland-dev/andoriko.git
cd andoriko
pnpm install
pnpm andoriko demo
```

O comando mostra o endereço, o e-mail e a senha para entrar. As pessoas e as mensagens são inventadas, só este computador abre a página, e nenhum e-mail sai dele. O Ctrl+C encerra e apaga tudo.

## Antes de começar

- Uma conta no Cloudflare com o plano **Workers Paid** e o **R2 ativado** (os dois pedem um cartão).
- Um domínio que já esteja nessa conta. O Andoriko usa um subdomínio livre, como `mail.example.com`.
- Git, Node 26.1 ou mais novo e pnpm 12.

O endereço escolhido fica ligado às passkeys. Trocá-lo depois exige cadastrar todas de novo.

## Instalar

```bash
git clone https://github.com/shyland-dev/andoriko.git
cd andoriko
pnpm install
pnpm --filter @andoriko/worker exec wrangler login
pnpm andoriko install --domain mail.example.com
```

O `wrangler login` abre o navegador para autorizar o acesso. Para dar menos permissões, use um [token](#usar-um-token).

A instalação mostra o que vai fazer e só continua depois da sua confirmação. Ela:

1. monta a interface;
2. cria o banco `andoriko` (D1), os buckets `andoriko-raw` e `andoriko-backup` (R2) e cinco filas;
3. cria as tabelas;
4. gera a chave de criptografia, a chave das notificações e o código de configuração, e publica o Worker no endereço.

Se o endereço já tiver um registro DNS ou outro Worker, o Wrangler pergunta antes de trocar. Na dúvida, recuse e escolha outro.

**Guarde o código de configuração** mostrado no fim. Ele é pedido para criar a primeira conta.

## Criar a conta

1. Abra o endereço. O certificado pode levar alguns minutos na primeira vez.
2. Informe o código, seu nome, um e-mail e uma senha.
3. Guarde a chave de recuperação. É ela que devolve o acesso se você perder a senha e o autenticador.
4. Em **Segurança**, cadastre uma passkey ou ative a verificação em duas etapas. Depois de ativar o envio, confirme ali um e-mail de recuperação de fora da instalação.

## Receber em um endereço

O domínio precisa ter o **Email Routing** ativo no Cloudflare. Com a conta já criada:

```bash
pnpm andoriko address add contato@example.com --mailbox "Contato"
```

O comando mostra o que vai criar e pede confirmação. As outras regras e o catch-all do domínio não mudam. Se o endereço já tiver uma regra, ele para sem alterar nada.

Caixas, endereços e quem acessa também se mudam em **Gerenciar caixas**. Com um token guardado em **Domínios**, o endereço incluído já ganha a regra dele no Cloudflare, e a tela avisa se ainda falta algo. Sem o token, a regra vem do comando acima.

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
- **Não voltam:** a verificação em duas etapas, as credenciais do Resend e do SMTP e o token do Cloudflare. Passkeys só funcionam se o endereço for o mesmo.
- **Mensagens agendadas voltam como não enviadas**, para não saírem duas vezes. Abra cada uma e envie de novo, se ainda for o caso.
- **As regras de recebimento não mudam.** Em outra conta do Cloudflare, ative cada domínio e endereço de novo, como abaixo.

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

## Conferir os domínios pela tela

Em **Domínios**, o dono pode guardar um token do Cloudflare. O botão abre a criação dele com as permissões marcadas: troque "All Domains" por "Specified Domains" e escolha só os que o Andoriko vai usar. A tela mostra o que falta em cada um, sem mudar nada.

Se o recebimento está desligado ou falta um registro, o botão **Resolver** mostra o que o Cloudflare vai criar no DNS. Nada muda até apertar **Ligar recebimento**. Se outro serviço recebe hoje pelo domínio, a tela diz qual e para: o token não edita o DNS, então os registros dele saem pelo painel do Cloudflare.

Na mesma tela, um endereço ou a regra geral que hoje vai a outro sistema pode passar para o Andoriko. A pergunta mostra para onde vai agora, e o destino anterior fica em **Atividades**. As etiquetas (`nome+etiqueta@`) valem para o domínio inteiro, inclusive para os endereços de outros sistemas.

## Ativar o envio em um domínio

O domínio precisa estar no Cloudflare com o Email Routing ativo, e o envio para qualquer destinatário exige o plano pago do Workers.

```bash
pnpm andoriko domain enable example.com
```

Antes de alterar algo, o comando mostra os registros DNS e pede confirmação. Ele:

1. ativa o Email Sending, que cria registros em `cf-bounce.example.com` (MX, SPF e DKIM). O MX do domínio, que recebe os e-mails, não muda;
2. assina os avisos de entrega do Cloudflare, para mostrar o que aconteceu com cada destinatário.

**DMARC:** se o domínio não tem, o Cloudflare cria um com `p=reject`. Se outro serviço envia por esse domínio sem SPF ou DKIM alinhado, os e-mails dele podem passar a ser recusados. Um DMARC que já existe não muda.

O comando pode ser repetido. Se o envio já estava ativo, ele só assina os avisos. Os avisos de outro sistema que envie pelo mesmo domínio também chegam à fila, e o Andoriko os ignora.

## Atualizar

```bash
git pull
pnpm install
pnpm andoriko install
```

Em **Visão geral**, dono e admin veem a versão instalada e se há uma nova. Para saber, o Worker lê um arquivo público do GitHub, no máximo uma vez por dia, sem enviar nada sobre a instalação. Nada é atualizado sozinho.

É o mesmo comando da instalação. O que já existe é reaproveitado, e os segredos não mudam. Se a versão nova precisar de um segredo que ainda não existe, ele é criado. Em outro computador, informe o `--domain` de novo.

## Se algo falhar

Corrija a causa e rode o comando de novo: ele continua de onde parou.

| Problema                                  | O que fazer                                                                                               |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| A publicação fala em limite de CPU        | Ative o plano Workers Paid                                                                                |
| O bucket não é criado                     | Ative o R2 no painel do Cloudflare                                                                        |
| O domínio não é encontrado                | Confira se ele está na conta escolhida                                                                    |
| O endereço abre no 4G, mas não em casa    | O DNS da sua rede guardou um "não existe". Reinicie o DNS do roteador ou do Pi-hole, ou espere 30 minutos |
| Perdi o código de configuração            | Rode com `--new-setup-code`. Só serve enquanto não existe nenhuma conta                                   |
| Esqueci a senha                           | Na entrada, use **Não consigo entrar**. O link vai ao e-mail de recuperação confirmado em **Segurança**   |
| Perdi a senha, a passkey e o autenticador | Na entrada, use **Não consigo entrar** e escolha **Usar a chave de recuperação**                          |

## Usar um token

Crie um token no painel do Cloudflare, limitado à conta e ao domínio da instalação, com:

- Conta: **Workers Scripts** (editar), **D1** (editar), **Workers R2 Storage** (editar) e **Queues** (editar).
- Zona: **Workers Routes** (editar), **Email Routing Rules** (editar) e **Zone** (ler).

Defina `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` antes de instalar, em vez de usar o `wrangler login`.

## Remover

A CLI não apaga nada. Para remover, apague no painel do Cloudflare o Worker, o banco D1, os dois buckets R2, as cinco filas e as regras de e-mail que apontam para ele. Isso apaga todos os dados e não tem volta.
