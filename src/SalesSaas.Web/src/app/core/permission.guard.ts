import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthzService } from './authz.service';
import { AuthService } from './auth.service';

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isAuthenticated()) {
    router.navigate(['/login']);
    return false;
  }
  return true;
};

export const permissionGuard: CanActivateFn = async (route) => {
  const required = route.data?.['permission'] as string | undefined;
  if (!required) return true;

  const authz = inject(AuthzService);
  const router = inject(Router);

  // Lazy-load permissions the first time an authenticated route is visited.
  if (!authz.isPlatformAdmin() && authz.permissions().size === 0) {
    try {
      await firstValueFrom(authz.loadMe());
    } catch {
      router.navigate(['/login']);
      return false;
    }
  }

  if (authz.has(required)) return true;
  router.navigate(['/forbidden']);
  return false;
};

export const platformAdminGuard: CanActivateFn = async () => {
  const authz = inject(AuthzService);
  const router = inject(Router);

  if (authz.permissions().size === 0 && !authz.isPlatformAdmin()) {
    try { await firstValueFrom(authz.loadMe()); } catch {
      router.navigate(['/login']);
      return false;
    }
  }

  if (authz.isPlatformAdmin()) return true;
  router.navigate(['/forbidden']);
  return false;
};
