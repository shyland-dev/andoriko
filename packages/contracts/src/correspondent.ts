import * as z from 'zod';

import './zod-config';

export const correspondentSchema = z.strictObject({
  /** Vazio quando só se conhece o endereço. */
  name: z.string(),
  address: z.string(),
});
export type Correspondent = z.infer<typeof correspondentSchema>;

/**
 * `GET /api/correspondents`: com quem a pessoa troca mensagens, de quem mais recebe dela a quem
 * menos. A tela filtra: o que a pessoa digita não sai do navegador.
 */
export const correspondentListSchema = z.strictObject({
  correspondents: z.array(correspondentSchema),
});
export type CorrespondentList = z.infer<typeof correspondentListSchema>;
