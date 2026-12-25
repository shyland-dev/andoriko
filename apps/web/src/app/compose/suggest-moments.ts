const MORNING = 8;
const MONDAY = 1;

export interface Moment {
  kind: 'tomorrow' | 'monday';
  date: Date;
}

/** Às 8h, no fuso da pessoa. No domingo, amanhã já é segunda. */
export function suggestMoments(now: Date): Moment[] {
  const morningIn = (days: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, MORNING);
  const untilMonday = (MONDAY - now.getDay() + 7) % 7 || 7;
  const tomorrow: Moment = { kind: 'tomorrow', date: morningIn(1) };
  return untilMonday === 1
    ? [tomorrow]
    : [tomorrow, { kind: 'monday', date: morningIn(untilMonday) }];
}
