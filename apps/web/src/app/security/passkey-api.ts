import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  passkeyListSchema,
  type Passkey,
  type PasskeyRegistration,
  type PasskeySignIn,
} from '@andoriko/contracts';
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { firstValueFrom, map, type Observable } from 'rxjs';

import { PasskeyDevice } from './passkey-device';

@Injectable({ providedIn: 'root' })
export class PasskeyApi {
  private readonly http = inject(HttpClient);
  private readonly device = inject(PasskeyDevice);

  list(): Observable<Passkey[]> {
    return this.http
      .get<unknown>('/api/account/passkeys')
      .pipe(map((body) => passkeyListSchema.parse(body).passkeys));
  }

  async add(name: string): Promise<void> {
    const options = await firstValueFrom(
      this.http.post<PublicKeyCredentialCreationOptionsJSON>('/api/account/passkeys/options', null),
    );
    const credential = await this.device.create(options);
    const request = { name, credential } satisfies PasskeyRegistration;
    await firstValueFrom(this.http.post('/api/account/passkeys', request));
  }

  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/account/passkeys/${encodeURIComponent(id)}`));
  }

  /** Pede ao dispositivo uma resposta para entrar. Quem chama envia para a sessão. */
  prepareSignIn(): Promise<PasskeySignIn> {
    return this.prepare('/api/session/passkey/options');
  }

  /** O mesmo, para confirmar a identidade de quem já entrou. */
  prepareConfirmation(): Promise<PasskeySignIn> {
    return this.prepare('/api/account/confirmation/passkey/options');
  }

  private async prepare(path: string): Promise<PasskeySignIn> {
    const options = await firstValueFrom(
      this.http.post<PublicKeyCredentialRequestOptionsJSON>(path, null),
    );
    return { credential: await this.device.use(options) };
  }
}
