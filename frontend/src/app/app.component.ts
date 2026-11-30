import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { authGuard } from './core/auth/auth.guard';
import { SessionStoreService } from './core/auth/session-store.service';
import { LocalizationService } from './core/localization/localization.service';
import { SeoPage, SeoService } from './core/seo/seo.service';
import { LocalizedContentDirective } from './shared/localization/localized-content.directive';
import { environment } from '../environments/environment';

const DEFAULT_SEO: SeoPage = {
  title: 'Pro | Home services',
  description: 'Find trusted professionals for your home.',
  canonicalPath: '/'
};

@Component({
  selector: 'cvp-root',
  standalone: true,
  imports: [LocalizedContentDirective, RouterOutlet],
  template: `
    <div class="app-root" cvpLocalizedContent>
      @if (session.endNotice(); as notice) {
        <div class="session-notice">
          <div class="container">
            <p role="status">{{ notice === 'signedOut' ? 'Você saiu da sua conta.' : 'Sua sessão foi encerrada. Entre novamente para continuar.' }}</p>
            <button class="text-button" type="button" (click)="session.dismissNotice()">Fechar aviso</button>
          </div>
        </div>
      }
      <router-outlet />
    </div>
  `,
  styles: `
    .session-notice { background: var(--brand-50); border-bottom: 1px solid var(--brand-200); color: var(--brand-900); }
    .session-notice .container { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .25rem 1rem; padding-block: .45rem; }
    .session-notice p { margin: 0; }
    .session-notice button { min-height: 2.75rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AppComponent {
  protected readonly session = inject(SessionStoreService);
  private readonly localization = inject(LocalizationService);
  private readonly seo = inject(SeoService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private staticSeo: SeoPage = DEFAULT_SEO;

  constructor() {
    effect(() => {
      if (this.session.endNotice() !== 'expired') return;
      let route: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
      while (route) {
        if (route.routeConfig?.canActivate?.includes(authGuard)) {
          void this.router.navigate(['/entrar'], { queryParams: { returnUrl: this.router.url }, replaceUrl: true });
          return;
        }
        route = route.firstChild ?? null;
      }
    });
    effect(() => {
      this.localization.language();
      queueMicrotask(() => this.applyStaticRouteSeo());
    });
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => queueMicrotask(() => {
      this.applyStaticRouteSeo();
    }));
    this.applyStaticRouteSeo();
  }

  private applyStaticRouteSeo(): void {
    let route: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
    let seoData: Partial<SeoPage> = {};
    let routeTitle = DEFAULT_SEO.title;
    let noindex: boolean = environment.hostedDemo;
    while (route) {
      const data = route.data['seo'] as Partial<SeoPage> | undefined;
      if (data) seoData = { ...seoData, ...data };
      const title = route.routeConfig?.title;
      if (typeof title === 'string') routeTitle = title;
      noindex ||= data?.noindex === true;
      route = route.firstChild ?? null;
    }
    this.staticSeo = {
      ...DEFAULT_SEO,
      ...seoData,
      noindex,
      title: seoData.title ?? routeTitle,
      description: seoData.description ?? DEFAULT_SEO.description
    };
    this.seo.updateRoute(this.staticSeo);
  }
}
