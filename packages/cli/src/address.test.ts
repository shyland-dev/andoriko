import { describe, expect, it } from 'vitest';

import { findDomainOwner, readSubdomain } from './address.ts';

const apiWith = (response: () => Response) => {
  const paths: string[] = [];
  const fake = (input: string | URL | Request) => {
    paths.push(input instanceof Request ? input.url : input.toString());
    return Promise.resolve(response());
  };
  return { paths, api: { accountId: 'conta-1', token: 'x', fetch: fake as typeof fetch } };
};

describe('endereço da instalação', () => {
  it('lê o começo do workers.dev', async () => {
    const { api, paths } = apiWith(() => Response.json({ result: { subdomain: 'ana' } }));
    expect(await readSubdomain(api)).toBe('ana');
    expect(paths[0]).toMatch(/\/accounts\/conta-1\/workers\/subdomain$/);
  });

  it('acha o Worker só pelo endereço exato', async () => {
    const result = [{ hostname: 'mail.example.com', service: 'site' }];
    const { api } = apiWith(() => Response.json({ result }));
    expect(await findDomainOwner(api, 'mail.example.com')).toBe('site');
    expect(await findDomainOwner(api, 'example.com')).toBeUndefined();
  });

  it('uma recusa interrompe', async () => {
    const { api } = apiWith(() => new Response('', { status: 403 }));
    await expect(findDomainOwner(api, 'mail.example.com')).rejects.toThrow('403');
  });
});
