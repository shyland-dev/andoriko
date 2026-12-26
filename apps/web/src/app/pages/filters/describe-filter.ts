import type { FilterRequest } from '@andoriko/contracts';

import type { Messages } from '../../i18n/pt-br';

export const TERM_FIELDS = ['from', 'to', 'subject', 'words'] as const;
export type TermField = (typeof TERM_FIELDS)[number];

/** O que o filtro procura e o que ele faz, em texto. */
export function describeFilter(
  { conditions, actions }: FilterRequest,
  { filters: texts }: Messages,
  locale: string,
): { conditions: string; actions: string } {
  const either = new Intl.ListFormat(locale, { type: 'disjunction' });
  const every = new Intl.ListFormat(locale, { type: 'conjunction' });
  const terms = TERM_FIELDS.filter((field) => conditions[field].length > 0).map(
    (field) => `${texts.fields[field]}: ${either.format(conditions[field])}`,
  );
  return {
    conditions: [...terms, ...(conditions.hasAttachment ? [texts.hasAttachment] : [])].join(' · '),
    actions: every.format(
      [
        ...(actions.folder === null ? [] : [texts.folders[actions.folder]]),
        ...(actions.isRead ? [texts.markRead] : []),
        ...(actions.isStarred ? [texts.star] : []),
      ].map((text, index) => (index === 0 ? text : text.charAt(0).toLowerCase() + text.slice(1))),
    ),
  };
}
