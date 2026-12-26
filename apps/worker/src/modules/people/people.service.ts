import type { Env } from '../../env';
import { removeDraftFiles } from '../drafts/draft-files';
import { deletePerson, listExpiredPeople } from './people.repository';

/** Apaga de vez quem passou do prazo. Arquivos enviados por link seguem a validade deles. */
export async function removeExpiredPeople(env: Env, now: number): Promise<void> {
  for (const person of await listExpiredPeople(env.DB, now)) {
    if (!(await deletePerson(env.DB, person, now))) continue;
    await Promise.all(person.draftIds.map((id) => removeDraftFiles(env.RAW, id)));
  }
}
