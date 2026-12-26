import type { Authentication } from './authentication';
import { isRiskyFile } from './risky-file';

/** `off` não move nada para o spam. */
export type SpamLevel = 'off' | 'low' | 'normal' | 'high';

/** Pontos de cada motivo. Um sozinho só basta quando foi a pessoa que ensinou. */
const POINTS = {
  /** Alguém da caixa marcou este remetente como spam. */
  sender: 100,
  /** Diz vir de um endereço da própria instalação, sem provar. */
  own_address: 60,
  /** O domínio do remetente nega que a mensagem seja dele. */
  failed_check: 40,
  /** O nome mostra um endereço, e a mensagem vem de outro domínio. */
  hidden_address: 30,
  risky_file: 30,
  unverified: 20,
  /** A resposta iria para outro domínio. */
  reply_elsewhere: 20,
} as const;
const STRONG_WORDS = 50;
const WEAK_WORDS = 25;

export type SpamReason = keyof typeof POINTS | 'words';

const LIMITS: Record<SpamLevel, number> = { off: Infinity, low: 90, normal: 60, high: 40 };

const MAX_WORDS = 60;
const MAX_READ = 5_000;
/** Com menos exemplos de cada lado, as palavras não dizem nada. */
const MIN_LESSONS = 5;
/** As palavras que mais pesam decidem. As outras só diluiriam o resultado. */
const DECISIVE_WORDS = 15;

export interface SpamLesson {
  isSpam: boolean;
  words: readonly string[];
}

export interface SpamSignals extends Authentication {
  from: { name: string; address: string };
  replyTo: readonly string[];
  fileNames: readonly string[];
  isOwnAddress: boolean;
  /** O último ensinamento sobre o remetente. */
  lesson: 'spam' | 'ham' | null;
  /** Alguém da caixa já escreveu para ele. */
  isKnown: boolean;
  words: readonly string[];
  lessons: readonly SpamLesson[];
}

/** FNV-1a. Guarda-se só o resultado, para os ensinamentos não repetirem o texto da mensagem. */
function hashWord(word: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < word.length; index += 1) {
    hash = Math.imul(hash ^ word.charCodeAt(index), 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** As primeiras palavras diferentes do assunto e do texto, sem dar para ler quais são. */
export function listWords(subject: string, text: string): string[] {
  const found = `${subject}\n${text.slice(0, MAX_READ)}`.toLowerCase().match(/\p{L}{3,30}/gu) ?? [];
  return [...new Set(found)].slice(0, MAX_WORDS).map(hashWord);
}

/** Pontos das palavras: negativos quando elas parecem com as das mensagens que ficaram. */
export function weighWords(words: readonly string[], lessons: readonly SpamLesson[]): number {
  const totals = { spam: 0, kept: 0 };
  const counts = new Map(words.map((word) => [word, { spam: 0, kept: 0 }]));
  for (const lesson of lessons) {
    const side = lesson.isSpam ? 'spam' : 'kept';
    totals[side] += 1;
    for (const word of lesson.words) {
      const count = counts.get(word);
      if (count !== undefined) count[side] += 1;
    }
  }
  if (Math.min(totals.spam, totals.kept) < MIN_LESSONS) return 0;
  const evidence = [...counts.values()]
    .map(({ spam, kept }) =>
      Math.log((spam + 0.5) / (totals.spam + 1) / ((kept + 0.5) / (totals.kept + 1))),
    )
    .sort((a, b) => Math.abs(b) - Math.abs(a))
    .slice(0, DECISIVE_WORDS)
    .reduce((total, value) => total + value, 0);
  if (evidence > 6) return STRONG_WORDS;
  if (evidence > 3) return WEAK_WORDS;
  return evidence < -3 ? -20 : 0;
}

const domainOf = (address: string) => address.slice(address.lastIndexOf('@') + 1).toLowerCase();

/** Compara só o fim do domínio. Em `com.br` isso aceita demais, e aceitar demais é o lado seguro. */
function isSameOwner(one: string, other: string): boolean {
  const end = (domain: string) => domain.split('.').slice(-2).join('.');
  return end(one) === end(other);
}

function hidesAddress({ name, address }: SpamSignals['from']): boolean {
  const shown = /[^\s<>"'()@]+@([^\s<>"'()@]+\.[a-z]{2,})/i.exec(name)?.[1];
  return shown !== undefined && !isSameOwner(shown.toLowerCase(), domainOf(address));
}

/**
 * Por que a mensagem vai para o spam, do motivo mais forte ao mais fraco. Vazio se ela não vai. A
 * pontuação só escolhe a pasta: nada é recusado nem apagado por ela.
 */
export function judgeSpam(signals: SpamSignals, level: SpamLevel): SpamReason[] | undefined {
  const { dmarc, from, lesson, isKnown } = signals;
  const isVerified = dmarc === 'pass';
  // Só com DMARC: sem ele, qualquer um escreveria com o endereço de um conhecido.
  if (isVerified && (lesson === 'ham' || (isKnown && lesson !== 'spam'))) return undefined;

  const senderDomain = domainOf(from.address);
  const passes = isVerified || signals.spf === 'pass' || signals.dkim === 'pass';
  const found: Record<keyof typeof POINTS, boolean> = {
    sender: lesson === 'spam',
    own_address: signals.isOwnAddress && !isVerified,
    failed_check: dmarc === 'fail',
    hidden_address: hidesAddress(from),
    risky_file: signals.fileNames.some(isRiskyFile),
    unverified: !passes && dmarc !== 'fail' && !isKnown,
    reply_elsewhere: signals.replyTo.some(
      (address) => address !== '' && !isSameOwner(domainOf(address), senderDomain),
    ),
  };
  const reasons: { reason: SpamReason; points: number }[] = (
    Object.keys(POINTS) as (keyof typeof POINTS)[]
  )
    .filter((reason) => found[reason])
    .map((reason) => ({ reason, points: POINTS[reason] }));
  const words = weighWords(signals.words, signals.lessons);
  if (words > 0) reasons.push({ reason: 'words', points: words });
  const total =
    reasons.reduce((sum, { points }) => sum + points, 0) +
    Math.min(words, 0) -
    (lesson === 'ham' ? 40 : 0);
  if (total < LIMITS[level]) return undefined;
  return reasons.sort((a, b) => b.points - a.points).map(({ reason }) => reason);
}
