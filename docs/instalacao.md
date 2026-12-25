# Instalação

[Read in English](installation.md)

Depois de instalar, veja o [guia de uso](uso.md).

> Antes da v1.0, não use como o único lugar de um e-mail importante.

## Experimentar antes

Com Git, Node 26.1 ou mais novo e pnpm 12, dá para abrir o Andoriko no próprio computador, sem conta no Cloudflare:

```bash
git clone --branch prod https://github.com/shyland-dev/andoriko.git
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
git clone --branch prod https://github.com/shyland-dev/andoriko.git
cd andoriko
pnpm install
pnpm --filter @andoriko/worker exec wrangler login
pnpm andoriko install --domain mail.example.com
```

O `wrangler login` abre o navegador para autorizar o acesso. Para dar menos permissões, use um [token](#usar-um-token).

A branch `prod` tem só versões publicadas. A instalação mostra o que vai fazer e só continua depois da sua confirmação. Ela:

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

Para conferir tudo, envie uma mensagem do Andoriko a um endereço seu em outro serviço e responda a ela de lá.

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

- Conta: **Workers Scripts** (editar), **D1** (editar), **Workers R2 Storage** (editar) e **Queues** (editar). Para `domain enable`, também **Email Sending** (editar).
- Zona: **Workers Routes** (editar), **Email Routing Rules** (editar) e **Zone** (ler).

Defina `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` antes de instalar, em vez de usar o `wrangler login`.

## Remover

A CLI não apaga nada. No painel do Cloudflare, nesta ordem:

1. apague as regras de e-mail que apontam para o Worker, ou mude o destino delas;
2. apague o Worker `andoriko`, que leva junto o endereço;
3. apague as cinco filas que começam por `andoriko-`;
4. esvazie e apague os buckets `andoriko-raw` e `andoriko-backup`;
5. apague o banco `andoriko`.

Isso apaga todas as mensagens e não tem volta. Antes, baixe um [backup](uso.md#backup) ou exporte as caixas.
