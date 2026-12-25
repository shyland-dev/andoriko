import { parseArgs } from 'node:util';

export interface InstallOptions {
  /** Endereço da instalação, como `mail.example.com`. Vazio reaproveita o da última vez. */
  domain: string | undefined;
  /** Nome do Worker e do banco. Os buckets e as filas começam por ele. */
  name: string;
  newSetupCode: boolean;
}

export interface AddressOptions {
  address: string;
  /** Nome da caixa. */
  mailbox: string;
  /** Nome do Worker e do banco. */
  name: string;
}

export interface DomainOptions {
  domain: string;
  /** Nome do Worker e do banco. */
  name: string;
}

export interface RestoreOptions {
  /** Backup baixado pela tela. */
  file: string;
  domain: string | undefined;
  name: string;
}

export type Command =
  | { name: 'help' }
  | { name: 'demo' }
  | { name: 'install'; options: InstallOptions }
  | { name: 'add-address'; options: AddressOptions }
  | { name: 'enable-domain'; options: DomainOptions }
  | { name: 'restore'; options: RestoreOptions };

export class UsageError extends Error {}

export const DOMAIN =
  /^(?=.{4,253}$)([a-z\d]([a-z\d-]{0,61}[a-z\d])?\.)+[a-z][a-z\d-]{0,61}[a-z\d]$/;
/** Sem `+`: ele separa a etiqueta, em `nome+etiqueta@`. */
const LOCAL_PART = /^[a-z\d]([a-z\d._-]{0,62}[a-z\d])?$/;
/** O nome dos buckets e das filas ainda ganha um final. */
const NAME = /^[a-z][a-z\d-]{1,48}[a-z\d]$/;

function parse(args: string[]) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        domain: { type: 'string' },
        name: { type: 'string', default: 'andoriko' },
        mailbox: { type: 'string' },
        'new-setup-code': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
}

function readAddress(
  value: string,
  { name, mailbox }: { name: string; mailbox?: string | undefined },
): AddressOptions {
  const address = value.trim().toLowerCase();
  const [local = '', domain = '', ...rest] = address.split('@');
  if (!LOCAL_PART.test(local) || !DOMAIN.test(domain) || rest.length > 0) {
    throw new UsageError(value);
  }
  const label = mailbox?.trim() ?? address;
  if (label.length === 0 || label.length > 80) throw new UsageError('--mailbox');
  return { address, mailbox: label, name };
}

export function readCommand(args: string[]): Command {
  const { values, positionals } = parse(args);
  const [command, ...rest] = positionals;
  if (values.help || command === undefined || command === 'help') return { name: 'help' };
  if (command === 'demo' && rest.length === 0) return { name: 'demo' };
  if (!NAME.test(values.name)) throw new UsageError(`--name ${values.name}`);
  if (command === 'address' && rest[0] === 'add' && rest.length === 2) {
    return { name: 'add-address', options: readAddress(rest[1] ?? '', values) };
  }
  if (command === 'domain' && rest[0] === 'enable' && rest.length === 2) {
    const domain = rest[1]?.trim().toLowerCase() ?? '';
    if (!DOMAIN.test(domain)) throw new UsageError(domain);
    return { name: 'enable-domain', options: { domain, name: values.name } };
  }
  const isRestore = command === 'restore' && rest.length === 1;
  if (!isRestore && (command !== 'install' || rest.length > 0)) {
    throw new UsageError(positionals.join(' '));
  }

  const domain = values.domain?.trim().toLowerCase();
  if (domain !== undefined && !DOMAIN.test(domain)) throw new UsageError(`--domain ${domain}`);
  if (isRestore) {
    return { name: 'restore', options: { file: rest[0] ?? '', domain, name: values.name } };
  }
  return {
    name: 'install',
    options: { domain, name: values.name, newSetupCode: values['new-setup-code'] },
  };
}
