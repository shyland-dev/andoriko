export type SearchField = 'sender' | 'recipients' | 'subject' | 'files';

export interface SearchTerm {
  /** Sem ele, procura em toda a mensagem. */
  field?: SearchField;
  text: string;
  isPrefix: boolean;
  isExcluded: boolean;
}

export type SearchFilter =
  | { kind: 'read' | 'starred' | 'attachment'; value: boolean }
  /** `after` inclui o instante, e `before` não. */
  | { kind: 'after' | 'before'; time: number };

export interface SearchQuery {
  terms: SearchTerm[];
  filters: SearchFilter[];
}

const FIELDS: Record<string, SearchField> = {
  de: 'sender',
  from: 'sender',
  para: 'recipients',
  to: 'recipients',
  assunto: 'subject',
  subject: 'subject',
  arquivo: 'files',
  filename: 'files',
};
const DATES: Record<string, 'after' | 'before'> = {
  antes: 'before',
  before: 'before',
  depois: 'after',
  after: 'after',
};
const STATES: Record<string, SearchFilter> = {
  'tem:anexo': { kind: 'attachment', value: true },
  'has:attachment': { kind: 'attachment', value: true },
  'e:lida': { kind: 'read', value: true },
  'is:read': { kind: 'read', value: true },
  'e:naolida': { kind: 'read', value: false },
  'is:unread': { kind: 'read', value: false },
  'e:estrela': { kind: 'starred', value: true },
  'is:starred': { kind: 'starred', value: true },
};
const OPERATORS = [...Object.keys(FIELDS), ...Object.keys(DATES), 'tem', 'has', 'é', 'e', 'is'];
const PART = new RegExp(
  `(-?)(?:(${OPERATORS.join('|')}):\\s*)?(?:"([^"]*)"?(\\*?)|([^\\s"]\\S*))`,
  'giu',
);
const UNFINISHED = new RegExp(`^(?:${OPERATORS.join('|')}):$`, 'iu');

const withoutAccents = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '');

/** Diferença entre o relógio do fuso e o UTC, em milissegundos, naquele instante. */
function offsetAt(time: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(time);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  const local = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );
  return local - time;
}

/** Início do dia no fuso de quem busca. Aceita `2026-12-24` e `24/12/2026`. */
function parseDay(text: string, timeZone: string): number | undefined {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const [year, month, day] = (iso?.slice(1) ?? local?.slice(1).reverse() ?? []).map(Number);
  if (year === undefined || month === undefined || day === undefined || year < 1970) return;
  const utc = Date.UTC(year, month - 1, day);
  // `Date.UTC` aceita 31/02 e devolve março.
  if (new Date(utc).getUTCMonth() !== month - 1 || new Date(utc).getUTCDate() !== day) return;
  const guess = utc - offsetAt(utc, timeZone);
  return utc - offsetAt(guess, timeZone);
}

function readFilter(
  operator: string,
  value: string,
  isExcluded: boolean,
  timeZone: string,
): SearchFilter | undefined {
  const date = DATES[operator];
  if (date !== undefined) {
    const time = parseDay(value, timeZone);
    if (time === undefined) return;
    return { kind: isExcluded ? (date === 'after' ? 'before' : 'after') : date, time };
  }
  const state = STATES[`${operator}:${withoutAccents(value.toLowerCase())}`];
  if (state === undefined || !('value' in state)) return;
  return { ...state, value: state.value !== isExcluded };
}

/** Junta os repetidos: o banco recusa uma consulta com condições demais. */
function addFilter(filters: SearchFilter[], filter: SearchFilter): void {
  if ('value' in filter) {
    const isSame = (other: SearchFilter) =>
      other.kind === filter.kind && 'value' in other && other.value === filter.value;
    if (!filters.some(isSame)) filters.push(filter);
    return;
  }
  const other = filters.find((item) => item.kind === filter.kind);
  if (other === undefined || !('time' in other)) {
    filters.push(filter);
    return;
  }
  const strictest = filter.kind === 'after' ? Math.max : Math.min;
  other.time = strictest(other.time, filter.time);
}

/**
 * Entende o que a pessoa digitou. Nunca falha: operador desconhecido ou incompleto vira texto, e o
 * que não tem letra nem número é ignorado.
 */
export function parseSearch(input: string, timeZone: string): SearchQuery {
  const query: SearchQuery = { terms: [], filters: [] };
  // O teclado do celular troca as aspas retas por curvas.
  const text = input.replace(/[“”„]/g, '"').replace(/\p{Cc}/gu, ' ');
  for (const [, minus, rawOperator, phrase, star, word] of text.matchAll(PART)) {
    const isExcluded = minus === '-';
    const operator = withoutAccents(rawOperator?.toLowerCase() ?? '');
    const value = phrase ?? word ?? '';
    const filter = readFilter(operator, value, isExcluded, timeZone);
    if (filter !== undefined) {
      addFilter(query.filters, filter);
      continue;
    }
    if (UNFINISHED.test(value) || !/[\p{L}\p{N}]/u.test(value)) continue;
    const field = FIELDS[operator];
    query.terms.push({
      ...(field !== undefined && { field }),
      text: field === undefined && operator !== '' ? `${operator} ${value}` : value,
      isPrefix: star === '*' || (word?.endsWith('*') ?? false),
      isExcluded,
    });
  }
  return query;
}
