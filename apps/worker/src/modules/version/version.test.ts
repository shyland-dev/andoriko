import { versionInfoSchema } from '@andoriko/contracts';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { call, cookieOf, resetDatabase, SETUP } from '../../../test/api';
import { version as installed } from '../../../../../package.json';
import { getVersion, isNewer } from './version.service';

let owner: string;
async function read(answer: () => Response) {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(answer()));
  const response = await call('GET', '/api/version', { cookie: owner });
  expect(response.status).toBe(200);
  return { info: versionInfoSchema.parse(await response.json()), fetch };
}

beforeEach(async () => {
  await resetDatabase();
  owner = cookieOf(await call('POST', '/api/setup', { body: SETUP }));
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('versão', () => {
  it('avisa da versão nova sem contar nada sobre a instalação', async () => {
    const { info, fetch } = await read(() => Response.json({ version: '999.0.0' }));
    expect(info).toEqual({ installed, latest: '999.0.0', isOutdated: true, installedBy: 'cli' });
    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe('https://raw.githubusercontent.com/shyland-dev/andoriko/prod/package.json');
    expect(init).not.toHaveProperty('headers');
    expect(init).not.toHaveProperty('body');
  });

  it('não avisa quando a instalada é a última', async () => {
    const { info } = await read(() => Response.json({ version: installed }));
    expect(info).toEqual({ installed, latest: installed, isOutdated: false, installedBy: 'cli' });
  });

  it('sabe quando a instalação veio do botão', async () => {
    const answer = () => Promise.resolve(Response.json({ version: installed }));
    vi.spyOn(globalThis, 'fetch').mockImplementation(answer);
    expect(await getVersion({ ...env, INSTALLED_BY: 'button' })).toMatchObject({
      installedBy: 'button',
    });
  });

  it.each([
    ['o arquivo não existe', () => new Response('404: Not Found', { status: 404 })],
    ['a resposta não é JSON', () => new Response('<html>')],
    ['a versão é inválida', () => Response.json({ version: '1.0.0 <script>' })],
    [
      'a rede falha',
      () => {
        throw new TypeError('rede');
      },
    ],
  ])('segue sem saber quando %s', async (_, answer) => {
    const { info } = await read(answer);
    expect(info).toEqual({ installed, latest: null, isOutdated: false, installedBy: 'cli' });
  });

  it('compara por número, e não por texto', () => {
    expect(isNewer('0.10.0', '0.9.9')).toBe(true);
    expect(isNewer('1.0.0', '0.99.99')).toBe(true);
    expect(isNewer('0.9.0', '0.10.0')).toBe(false);
    expect(isNewer('0.1.0', '0.1.0')).toBe(false);
  });
});
