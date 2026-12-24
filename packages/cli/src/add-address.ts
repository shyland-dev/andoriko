import { randomUUIDv7 } from 'node:crypto';

import {
  createWorkerRule,
  findDatabase,
  findRuleTarget,
  isRoutingReady,
  listSecrets,
  queryDatabase,
} from './cloudflare.ts';
import { chooseAccount, InstallError, type Environment } from './install.ts';
import type { AddressOptions } from './options.ts';

const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;

/** Caixa nova com um endereço, do dono da instalação. Os comandos vão juntos. */
function insertAddress(address: string, mailbox: string, ownerId: string): string {
  const id = quote(randomUUIDv7());
  return [
    `INSERT INTO mailboxes (id, name, created_at) VALUES (${id}, ${quote(mailbox)}, ${Date.now().toString()})`,
    `INSERT INTO mailbox_members (mailbox_id, user_id) VALUES (${id}, ${quote(ownerId)})`,
    `INSERT INTO addresses (address, mailbox_id) VALUES (${quote(address)}, ${id})`,
  ].join('; ');
}

/**
 * Faz um endereço receber no Andoriko. Só cria: uma regra que já existe para o endereço interrompe,
 * porque trocá-la desviaria o e-mail de outro sistema. Pode ser repetido depois de uma falha.
 */
export async function addAddress(
  environment: Environment,
  { address, mailbox, name }: AddressOptions,
): Promise<void> {
  const { messages, print } = environment;
  const domain = address.slice(address.indexOf('@') + 1);
  const account = await chooseAccount(environment);
  const wrangler = environment.wranglerFor(account.id);

  const [database, secrets, ready, target] = await Promise.all([
    findDatabase(wrangler, name),
    listSecrets(wrangler, name),
    isRoutingReady(wrangler, domain),
    findRuleTarget(wrangler, domain, address),
  ]);
  if (database === undefined || secrets === undefined) {
    throw new InstallError(messages.notInstalled(name));
  }
  if (!ready) throw new InstallError(messages.routingOff(domain));
  const ownTarget = `worker:${name}`;
  if (target !== undefined && target !== ownTarget) {
    throw new InstallError(messages.addressTaken(address, target));
  }

  const found = await queryDatabase(
    wrangler,
    name,
    `SELECT id FROM users ORDER BY created_at LIMIT 1; SELECT address FROM addresses WHERE address = ${quote(address)}`,
  );
  if (found === undefined) throw new InstallError(messages.needsUpdate);
  const [[owner] = [], stored = []] = found;
  if (typeof owner?.id !== 'string') throw new InstallError(messages.needsOwner);
  if (stored.length > 0 && target !== undefined) {
    print(messages.addressReady(address));
    return;
  }

  print(messages.plan);
  print(`  ${messages.account}: ${account.name}`);
  if (stored.length === 0) print(`  ${messages.mailbox}: ${mailbox} (${messages.create})`);
  if (target === undefined) print(`  ${messages.rule}: ${address} → ${name} (${messages.create})`);
  print(messages.otherRulesKept);
  if (!messages.yes.test((await environment.ask(messages.confirm)).trim())) {
    print(messages.cancelled);
    return;
  }

  // O banco vem antes: com a regra ativa e o endereço desconhecido, o Worker recusaria mensagens.
  if (stored.length === 0) {
    const inserted = await queryDatabase(wrangler, name, insertAddress(address, mailbox, owner.id));
    if (inserted === undefined) throw new InstallError(messages.needsUpdate);
  }
  if (target === undefined) await createWorkerRule(wrangler, domain, address, name);
  print(messages.addressReady(address));
}
