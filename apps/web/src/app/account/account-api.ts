import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  sessionListSchema,
  type ActiveSession,
  type IdentityConfirmation,
  type PasskeySignIn,
  type PasswordChange,
} from '@andoriko/contracts';
import { firstValueFrom, map, type Observable } from 'rxjs';

/** Senha, sessões e confirmação de identidade da própria conta. */
@Injectable({ providedIn: 'root' })
export class AccountApi {
  private readonly http = inject(HttpClient);

  async changePassword(request: PasswordChange): Promise<void> {
    await firstValueFrom(this.http.put('/api/account/password', request));
  }

  sessions(): Observable<ActiveSession[]> {
    return this.http
      .get<unknown>('/api/account/sessions')
      .pipe(map((body) => sessionListSchema.parse(body).sessions));
  }

  async endSession(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/account/sessions/${encodeURIComponent(id)}`));
  }

  async endOtherSessions(): Promise<void> {
    await firstValueFrom(this.http.delete('/api/account/sessions'));
  }

  async confirm(request: IdentityConfirmation): Promise<void> {
    await firstValueFrom(this.http.post('/api/account/confirmation', request));
  }

  async confirmWithPasskey(request: PasskeySignIn): Promise<void> {
    await firstValueFrom(this.http.post('/api/account/confirmation/passkey', request));
  }
}
