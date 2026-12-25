import * as z from 'zod';

import './zod-config';

/** `bounced`: o servidor recusou de vez. `complained`: quem recebeu marcou como spam. */
export const suppressionReasonSchema = z.enum(['bounced', 'complained']);
export type SuppressionReason = z.infer<typeof suppressionReasonSchema>;

/** Um destinatário para quem insistir prejudica a reputação do domínio. */
export const suppressedAddressSchema = z.strictObject({
  address: z.string(),
  reason: suppressionReasonSchema,
});
export type SuppressedAddress = z.infer<typeof suppressedAddressSchema>;
