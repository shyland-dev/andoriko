import { recipientAddressSchema, type DraftContent } from '@andoriko/contracts';
import type { ShyChip } from '@shyland-dev/ui';

export type Recipient = DraftContent['recipients'][number];
export type RecipientKind = Recipient['kind'];

const NAMED = /^(.*?)\s*<([^<>]*)>$/;
const MAX_NAME = 200;
const MAX_ADDRESS = 320;

export const isValidAddress = (address: string) =>
  recipientAddressSchema.safeParse(address).success;

/** Separa a lista. O que está entre aspas ou `<>` não conta como separador. */
function splitList(text: string): string[] {
  const parts: string[] = [];
  let part = '';
  let isQuoted = false;
  for (const char of text) {
    if (char === '"') isQuoted = !isQuoted;
    if (/[,;\t\r\n]/.test(char) && !isQuoted) {
      parts.push(part);
      part = '';
    } else {
      part += char;
    }
  }
  return [...parts, part].map((item) => item.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** Lê o que a pessoa digitou ou colou: `ana@example.com` ou `Ana Silva <ana@example.com>`. */
export function parseChips(text: string, invalidText: string): ShyChip[] {
  return splitList(text).flatMap((item) => {
    const words = item.split(' ');
    if (words.length > 1 && words.every(isValidAddress)) return words.map((value) => ({ value }));
    const [, name = '', address = item] = NAMED.exec(item) ?? [];
    return [
      toChip(
        {
          name: name.replaceAll('"', '').trim().slice(0, MAX_NAME),
          address: address.trim().slice(0, MAX_ADDRESS),
        },
        invalidText,
      ),
    ];
  });
}

export function toChip(
  { name, address }: Pick<Recipient, 'name' | 'address'>,
  invalidText: string,
): ShyChip {
  return {
    value: address,
    ...(name !== '' && { label: name }),
    ...(!isValidAddress(address) && { error: invalidText }),
  };
}

export const toRecipient = ({ value, label = '' }: ShyChip, kind: RecipientKind): Recipient => ({
  kind,
  name: label,
  address: value,
});
