import { describe, expect, it } from 'vitest';

import { readCommand, UsageError } from './options.ts';

describe('readCommand', () => {
  it('lê a instalação com os padrões', () => {
    expect(readCommand(['install', '--domain', 'Mail.Example.com'])).toEqual({
      name: 'install',
      options: { domain: 'mail.example.com', name: 'andoriko', newSetupCode: false },
    });
  });

  it('lê o endereço, com o nome da caixa opcional', () => {
    expect(readCommand(['domain', 'enable', 'Example.com'])).toEqual({
      name: 'enable-domain',
      options: { domain: 'example.com', name: 'andoriko' },
    });
    const options = { address: 'contato@example.com', name: 'andoriko' };
    expect(readCommand(['address', 'add', 'Contato@Example.com'])).toEqual({
      name: 'add-address',
      options: { ...options, mailbox: 'contato@example.com' },
    });
    expect(
      readCommand(['address', 'add', 'contato@example.com', '--mailbox', ' Vendas ']),
    ).toMatchObject({ options: { ...options, mailbox: 'Vendas' } });
  });

  it('lê a demonstração, sem mais nada', () => {
    expect(readCommand(['demo'])).toEqual({ name: 'demo' });
    expect(() => readCommand(['demo', 'x'])).toThrow(UsageError);
  });

  it('lê a restauração', () => {
    expect(readCommand(['restore', 'copia.tar', '--domain', 'Mail.Example.com'])).toEqual({
      name: 'restore',
      options: { file: 'copia.tar', domain: 'mail.example.com', name: 'andoriko' },
    });
  });

  it.each([[[]], [['help']], [['--help']], [['install', '-h']]])('%j mostra a ajuda', (args) => {
    expect(readCommand(args)).toEqual({ name: 'help' });
  });

  it.each([
    [['remover']],
    [['restore']],
    [['restore', 'a.tar', 'b.tar']],
    [['install', 'mail.example.com']],
    [['install', '--domain', 'https://mail.example.com']],
    [['install', '--domain', 'localhost']],
    [['install', '--domain', 'mail..example.com']],
    [['install', '--name', 'Com Espaço']],
    [['install', '--name', '-x']],
    [['install', '--force']],
    [['domain', 'enable']],
    [['domain', 'disable', 'example.com']],
    [['domain', 'enable', 'exemplo']],
    [['address', 'add']],
    [['address', 'remove', 'a@example.com']],
    [['address', 'add', 'example.com']],
    [['address', 'add', 'a@b@example.com']],
    [['address', 'add', 'a+x@example.com']],
    [['address', 'add', "a'b@example.com"]],
    [['address', 'add', 'a@localhost']],
    [['address', 'add', 'a@example.com', '--mailbox', ' ']],
  ])('recusa %j', (args) => {
    expect(() => readCommand(args)).toThrow(UsageError);
  });
});
