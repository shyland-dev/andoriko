import {
  MAX_PICTURE_BYTES,
  PICTURE_SIDE,
  pictureIdSchema,
  type PictureId,
} from '@andoriko/contracts';
import { cleanJpeg } from '@andoriko/core';
import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';

import { HttpError } from '../../http/errors';
import { newId } from '../../ids';
import type { UserEnv } from '../auth/require-user';
import { PICTURE_PREFIX } from './pictures.repository';

export const pictureKeyOf = (id: PictureId) => `${PICTURE_PREFIX}${id}`;

export const pictureBody = bodyLimit({
  maxSize: MAX_PICTURE_BYTES,
  onError: () => {
    throw new HttpError(413, 'picture_too_large', 'Foto grande demais');
  },
});

/**
 * Guarda a foto do corpo sem nenhum metadado, mesmo que o navegador tenha enviado algum, e a liga a
 * alguém com `save`. Se isso não acontece, o arquivo não fica.
 */
export async function receivePicture(
  context: Context<UserEnv>,
  save: (id: PictureId) => Promise<boolean>,
): Promise<PictureId> {
  const image = cleanJpeg(new Uint8Array(await context.req.arrayBuffer()), PICTURE_SIDE);
  if (image === undefined) throw new HttpError(400, 'invalid_picture', 'Foto inválida');
  const id = pictureIdSchema.parse(newId());
  const key = pictureKeyOf(id);
  await context.env.RAW.put(key, image);
  let isSaved = false;
  try {
    isSaved = await save(id);
  } finally {
    if (!isSaved) await context.env.RAW.delete(key);
  }
  if (!isSaved) throw new HttpError(404, 'not_found', 'Conta ou caixa não encontrada');
  return id;
}
