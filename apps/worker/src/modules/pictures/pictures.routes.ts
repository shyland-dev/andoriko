import { pictureIdSchema, type PictureSaved } from '@andoriko/contracts';
import { Hono } from 'hono';

import { HttpError } from '../../http/errors';
import { requireUser, type UserEnv } from '../auth/require-user';
import { changeUserPicture } from './pictures.repository';
import { pictureBody, pictureKeyOf, receivePicture } from './pictures.service';

const DAY_IN_SECONDS = 24 * 60 * 60;

/** Qualquer pessoa da instalação abre a foto de outra: é o que aparece nas conversas. */
export const pictureRoutes = new Hono<UserEnv>().use(requireUser).get('/:id', async (context) => {
  const id = pictureIdSchema.safeParse(context.req.param('id'));
  const picture = id.success ? await context.env.RAW.get(pictureKeyOf(id.data)) : null;
  if (picture === null) throw new HttpError(404, 'not_found', 'Foto não encontrada');
  return context.body(picture.body, 200, {
    'Content-Type': 'image/jpeg',
    'Content-Length': picture.size.toString(),
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'X-Content-Type-Options': 'nosniff',
    // Só no navegador de quem entrou. O endereço nunca muda de imagem.
    'Cache-Control': `private, max-age=${(7 * DAY_IN_SECONDS).toString()}, immutable`,
  });
});

/** A foto da própria pessoa. Como o nome, não muda o acesso. */
export const accountPictureRoutes = new Hono<UserEnv>()
  .use(requireUser)
  .put('/', pictureBody, async (context) => {
    const { id } = context.get('user');
    const picture = await receivePicture(context, (next) =>
      changeUserPicture(context.env.DB, id, next),
    );
    return context.json({ picture } satisfies PictureSaved);
  })
  .delete('/', async (context) => {
    await changeUserPicture(context.env.DB, context.get('user').id, null);
    return context.body(null, 204);
  });
