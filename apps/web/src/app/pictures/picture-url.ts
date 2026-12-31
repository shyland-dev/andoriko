import type { PictureId } from '@andoriko/contracts';

export const pictureUrl = (id: PictureId | null | undefined): string | undefined =>
  id == null ? undefined : `/api/pictures/${id}`;
