export interface DescribedDate {
  iso: string;
  short: string;
  full: string;
}

export const isToday = (time: number) =>
  new Date(time).toDateString() === new Date().toDateString();

export function describeDate(time: number, locale: string): DescribedDate {
  const date = new Date(time);
  return {
    iso: date.toISOString(),
    short: formatShort(date, new Date(), locale),
    full: date.toLocaleString(locale, { dateStyle: 'full', timeStyle: 'short' }),
  };
}

/** Dia e hora, para o que tem hora marcada. */
export function describeMoment(time: number, locale: string): string {
  const date = new Date(time);
  const isThisYear = date.getFullYear() === new Date().getFullYear();
  const day = date.toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(!isThisYear && { year: 'numeric' }),
  });
  return `${day}, ${date.toLocaleTimeString(locale, { timeStyle: 'short' })}`;
}

/** Hora se for de hoje, dia e mês neste ano, e data completa nos demais. */
function formatShort(date: Date, now: Date, locale: string): string {
  if (isToday(date.getTime())) {
    return date.toLocaleTimeString(locale, { timeStyle: 'short' });
  }
  return date.getFullYear() === now.getFullYear()
    ? date.toLocaleDateString(locale, { day: 'numeric', month: 'short' })
    : date.toLocaleDateString(locale, { dateStyle: 'short' });
}
