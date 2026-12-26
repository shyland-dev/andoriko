import {
  cloudflareTokenRequestSchema,
  domainNameSchema,
  receivingRequestSchema,
  routeRequestSchema,
  subaddressingRequestSchema,
} from '@andoriko/contracts';
import { Hono } from 'hono';

import { HttpError } from '../../http/errors';
import { readJson, smallBody } from '../../http/json';
import {
  requireConfirmedIdentity,
  requireRole,
  requireUser,
  type UserEnv,
} from '../auth/require-user';
import { changeSubaddressing, routeToAndoriko } from './change-routes';
import { deleteToken } from './domains.repository';
import {
  connectReceiving,
  connectToken,
  diagnose,
  listDomains,
  previewReceiving,
} from './domains.service';

/** Domínios no Cloudflare, só para o dono. As leituras não mudam nada lá. */
export const domainRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .use(requireRole('owner'))
  .get('/', async (context) => context.json(await listDomains(context.env)))
  .get('/:domain', async (context) =>
    context.json(await diagnose(context.env, context.req.param('domain'))),
  )
  .get('/:domain/receiving', async (context) => {
    const domain = context.req.param('domain');
    const host = domainNameSchema.safeParse(context.req.query('host') ?? domain);
    if (!host.success) throw new HttpError(400, 'invalid_request', 'Dados inválidos');
    return context.json(await previewReceiving(context.env, domain, host.data));
  })
  .post('/:domain/receiving', requireConfirmedIdentity, smallBody, async (context) => {
    const request = await readJson(context, receivingRequestSchema);
    const domain = context.req.param('domain');
    await connectReceiving(context.env, context.get('user'), domain, request);
    return context.body(null, 204);
  })
  .post('/:domain/route', requireConfirmedIdentity, smallBody, async (context) => {
    const request = await readJson(context, routeRequestSchema);
    const domain = context.req.param('domain');
    await routeToAndoriko(context.env, context.get('user'), domain, request);
    return context.body(null, 204);
  })
  .put('/:domain/subaddressing', requireConfirmedIdentity, smallBody, async (context) => {
    const { isOn } = await readJson(context, subaddressingRequestSchema);
    const domain = context.req.param('domain');
    await changeSubaddressing(context.env, context.get('user'), domain, isOn);
    return context.body(null, 204);
  });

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
