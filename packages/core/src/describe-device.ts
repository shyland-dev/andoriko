export interface Device {
  browser: string | null;
  system: string | null;
}

/** A ordem importa: vários navegadores também se apresentam como Chrome e Safari. */
const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/\bEdg(e|A|iOS)?\//, 'Edge'],
  [/\b(OPR|OPiOS)\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\b(Firefox|FxiOS)\//, 'Firefox'],
  [/\b(Chrome|CriOS)\//, 'Chrome'],
  [/\bVersion\/.*\bSafari\//, 'Safari'],
];

const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/\b(iPhone|iPad|iPod)\b/, 'iOS'],
  [/\bAndroid\b/, 'Android'],
  [/\bWindows\b/, 'Windows'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bMacintosh\b/, 'macOS'],
  [/\bLinux\b/, 'Linux'],
];

const match = (value: string, options: typeof BROWSERS) =>
  options.find(([pattern]) => pattern.test(value))?.[1] ?? null;

/** Nome curto do navegador e do sistema, só para a pessoa reconhecer a própria sessão. */
export function describeDevice(userAgent: string): Device {
  return { browser: match(userAgent, BROWSERS), system: match(userAgent, SYSTEMS) };
}
