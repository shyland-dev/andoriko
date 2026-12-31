import { HttpClient } from '@angular/common/http';
import { computed, DOCUMENT, inject, Injectable, InjectionToken, signal } from '@angular/core';
import {
  accountOpenedSchema,
  sessionStateSchema,
  userSchema,
  type AccountOpened,
  type PasskeySignIn,
  type PictureId,
  type Profile,
  type RecoveryRequest,
  type SessionState,
  type SetupRequest,
  type SignInRequest,
  type User,
} from '@andoriko/contracts';
import { firstValueFrom } from 'rxjs';

/** Abre um caminho recarregando a página, o que descarta tudo o que estava na memória. */
export const RELOAD_AT = new InjectionToken<(path: string) => void>('RELOAD_AT', {
  factory: () => {
    const { location } = inject(DOCUMENT);
    return (path) => {
      const { pathname, search, hash } = new URL(path, location.origin);
      if (pathname !== location.pathname || search !== location.search) {
        location.assign(path);
        return;
      }
      // Com `#`, `assign` para a mesma página só rolaria, sem recarregar.
      if (hash !== location.hash) location.hash = hash;
      location.reload();
    };
  },
});

@Injectable({ providedIn: 'root' })
export class Session {
  private readonly http = inject(HttpClient);
  private readonly state = signal<SessionState | undefined>(undefined);
  private loading: Promise<SessionState> | undefined;

  readonly user = computed(() => {
    const state = this.state();
    return state?.status === 'signed_in' ? state.user : undefined;
  });

  /** Lê o estado uma vez. Depois de uma falha, a próxima chamada tenta de novo. */
  load(): Promise<SessionState> {
    const current = this.state();
    if (current !== undefined) return Promise.resolve(current);
    this.loading ??= this.read().finally(() => {
      this.loading = undefined;
    });
    return this.loading;
  }

  /** Faz a próxima página ler o estado de novo. */
  forget(): void {
    this.state.set(undefined);
  }

  /** Cria a conta. O estado não muda aqui, para a tela mostrar a chave antes de seguir. */
  async setUp(request: SetupRequest): Promise<AccountOpened> {
    const body = await firstValueFrom(this.http.post<unknown>('/api/setup', request));
    return accountOpenedSchema.parse(body);
  }

  /** Recupera a conta. Como em `setUp`, a tela mostra a chave nova antes de seguir. */
  async recover(request: RecoveryRequest): Promise<AccountOpened> {
    const body = await firstValueFrom(this.http.post<unknown>('/api/recovery', request));
    return accountOpenedSchema.parse(body);
  }

  async signIn(request: SignInRequest): Promise<void> {
    this.update(await firstValueFrom(this.http.post<unknown>('/api/session', request)));
  }

  async signInWithPasskey(request: PasskeySignIn): Promise<void> {
    this.update(await firstValueFrom(this.http.post<unknown>('/api/session/passkey', request)));
  }

  async saveProfile(profile: Profile): Promise<User> {
    const body = await firstValueFrom(this.http.put<unknown>('/api/account/profile', profile));
    const user = userSchema.parse(body);
    this.state.set({ status: 'signed_in', user });
    return user;
  }

  /** Mostra a foto que a API acabou de gravar. */
  showPicture(picture: PictureId | null): void {
    const user = this.user();
    if (user !== undefined) this.state.set({ status: 'signed_in', user: { ...user, picture } });
  }

  /** Só encerra no servidor. Quem chama recarrega a página em seguida. */
  async signOut(): Promise<void> {
    await firstValueFrom(this.http.delete('/api/session'));
  }

  private async read(): Promise<SessionState> {
    return this.update(await firstValueFrom(this.http.get<unknown>('/api/session')));
  }

  private update(body: unknown): SessionState {
    const state = sessionStateSchema.parse(body);
    this.state.set(state);
    return state;
  }
}
