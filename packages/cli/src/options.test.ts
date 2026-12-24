import { describe, expect, it } from 'vitest';

import { readCommand, UsageError } from './options.ts';

describe('readCommand', () => {
  it('lê a instalação com os padrões', () => {
    expect(readCommand(['install', '--domain', 'Mail.Example.com'])).toEqual({
      name: 'install',
      options: { domain: 'mail.example.com', name: 'andoriko', newSetupCode: false },
    });
  });

  it.each([[[]], [['help']], [['--help']], [['install', '-h']]])('%j mostra a ajuda', (args) => {
    expect(readCommand(args)).toEqual({ name: 'help' });
  });

  it.each([
    [['remover']],
    [['install', 'mail.example.com']],
    [['install', '--domain', 'https://mail.example.com']],
    [['install', '--domain', 'localhost']],
    [['install', '--domain', 'mail..example.com']],
    [['install', '--name', 'Com Espaço']],
    [['install', '--name', '-x']],
    [['install', '--force']],
  ])('recusa %j', (args) => {
    expect(() => readCommand(args)).toThrow(UsageError);
  });
});
