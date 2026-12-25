import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  recoveryCodesSchema,
  recoveryKeySchema,
  securityStateSchema,
  totpEnrollmentSchema,
  type RecoveryEmailRequest,
  type SecurityState,
  type TotpEnrollment,
} from '@andoriko/contracts';
import { firstValueFrom, map, type Observable } from 'rxjs';

/** Segurança da própria conta. */
@Injectable({ providedIn: 'root' })
export class SecurityApi {
  private readonly http = inject(HttpClient);

  read(): Observable<SecurityState> {
    return this.http
      .get<unknown>('/api/account/security')
      .pipe(map((body) => securityStateSchema.parse(body)));
  }

  async beginTotp(): Promise<TotpEnrollment> {
    return totpEnrollmentSchema.parse(await this.post('totp'));
  }

  async confirmTotp(code: string): Promise<string[]> {
    return recoveryCodesSchema.parse(await this.post('totp/confirm', { code })).recoveryCodes;
  }

  async disableTotp(): Promise<void> {
    await firstValueFrom(this.http.delete('/api/account/totp'));
  }

  async renewRecoveryCodes(): Promise<string[]> {
    return recoveryCodesSchema.parse(await this.post('recovery-codes')).recoveryCodes;
  }

  async renewRecoveryKey(): Promise<string> {
    return recoveryKeySchema.parse(await this.post('recovery-key')).recoveryKey;
  }

  /** Manda o link de confirmação. O endereço só vale depois de aberto. */
  async requestRecoveryEmail(request: RecoveryEmailRequest): Promise<void> {
    await firstValueFrom(this.http.put('/api/account/recovery-email', request));
  }

  async removeRecoveryEmail(): Promise<void> {
    await firstValueFrom(this.http.delete('/api/account/recovery-email'));
  }

  private post(path: string, body: object | null = null): Promise<unknown> {
    return firstValueFrom(this.http.post<unknown>(`/api/account/${path}`, body));
  }
}
