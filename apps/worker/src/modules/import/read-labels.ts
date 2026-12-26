import { decodeWords } from 'postal-mime';

/** Os cabeçalhos ficam no começo. O que passar disso não é lido. */
const MAX_HEADERS = 256 * 1024;

/**
 * Marcadores do Google Takeout, que vêm no idioma da conta, e os que o Andoriko exporta. Um
 * marcador criado pela pessoa não muda nada.
 */
const KINDS = {
  trash: /^(trash|bin|lixeira)$/,
  spam: /^spam$/,
  draft: /^(drafts?|rascunhos?)$/,
  inbox: /^(inbox|caixa de entrada)$/,
  sent: /^(sent|enviad[oa]s?)$/,
  archive: /^(archived|arquivad[oa]s?)$/,
  unread: /^(unread|n[ãa]o lid[oa]s?)$/,
  starred: /^(starred|com estrela)$/,
} as const;
export type LabelKind = keyof typeof KINDS;

/** Só o primeiro conta: ele é posto por quem exportou, e os outros podem ter vindo na mensagem. */
export function readLabels(bytes: ArrayBuffer): Set<LabelKind> | undefined {
  const start = new TextDecoder().decode(bytes.slice(0, MAX_HEADERS));
  const [headers = ''] = start.split(/\r?\n\r?\n/, 1);
  const found = /^x-gmail-labels:(.*)$/im.exec(headers.replace(/\r?\n[ \t]+/g, ' '))?.[1];
  if (found === undefined) return undefined;
  const labels = decodeWords(found)
    .split(',')
    .map((label) => label.trim().replace(/^"|"$/g, '').toLowerCase());
  const kinds = Object.keys(KINDS) as LabelKind[];
  return new Set(kinds.filter((kind) => labels.some((label) => KINDS[kind].test(label))));
}
