import { HttpBackend, HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, Injector, inject } from '@angular/core';
import { Observable, catchError, defer, finalize, map, shareReplay, switchMap, tap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiClientError, ApiEnvelope, AuthSession } from '../models';
import { SessionStoreService } from './session-store.service';

@Injectable({ providedIn: 'root' })
export class SessionRefreshService {
  private readonly session = inject(SessionStoreService);
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly injector = inject(Injector);
  private pending: Observable<string> | null = null;

  refresh(): Observable<string> {
    if (this.pending) return this.pending;
    const revision = this.session.revision;
    const source = environment.useMockApi
      ? defer(() => import('../testing/mock-api.service')).pipe(
        switchMap(({ MockApiService }) => this.injector.get(MockApiService).request<AuthSession>('POST', 'auth/refresh', {}))
      )
      : this.http.post<ApiEnvelope<AuthSession>>(`${environment.apiUrl}/auth/refresh`, {}, { withCredentials: true });
    this.pending = source.pipe(
      map((response) => response.data),
      tap((response) => {
        if (this.session.revision !== revision) throw new Error('A sessão mudou durante a renovação.');
        const current = this.session.user();
        const name = response.user.name || current?.name || '';
        const user = { ...current, ...response.user, initials: response.user.initials || current?.initials || name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join(''), city: response.user.city || current?.city || '' };
        this.session.save(user, response.accessToken, response.sessionExpiresAt);
      }),
      map((response) => response.accessToken),
      catchError((error: unknown) => {
        if ((error instanceof HttpErrorResponse || error instanceof ApiClientError) && error.status === 401 && this.session.revision === revision) {
          this.session.end('expired');
        }
        return throwError(() => error);
      }),
      finalize(() => this.pending = null),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    return this.pending;
  }
}
