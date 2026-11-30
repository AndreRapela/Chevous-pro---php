import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { DestroyRef, Injectable, NgZone, PLATFORM_ID, inject, signal } from '@angular/core';
import { User, UserRole } from '../models';
import { environment } from '../../../environments/environment';

const LEGACY_ACCESS_TOKEN_KEY = 'cvp_access_token';
const LEGACY_REFRESH_TOKEN_KEY = 'cvp_refresh_token';
const LEGACY_USER_KEY = 'cvp_user';
const SESSION_HINT_KEY = 'cvp_has_session';
const ROLES: readonly UserRole[] = ['customer', 'provider', 'admin'];

@Injectable({ providedIn: 'root' })
export class SessionStoreService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly browser = isPlatformBrowser(this.platformId) ? inject(DOCUMENT).defaultView : null;
  private readonly zone = inject(NgZone);
  private readonly currentUser = signal<User | null>(null);
  private readonly notice = signal<'expired' | 'signedOut' | null>(null);
  private accessTokenValue: string | null = null;
  private expiresAt = 0;
  private expiryTimer?: number;
  private revisionValue = 0;
  readonly user = this.currentUser.asReadonly();
  readonly endNotice = this.notice.asReadonly();

  constructor() {
    // Remove dados deixados por versões antigas. Tokens nunca devem persistir no
    // armazenamento do navegador; a renovação fica restrita ao cookie HttpOnly.
    this.removeLegacyStorage(this.sessionStorage);
    this.removeLegacyStorage(this.localStorage);
    this.zone.runOutsideAngular(() => {
      this.browser?.addEventListener('storage', this.onStorage);
      this.browser?.document.addEventListener('visibilitychange', this.checkExpiry);
    });
    inject(DestroyRef).onDestroy(() => {
      this.stopExpiryTimer();
      this.browser?.removeEventListener('storage', this.onStorage);
      this.browser?.document.removeEventListener('visibilitychange', this.checkExpiry);
    });
  }

  get accessToken(): string | null {
    return this.accessTokenValue;
  }

  get revision(): number { return this.revisionValue; }

  get hasSessionHint(): boolean {
    return this.readStorage(this.sessionStorage, SESSION_HINT_KEY) === '1' || this.readStorage(this.localStorage, SESSION_HINT_KEY) === '1';
  }

  save(user: User, accessToken: string, sessionExpiresAt?: string): void {
    if (!accessToken || !this.isUser(user)) {
      this.clear();
      throw new Error('Sessão inválida recebida do servidor.');
    }

    this.removeStorage(this.sessionStorage, SESSION_HINT_KEY);
    // O indicador permite recuperar o cookie HttpOnly e não contém credencial.
    this.writeStorage(this.localStorage, SESSION_HINT_KEY, '1');
    this.revisionValue++;
    this.accessTokenValue = accessToken;
    this.currentUser.set(user);
    this.notice.set(null);
    this.expiresAt = Date.parse(sessionExpiresAt ?? '') || 0;
    this.stopExpiryTimer();
    if (this.browser && this.expiresAt) {
      this.zone.runOutsideAngular(() => {
        this.expiryTimer = this.browser?.setTimeout(this.checkExpiry, Math.max(0, this.expiresAt - Date.now()));
      });
    }
  }

  updateUser(user: User): void {
    if (!this.isUser(user) || !this.accessToken) {
      this.clear();
      return;
    }
    this.currentUser.set(user);
  }

  end(reason: 'expired' | 'signedOut'): void {
    this.clear();
    this.notice.set(reason);
  }

  dismissNotice(): void { this.notice.set(null); }

  clear(): void {
    this.revisionValue++;
    this.stopExpiryTimer();
    this.expiresAt = 0;
    this.accessTokenValue = null;
    this.removeStorage(this.sessionStorage, SESSION_HINT_KEY);
    this.removeStorage(this.localStorage, SESSION_HINT_KEY);
    this.removeLegacyStorage(this.sessionStorage);
    this.removeLegacyStorage(this.localStorage);
    this.currentUser.set(null);
  }

  private readonly checkExpiry = (): void => {
    if (this.expiresAt && Date.now() >= this.expiresAt) this.zone.run(() => this.end('expired'));
  };

  private readonly onStorage = (event: StorageEvent): void => {
    if (event.key === SESSION_HINT_KEY && event.newValue === null && this.accessTokenValue && !this.hasSessionHint) {
      this.zone.run(() => this.end('expired'));
    }
  };

  private stopExpiryTimer(): void {
    if (this.expiryTimer !== undefined) this.browser?.clearTimeout(this.expiryTimer);
    this.expiryTimer = undefined;
  }
  isAllowedRole(value: unknown): value is UserRole {
    return typeof value === 'string' && ROLES.includes(value as UserRole);
  }

  private isUser(value: unknown): value is User {
    if (!value || typeof value !== 'object') return false;
    const user = value as Partial<User>;
    return typeof user.id === 'string' && typeof user.name === 'string' &&
      typeof user.email === 'string' && this.isAllowedRole(user.role);
  }

  private get sessionStorage(): Storage | null {
    return this.browserStorage('sessionStorage');
  }

  private get localStorage(): Storage | null {
    return this.browserStorage('localStorage');
  }

  private browserStorage(kind: 'sessionStorage' | 'localStorage'): Storage | null {
    if (environment.useMockApi) return null;
    try { return this.browser?.[kind] ?? null; } catch { return null; }
  }

  private removeLegacyStorage(storage: Storage | null): void {
    this.removeStorage(storage, LEGACY_USER_KEY);
    this.removeStorage(storage, LEGACY_ACCESS_TOKEN_KEY);
    this.removeStorage(storage, LEGACY_REFRESH_TOKEN_KEY);
  }

  private readStorage(storage: Storage | null, key: string): string | null {
    if (!storage) return null;
    try { return storage.getItem(key); } catch { return null; }
  }

  private writeStorage(storage: Storage | null, key: string, value: string): void {
    if (!storage) return;
    try { storage.setItem(key, value); } catch { /* storage indisponível */ }
  }

  private removeStorage(storage: Storage | null, key: string): void {
    if (!storage) return;
    try { storage.removeItem(key); } catch { /* storage indisponível */ }
  }
}
