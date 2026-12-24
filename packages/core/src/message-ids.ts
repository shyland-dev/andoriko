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
