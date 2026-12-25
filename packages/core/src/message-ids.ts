const MAX_IDS = 100;
const MAX_LENGTH = 998;

/** Lê `Message-ID`, `In-Reply-To` e `References`, sem os sinais `<` e `>` e sem repetição. */
export function parseMessageIds(header: string): string[] {
  const ids =
    header.match(/<[^<>\s]+>/g)?.map((id) => id.slice(1, -1)) ??
    header.split(/\s+/).filter(Boolean);
  // As últimas referências são as mais próximas da mensagem.
  return [...new Set(ids.filter((id) => id.length <= MAX_LENGTH))].slice(-MAX_IDS);
}

/**
 * Monta o `References`. Se não couber, ficam o começo da conversa e as mensagens mais próximas, que
 * são as que os programas de e-mail usam para juntar as respostas.
 */
export function formatReferences(ids: string[], maxLength: number): string {
  const [first, ...rest] = ids.map((id) => `<${id}>`);
  if (first === undefined) return '';
  const recent: string[] = [];
  let length = first.length;
  for (const id of rest.reverse()) {
    length += id.length + 1;
    if (length > maxLength) break;
    recent.unshift(id);
  }
  return [first, ...recent].join(' ');
}
