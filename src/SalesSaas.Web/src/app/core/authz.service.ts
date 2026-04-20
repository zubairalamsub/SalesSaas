import { Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';

export interface MenuNode {
  id: string;
  code: string;
  displayName: string;
  route: string | null;
  icon: string | null;
  badgeProviderKey: string | null;
  sortOrder: number;
  children: MenuNode[];
}

export interface MeDto {
  userId: string;
  email: string;
  tenantId: string | null;
  permissionHash: string;
  permissions: string[];
  isPlatformAdmin: boolean;
}

@Injectable({ providedIn: 'root' })
export class AuthzService {
  readonly permissions = signal<Set<string>>(new Set());
  readonly menu = signal<MenuNode[]>([]);
  readonly isPlatformAdmin = signal<boolean>(false);
  readonly permissionHash = signal<string>('');

  constructor(private http: HttpClient) {}

  has(code: string): boolean {
    return this.isPlatformAdmin() || this.permissions().has(code);
  }

  hasAny(...codes: string[]): boolean {
    return codes.some(c => this.has(c));
  }

  loadMe(): Observable<MeDto> {
    return this.http.get<MeDto>(`${environment.apiBaseUrl}/me`).pipe(
      tap(me => {
        this.permissions.set(new Set(me.permissions));
        this.permissionHash.set(me.permissionHash);
        this.isPlatformAdmin.set(me.isPlatformAdmin);
      })
    );
  }

  loadMenu(): Observable<MenuNode[]> {
    return this.http.get<MenuNode[]>(`${environment.apiBaseUrl}/me/menu`).pipe(
      tap(menu => this.menu.set(menu))
    );
  }

  clear(): void {
    this.permissions.set(new Set());
    this.menu.set([]);
    this.isPlatformAdmin.set(false);
    this.permissionHash.set('');
  }
}
