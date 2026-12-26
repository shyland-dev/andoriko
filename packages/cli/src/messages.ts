const ptBr = {
  help: `Uso: pnpm andoriko demo

Abre o Andoriko neste computador, com mensagens fictícias e sem conta no Cloudflare.

Uso: pnpm andoriko install --domain mail.example.com

Cria ou atualiza o Andoriko na sua conta do Cloudflare. Pode ser repetido: o que já existe é
reaproveitado, e nada é apagado.

  --domain          Endereço da instalação, em um domínio que já esteja no Cloudflare.
                    Opcional nas próximas vezes, neste computador.
  --name            Nome do Worker e do banco. Padrão: andoriko.
  --new-setup-code  Troca o código de configuração, se você perdeu o anterior.

Uso: pnpm andoriko address add contato@example.com --mailbox "Contato"

Cria uma caixa e faz o endereço receber no Andoriko. Não altera nenhuma regra existente.

  --mailbox         Nome da caixa. Padrão: o próprio endereço.
  --name            O mesmo nome usado na instalação.

Uso: pnpm andoriko domain enable example.com

Ativa o envio de e-mail em um domínio. Mostra os registros DNS antes de criar.

  --name            O mesmo nome usado na instalação.

Uso: pnpm andoriko restore andoriko-2026-12-25.tar

Leva um backup baixado para uma instalação nova, antes de criar a primeira conta.

  --domain          Endereço da instalação. Padrão: o da última feita neste computador.
  --name            O mesmo nome usado na instalação.`,
  usage: (detail: string) => `Opção inválida: ${detail}`,
  needsTerminal: 'Rode em um terminal: a instalação faz perguntas antes de alterar sua conta.',
  needsLogin:
    'Você não está conectado ao Cloudflare. Rode "pnpm --filter @andoriko/worker exec wrangler login" ou defina CLOUDFLARE_API_TOKEN.',
  needsAccount: 'O token não lista nenhuma conta. Defina CLOUDFLARE_ACCOUNT_ID.',
  needsDomain: 'Informe o endereço com --domain mail.example.com',
  chooseAccount: 'Mais de uma conta disponível:',
  accountNumber: 'Número da conta: ',
  invalidChoice: 'Escolha inválida.',
  plan: 'O que será feito na sua conta do Cloudflare:',
  account: 'Conta',
  address: 'Endereço',
  worker: 'Worker',
  database: 'Banco (D1)',
  bucket: 'Arquivos (R2)',
  queues: 'Filas',
  create: 'criar',
  update: 'atualizar',
  reuse: 'reaproveitar',
  createIfMissing: 'criar, se não existir',
  domainChanged: (previous: string) =>
    `Atenção: o endereço anterior era ${previous}. As passkeys cadastradas nele deixam de funcionar.`,
  newKeyForOldData:
    'Atenção: o banco já existe, mas o Worker não tem a chave de criptografia. Uma nova será criada, e a verificação em duas etapas ativada antes deixa de funcionar. Para entrar, use uma passkey ou a chave de recuperação.',
  confirm: 'Continuar? (s/N) ',
  yes: /^s(im)?$/i,
  cancelled: 'Nada foi alterado.',
  building: 'Montando a interface',
  preparing: 'Preparando banco, arquivos e filas',
  migrating: 'Atualizando o banco',
  deploying: 'Publicando',
  buildFailed: 'A interface não foi montada. Nada foi alterado na sua conta.',
  migrationFailed: 'O banco não foi atualizado. Corrija o erro acima e rode de novo.',
  deployFailed:
    'A publicação falhou. Corrija o erro acima e rode de novo. O Andoriko precisa do plano Workers Paid.',
  setupCode: (code: string) => `Código de configuração (guarde agora, não será mostrado de novo):

  ${code}
`,
  waiting: 'Esperando o endereço responder. O certificado pode levar alguns minutos',
  ready: (url: string) => `Pronto: ${url}`,
  notReady: (url: string) =>
    `Publicado, mas ${url} ainda não respondeu. Tente abrir em alguns minutos.`,
  mailbox: 'Caixa',
  rule: 'Regra de e-mail',
  otherRulesKept: 'As outras regras e o catch-all do domínio não mudam.',
  notInstalled: (name: string) =>
    `O Andoriko "${name}" não está instalado nesta conta. Rode "pnpm andoriko install" antes.`,
  needsUpdate: 'Esta instalação está desatualizada. Rode "pnpm andoriko install" para atualizar.',
  needsOwner: 'Crie a primeira conta no Andoriko antes de adicionar um endereço.',
  routingOff: (domain: string) =>
    `O domínio ${domain} não recebe e-mail pelo Cloudflare. Ative o Email Routing no painel.`,
  addressTaken: (address: string, target: string) =>
    `${address} já tem uma regra, que leva para ${target}. Nada foi alterado. Escolha outro endereço ou remova a regra no painel do Cloudflare.`,
  addressReady: (address: string) => `Pronto: ${address} recebe no Andoriko.`,
  dnsRecords: 'Registros DNS novos',
  sendingAlreadyOn: (domain: string) => `O envio de ${domain} já está ativo. O DNS não muda.`,
  dmarcKept: (policy: string) => `O DMARC que já existe não muda: ${policy}`,
  dmarcWarning: (domain: string) =>
    `Atenção: ${domain} não tem DMARC, e o Cloudflare vai criar um com p=reject. Se outro serviço envia e-mails por este domínio sem SPF ou DKIM alinhado, eles podem passar a ser recusados. Depois, você pode editar o registro no painel.`,
  deliveryEvents: 'Avisos de entrega',
  sendingReady: (domain: string) =>
    `Pronto: ${domain} envia pelo Andoriko. Um domínio novo pode levar alguns minutos.`,
  restore: {
    plan: (date: Date, messages: number, files: number) =>
      `Backup de ${date.toLocaleString('pt-BR')}: ${messages.toLocaleString('pt-BR')} mensagens e ${files.toLocaleString('pt-BR')} arquivos.`,
    missing:
      'Não fazem parte do backup: a verificação em duas etapas, as credenciais de envio e o token do Cloudflare. As mensagens agendadas voltam como não enviadas.',
    checking: 'Conferindo o arquivo',
    askCode: 'Código de configuração desta instalação: ',
    sendingData: 'Gravando mensagens, caixas e pessoas',
    sendingFiles: (total: number) => `Enviando ${total.toLocaleString('pt-BR')} arquivos`,
    done: (messages: number) =>
      `Restaurado: ${messages.toLocaleString('pt-BR')} mensagens. Entre com o e-mail e a senha de antes. As passkeys só funcionam se o endereço for o mesmo.`,
    discarded: (total: number) =>
      `${total.toLocaleString('pt-BR')} mensagens foram descartadas, porque a caixa delas foi apagada durante o backup.`,
    damaged: (detail: string) =>
      `O arquivo não é um backup completo, ou foi alterado (${detail}). Baixe-o de novo. Nada foi gravado.`,
    invalidCode: 'Código de configuração inválido. Nada foi gravado.',
    tooManyAttempts: 'Muitas tentativas. Espere 15 minutos.',
    incompatible:
      'O backup é de outra versão do Andoriko. Instale a versão em que ele foi feito, restaure e só depois atualize. Nada foi gravado.',
    notEmpty:
      'Esta instalação já tem contas, caixas ou mensagens. Restaure em uma nova, antes de criar a primeira conta. Nada foi gravado.',
    noAnswer: 'sem resposta da instalação',
    stopped: (code: string) =>
      `A restauração parou (${code}). Rode o mesmo comando para continuar: o que já foi não se repete.`,
  },
  demo: {
    buildFailed: 'A interface não foi montada. Corrija o erro acima e rode de novo.',
    starting: 'Preparando a demonstração',
    mailboxes: { personal: 'Pessoal', shop: 'Ateliê' },
    ready: (url: string, email: string, password: string) => `
Pronto. Abra no navegador deste computador:

  Endereço:  ${url}
  E-mail:    ${email}
  Senha:     ${password}

As pessoas e as mensagens são inventadas, e nenhum e-mail sai daqui.
Para encerrar e apagar tudo, aperte Ctrl+C.`,
    ended: 'Demonstração encerrada. Os dados dela foram apagados.',
    failed: (detail: string) => `A demonstração não abriu:\n${detail}`,
  },
  package: {
    outsideBuild:
      'Este comando só roda no build do Cloudflare. Para instalar por este computador, use "pnpm andoriko install" no repositório do Andoriko.',
    invalidConfig: (field: string) =>
      `Confira ${field} no wrangler.jsonc. Nada foi alterado. O final do nome de cada fila tem de ser o original.`,
    domainTaken: (domain: string) =>
      `${domain} já é usado por outro serviço. Nada foi alterado. Escolha outro endereço em APP_DOMAIN ou, se ele estiver livre, adicione-o a este Worker no painel, em Settings > Domains & Routes, e faça um commit no repositório para iniciar outro build.`,
    databaseInUse: (name: string) =>
      `O banco ${name} já é de outra instalação do Andoriko. Nada foi alterado. Use nomes novos para o banco, os arquivos e as filas.`,
    setupCode: (code: string) => `Código para criar a primeira conta:

  ${code}

Ele vale até a próxima publicação. Se o perder, faça um commit no repositório para iniciar outro build.`,
  },
  failed: (detail: string) => `O Cloudflare recusou a operação:\n${detail}`,
};

