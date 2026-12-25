/** Arquivos contam de 1024 em 1024. Os limites do Cloudflare, de 1000 em 1000. */
export function formatSize(bytes: number, locale: string, step = 1024): string {
  const [value, unit] =
    bytes >= step ** 3
      ? [bytes / step ** 3, 'gigabyte']
      : bytes >= step ** 2
        ? [bytes / step ** 2, 'megabyte']
        : [bytes / step, 'kilobyte'];
  return Math.max(value, 0.1).toLocaleString(locale, {
    style: 'unit',
    unit,
    maximumFractionDigits: value < 10 ? 1 : 0,
  });
}
