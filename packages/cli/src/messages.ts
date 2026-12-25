const ptBr = {
  help: `Uso: pnpm andoriko install --domain mail.example.com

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
  failed: (detail: string) => `O Cloudflare recusou a operação:\n${detail}`,
};

export type Messages = typeof ptBr;

const en: Messages = {
  help: `Usage: pnpm andoriko install --domain mail.example.com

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
  failed: (detail) => `Cloudflare refused the operation:\n${detail}`,
};

export function messagesFor(locale: string): Messages {
  return locale.toLowerCase().startsWith('pt') ? ptBr : en;
}
