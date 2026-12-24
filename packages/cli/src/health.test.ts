import { describe, expect, it } from 'vitest';

import { waitUntilHealthy } from './health.ts';

const ADDRESS = 'https://mail.example.com';

/** O endereço passa a existir, e o Worker a responder, no instante pedido. */
function simulate({ publishedAt = 0, respondsAt = 0 }) {
  let time = 0;
  const visits: number[] = [];
  const tools = {
    isPublished: (hostname: string) =>
      Promise.resolve(hostname === 'mail.example.com' && time >= publishedAt),
    responds: (url: string) => {
      expect(url).toBe(`${ADDRESS}/api/health`);
      visits.push(time);
      return Promise.resolve(time >= respondsAt);
    },
    now: () => time,
    wait: (milliseconds: number) => {
      time += milliseconds;
      return Promise.resolve();
    },
  };
  return { tools, visits };
}

describe('waitUntilHealthy', () => {
  it('só abre o endereço um intervalo depois de ele existir', async () => {
    const { tools, visits } = simulate({ publishedAt: 20_000 });
    expect(await waitUntilHealthy(ADDRESS, tools)).toBe(true);
    expect(visits).toEqual([25_000]);
  });

  it('continua tentando enquanto o certificado não sai', async () => {
    const { tools, visits } = simulate({ respondsAt: 15_000 });
    expect(await waitUntilHealthy(ADDRESS, tools)).toBe(true);
    expect(visits).toEqual([5_000, 10_000, 15_000]);
  });

  it('desiste no prazo sem abrir um endereço que nunca existiu', async () => {
    const { tools, visits } = simulate({ publishedAt: Infinity });
    expect(await waitUntilHealthy(ADDRESS, tools)).toBe(false);
    expect(visits).toEqual([]);
  });
});