export type Messages = typeof ptBr;

const en: Messages = {
  help: `Usage: pnpm andoriko demo

Opens Andoriko on this computer, with made-up messages and no Cloudflare account.

Usage: pnpm andoriko install --domain mail.example.com

Creates or updates Andoriko on your Cloudflare account. Safe to repeat: whatever already exists is
reused, and nothing is deleted.

  --domain          Address of the installation, on a domain that is already on Cloudflare.
                    Optional from the second run on this computer.
  --name            Name of the Worker and the database. Default: andoriko.
  --new-setup-code  Replaces the setup code, if you lost the previous one.

Usage: pnpm andoriko address add contact@example.com --mailbox "Contact"

Creates a mailbox and makes the address receive in Andoriko. No existing rule is changed.

  --mailbox         Name of the mailbox. Default: the address itself.
  --name            The same name used in the installation.

Usage: pnpm andoriko domain enable example.com

Turns on sending email for a domain. Shows the DNS records before creating them.

  --name            The same name used in the installation.

Usage: pnpm andoriko restore andoriko-2026-12-25.tar

Brings a downloaded backup into a new installation, before the first account is created.

  --domain          Address of the installation. Default: the last one made on this computer.
  --name            The same name used in the installation.`,
  usage: (detail) => `Invalid option: ${detail}`,
  needsTerminal: 'Run this in a terminal: it asks questions before changing your account.',
  needsLogin:
    'You are not signed in to Cloudflare. Run "pnpm --filter @andoriko/worker exec wrangler login" or set CLOUDFLARE_API_TOKEN.',
  needsAccount: 'The token lists no account. Set CLOUDFLARE_ACCOUNT_ID.',
  needsDomain: 'Set the address with --domain mail.example.com',
  chooseAccount: 'More than one account available:',
  accountNumber: 'Account number: ',
  invalidChoice: 'Invalid choice.',
  plan: 'What will be done on your Cloudflare account:',
  account: 'Account',
  address: 'Address',
  worker: 'Worker',
  database: 'Database (D1)',
  bucket: 'Files (R2)',
  queues: 'Queues',
  create: 'create',
  update: 'update',
  reuse: 'reuse',
  createIfMissing: 'create if missing',
  domainChanged: (previous) =>
    `Warning: the previous address was ${previous}. Passkeys registered there will stop working.`,
  newKeyForOldData:
    'Warning: the database already exists, but the Worker has no encryption key. A new one will be created, and two-step verification turned on before will stop working. To sign in, use a passkey or the recovery key.',
  confirm: 'Continue? (y/N) ',
  yes: /^y(es)?$/i,
  cancelled: 'Nothing was changed.',
  building: 'Building the interface',
  preparing: 'Preparing database, files and queues',
  migrating: 'Updating the database',
  deploying: 'Publishing',
  buildFailed: 'The interface was not built. Nothing was changed on your account.',
  migrationFailed: 'The database was not updated. Fix the error above and run again.',
  deployFailed:
    'Publishing failed. Fix the error above and run again. Andoriko needs the Workers Paid plan.',
  setupCode: (code) => `Setup code (save it now, it will not be shown again):

  ${code}
`,
  waiting: 'Waiting for the address to respond. The certificate can take a few minutes',
  ready: (url) => `Ready: ${url}`,
  notReady: (url) =>
    `Published, but ${url} has not responded yet. Try opening it in a few minutes.`,
  mailbox: 'Mailbox',
  rule: 'Email rule',
  otherRulesKept: 'The other rules and the catch-all of the domain do not change.',
  notInstalled: (name) =>
    `Andoriko "${name}" is not installed on this account. Run "pnpm andoriko install" first.`,
  needsUpdate: 'This installation is out of date. Run "pnpm andoriko install" to update.',
  needsOwner: 'Create the first account in Andoriko before adding an address.',
  routingOff: (domain) =>
    `The domain ${domain} does not receive email through Cloudflare. Turn on Email Routing in the dashboard.`,
  addressTaken: (address, target) =>
    `${address} already has a rule, which goes to ${target}. Nothing was changed. Choose another address or remove the rule in the Cloudflare dashboard.`,
  addressReady: (address) => `Ready: ${address} receives in Andoriko.`,
  dnsRecords: 'New DNS records',
  sendingAlreadyOn: (domain) => `Sending is already on for ${domain}. The DNS does not change.`,
  dmarcKept: (policy) => `The existing DMARC does not change: ${policy}`,
  dmarcWarning: (domain) =>
    `Warning: ${domain} has no DMARC, and Cloudflare will create one with p=reject. If another service sends email from this domain without aligned SPF or DKIM, it may start being refused. You can edit the record in the dashboard later.`,
  deliveryEvents: 'Delivery notices',
  sendingReady: (domain) =>
    `Ready: ${domain} sends through Andoriko. A new domain can take a few minutes.`,
  restore: {
    plan: (date, messages, files) =>
      `Backup from ${date.toLocaleString('en')}: ${messages.toLocaleString('en')} messages and ${files.toLocaleString('en')} files.`,
    missing:
      'Not part of the backup: two-step verification, sending credentials and the Cloudflare token. Scheduled messages come back as not sent.',
    checking: 'Checking the file',
    askCode: 'Setup code of this installation: ',
    sendingData: 'Writing messages, mailboxes and people',
    sendingFiles: (total) => `Sending ${total.toLocaleString('en')} files`,
    done: (messages) =>
      `Restored: ${messages.toLocaleString('en')} messages. Sign in with the same email and password as before. Passkeys only work if the address is the same.`,
    discarded: (total) =>
      `${total.toLocaleString('en')} messages were discarded, because their mailbox was deleted during the backup.`,
    damaged: (detail) =>
      `The file is not a complete backup, or was changed (${detail}). Download it again. Nothing was written.`,
    invalidCode: 'Invalid setup code. Nothing was written.',
    tooManyAttempts: 'Too many attempts. Wait 15 minutes.',
    incompatible:
      'The backup is from another version of Andoriko. Install the version it was made with, restore, and only then update. Nothing was written.',
    notEmpty:
      'This installation already has accounts, mailboxes or messages. Restore into a new one, before creating the first account. Nothing was written.',
    noAnswer: 'no answer from the installation',
    stopped: (code) =>
      `The restore stopped (${code}). Run the same command to continue: what is done is not repeated.`,
  },
  demo: {
    buildFailed: 'The interface was not built. Fix the error above and run again.',
    starting: 'Preparing the demo',
    mailboxes: { personal: 'Personal', shop: 'Studio' },
    ready: (url, email, password) => `
Ready. Open it in the browser of this computer:

  Address:   ${url}
  Email:     ${email}
  Password:  ${password}

People and messages are made up, and no email leaves this computer.
To stop and delete everything, press Ctrl+C.`,
    ended: 'Demo stopped. Its data was deleted.',
    failed: (detail) => `The demo did not open:\n${detail}`,
  },
  package: {
    outsideBuild:
      'This command only runs in a Cloudflare build. To install from this computer, use "pnpm andoriko install" in the Andoriko repository.',
    invalidConfig: (field) =>
      `Check ${field} in wrangler.jsonc. Nothing was changed. The end of each queue name must stay as it was.`,
    domainTaken: (domain) =>
      `${domain} is already used by another service. Nothing was changed. Choose another address in APP_DOMAIN or, if it is free, add it to this Worker in the dashboard, in Settings > Domains & Routes, and commit to the repository to start another build.`,
    databaseInUse: (name) =>
      `The database ${name} already belongs to another Andoriko installation. Nothing was changed. Use new names for the database, the buckets and the queues.`,
    setupCode: (code) => `Code to create the first account:

  ${code}

It works until the next deployment. If you lose it, commit to the repository to start another build.`,
  },
  failed: (detail) => `Cloudflare refused the operation:\n${detail}`,
};

export function messagesFor(locale: string): Messages {
  return locale.toLowerCase().startsWith('pt') ? ptBr : en;
}
