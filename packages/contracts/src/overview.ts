import * as z from 'zod';

import './zod-config';

/** Dias mostrados na visão geral, com hoje. */
export const OVERVIEW_DAYS = 30;
/** Tamanho máximo de um banco D1 no Workers Paid. */
export const MAX_DATABASE_BYTES = 10_000_000_000;
/** E-mails incluídos por mês no Workers Paid, somados todos os sistemas da conta. */
export const INCLUDED_EMAILS = 3_000;

/** `GET /api/overview`. O fuso é o do aparelho, em minutos à frente de UTC. */
export const overviewQuerySchema = z.strictObject({
  offset: z.coerce.number().int().min(-840).max(840).default(0),
});

export const failedDeliverySchema = z.strictObject({
  id: z.uuid({ version: 'v7' }),
  recipient: z.string(),
  receivedAt: z.int(),
  size: z.int(),
  /** O endereço está em uma caixa aberta. Sem isso, tentar de novo falha outra vez. */
  hasMailbox: z.boolean(),
});
export type FailedDelivery = z.infer<typeof failedDeliverySchema>;

export const overviewSchema = z.strictObject({
  /** Um item por dia, do mais antigo a hoje, com os dias vazios. */
  days: z.array(z.strictObject({ date: z.iso.date(), received: z.int(), sent: z.int() })),
  /** Cópias enviadas no período, pelo que o servidor de destino respondeu. */
  outcomes: z.strictObject({
    delivered: z.int(),
    delayed: z.int(),
    bounced: z.int(),
    complained: z.int(),
    /** Sem notícia da entrega. */
    unknown: z.int(),
  }),
  /** Mensagens que não saíram e ninguém resolveu. */
  unsent: z.int(),
  /** As recebidas que não viraram mensagem, das mais novas para as mais antigas, até 50. */
  failedDeliveries: z.array(failedDeliverySchema),
  failedTotal: z.int(),
  databaseBytes: z.int(),
  /** `failed`: a última cópia falhou. `late`: faz dias que nenhuma termina. */
  backupProblem: z.enum(['failed', 'late']).nullable(),
  /** Mensagens que saíram pelo Andoriko neste mês. */
  sentThisMonth: z.int(),
});
export type Overview = z.infer<typeof overviewSchema>;
