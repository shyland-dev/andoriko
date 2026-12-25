import { pushDeviceRequestSchema, type PushState } from '@andoriko/contracts';
import { Hono } from 'hono';

import { readJson, smallBody } from '../../http/json';
import { requireUser, type UserEnv } from '../auth/require-user';
import { deleteDevice, findDevice, saveDevice } from './push.repository';

/** Notificações do aparelho desta sessão. Ninguém vê nem muda as de outro. */
export const pushRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .get('/', async (context) => {
    const { publicKey } = context.get('config').pushKey;
    const device = await findDevice(context.env.DB, context.get('session').id);
    return context.json({ publicKey, device } satisfies PushState);
  })
  .put('/', smallBody, async (context) => {
    const device = await readJson(context, pushDeviceRequestSchema);
    await saveDevice(context.env.DB, context.get('session').id, device);
    return context.body(null, 204);
  })
  .delete('/', async (context) => {
    await deleteDevice(context.env.DB, context.get('session').id);
    return context.body(null, 204);
  });
