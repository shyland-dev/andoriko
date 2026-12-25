import { cloudflareTokenRequestSchema } from '@andoriko/contracts';
import { Hono } from 'hono';

import { readJson, smallBody } from '../../http/json';
import {
  requireConfirmedIdentity,
  requireRole,
  requireUser,
  type UserEnv,
} from '../auth/require-user';
import { deleteToken } from './domains.repository';
import { connectToken, diagnose, listDomains } from './domains.service';

/** Domínios no Cloudflare, só para o dono. Estas rotas não mudam nada lá. */
export const domainRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .use(requireRole('owner'))
  .get('/', async (context) => context.json(await listDomains(context.env)))
  .get('/:domain', async (context) =>
    context.json(await diagnose(context.env, context.req.param('domain'))),
  );

/** O token só entra. Nenhuma rota o devolve. */
export const cloudflareTokenRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .use(requireRole('owner'))
  .put('/', requireConfirmedIdentity, smallBody, async (context) => {
    const { token } = await readJson(context, cloudflareTokenRequestSchema);
    await connectToken(context.env, context.get('user'), token);
    return context.body(null, 204);
  })
  .delete('/', requireConfirmedIdentity, async (context) => {
    await deleteToken(context.env.DB, context.get('user'));
    return context.body(null, 204);
  });
