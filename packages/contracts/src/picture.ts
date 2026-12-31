import * as z from 'zod';

import './zod-config';

/** Lado da foto, em pontos. Ela é sempre um JPEG quadrado, recortado no navegador. */
export const PICTURE_SIDE = 512;
export const MAX_PICTURE_BYTES = 256 * 1024;

/** Cada foto nova tem um id novo: o endereço de uma foto sempre mostra a mesma imagem. */
export const pictureIdSchema = z.uuid({ version: 'v7' }).brand<'PictureId'>();
export type PictureId = z.infer<typeof pictureIdSchema>;

/** `PUT /api/account/picture` e `PUT /api/managed-mailboxes/:id/picture`. O corpo é o JPEG. */
export const pictureSavedSchema = z.strictObject({ picture: pictureIdSchema });
export type PictureSaved = z.infer<typeof pictureSavedSchema>;
