import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { UserRole } from '../models';

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.authenticated()) return true;
  if (auth.user()) return router.createUrlTree(['/verificar-email']);
  return router.createUrlTree(['/entrar'], { queryParams: { returnUrl: state.url } });
};

export function roleGuard(...roles: UserRole[]): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    const user = auth.user();
    if (!user) return inject(Router).createUrlTree(['/entrar']);
    return roles.includes(user.role) ? true : inject(Router).createUrlTree([auth.homeFor(user)]);
  };
}
