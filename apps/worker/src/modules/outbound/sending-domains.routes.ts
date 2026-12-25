import { sendProviderRequestSchema, type SendingDomainList } from '@andoriko/contracts';
import { Hono } from 'hono';

import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import { requireConfirmedIdentity, requireUser, type UserEnv } from '../auth/require-user';
import { createCredentialProvider, sealCredential } from './open-provider';
import { deleteProvider, listSendingDomains, saveProvider } from './sending-domains.repository';

/** Por onde sai o que cada domínio envia. */
export const sendingDomainRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .get('/', async (context) => {
    const domains = await listSendingDomains(context.env.DB, context.get('user').id);
    return context.json({ domains } satisfies SendingDomainList);
  })
  .put('/:domain', requireConfirmedIdentity, smallBody, async (context) => {
    const domain = context.req.param('domain');
    const domains = await listSendingDomains(context.env.DB, context.get('user').id);
    if (!domains.some((item) => item.domain === domain)) {
      throw new HttpError(404, 'not_found', 'Domínio não encontrado');
    }
    const request = await readJson(context, sendProviderRequestSchema);
    if (request.kind === 'cloudflare') {
      await deleteProvider(context.env.DB, domain);
      return context.body(null, 204);
    }
    const { credential, ...settings } = request;
    const check = await createCredentialProvider(settings, credential).check();
    if (check === 'credential_refused') {
      throw new HttpError(422, 'credential_refused', 'O provedor recusou a credencial');
    }
    if (check === 'unreachable') {
      throw new HttpError(422, 'provider_unreachable', 'O provedor não respondeu');
    }
    const { encryptionKey } = context.get('config');
    const sealed = await sealCredential(credential, encryptionKey, domain);
    await saveProvider(context.env.DB, domain, { settings, credential: sealed }, Date.now());
    return context.body(null, 204);
  });
