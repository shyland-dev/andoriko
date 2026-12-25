import { resolveTxt } from 'node:dns/promises';

const ABSENT = ['ENOTFOUND', 'ENODATA'];

/** A política publicada no domínio. Uma falha do DNS sobe: ela não quer dizer que não há política. */
export async function readDmarc(domain: string): Promise<string | undefined> {
  try {
    const records = await resolveTxt(`_dmarc.${domain}`);
    return records.map((parts) => parts.join('')).find((record) => /^v=DMARC1\b/i.test(record));
  } catch (error) {
    if (error instanceof Error && 'code' in error && ABSENT.includes(String(error.code))) {
      return undefined;
    }
    throw error;
  }
}
