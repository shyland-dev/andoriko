export interface DescribedDate {
  iso: string;
  short: string;
  full: string;
}

export function describeDate(time: number, locale: string): DescribedDate {
  const date = new Date(time);
  return {
    iso: date.toISOString(),
    short: formatShort(date, new Date(), locale),
    full: date.toLocaleString(locale, { dateStyle: 'full', timeStyle: 'short' }),
  };
}

/** Hora se for de hoje, dia e mês neste ano, e data completa nos demais. */
function formatShort(date: Date, now: Date, locale: string): string {
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString(locale, { timeStyle: 'short' });
  }
  return date.getFullYear() === now.getFullYear()
    ? date.toLocaleDateString(locale, { day: 'numeric', month: 'short' })
    : date.toLocaleDateString(locale, { dateStyle: 'short' });
}
