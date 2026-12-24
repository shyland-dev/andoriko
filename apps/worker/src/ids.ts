import { createUuidV7 } from '@andoriko/core';

export function newId(): string {
  return createUuidV7(Date.now(), crypto.getRandomValues(new Uint8Array(10)));
}
