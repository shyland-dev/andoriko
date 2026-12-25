import * as z from 'zod';

import './zod-config';

/** `GET /api/version`. */
export const versionInfoSchema = z.strictObject({
  installed: z.string(),
  /** Última versão publicada. `null`: não deu para saber agora. */
  latest: z.string().nullable(),
  isOutdated: z.boolean(),
  /** Quem instalou pelo botão atualiza pelo repositório copiado, e não pela CLI. */
  installedBy: z.enum(['cli', 'button']),
});
export type VersionInfo = z.infer<typeof versionInfoSchema>;
