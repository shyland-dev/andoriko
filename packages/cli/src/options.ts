import { parseArgs } from 'node:util';

export interface InstallOptions {
  /** Endereço da instalação, como `mail.example.com`. Vazio reaproveita o da última vez. */
  domain: string | undefined;
  /** Nome do Worker e do banco. O bucket usa o mesmo nome com `-raw`. */
  name: string;
  newSetupCode: boolean;
}

export type Command = { name: 'help' } | { name: 'install'; options: InstallOptions };

export class UsageError extends Error {}

const DOMAIN = /^(?=.{4,253}$)([a-z\d]([a-z\d-]{0,61}[a-z\d])?\.)+[a-z][a-z\d-]{0,61}[a-z\d]$/;
/** O limite é o do bucket, que recebe mais 4 caracteres. */
const NAME = /^[a-z][a-z\d-]{1,48}[a-z\d]$/;

function parse(args: string[]) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        domain: { type: 'string' },
        name: { type: 'string', default: 'andoriko' },
        'new-setup-code': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
}

export function readCommand(args: string[]): Command {
  const { values, positionals } = parse(args);
  const [command, ...rest] = positionals;
  if (values.help || command === undefined || command === 'help') return { name: 'help' };
  if (command !== 'install' || rest.length > 0) throw new UsageError(positionals.join(' '));

  const domain = values.domain?.trim().toLowerCase();
  if (domain !== undefined && !DOMAIN.test(domain)) throw new UsageError(`--domain ${domain}`);
  if (!NAME.test(values.name)) throw new UsageError(`--name ${values.name}`);
  return {
    name: 'install',
    options: { domain, name: values.name, newSetupCode: values['new-setup-code'] },
  };
}
