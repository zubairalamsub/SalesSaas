import { Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  tenant: { id: string; name: string; subdomain: string; shortCode: string } | null;
  user: { id: string; email: string; displayName: string | null; isPlatformAdmin: boolean; roles: string[] };
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly accessKey = 'sss.access';
  private readonly refreshKey = 'sss.refresh';
  private readonly userKey = 'sss.user';

  readonly accessToken = signal<string | null>(localStorage.getItem(this.accessKey));
  readonly user = signal<AuthResponse['user'] | null>(this.readUser());
  readonly tenant = signal<AuthResponse['tenant']>(null);
  readonly isAuthenticated = computed(() => !!this.accessToken());

  constructor(private http: HttpClient) {}

  login(email: string, password: string, subdomain?: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${environment.apiBaseUrl}/auth/login`, { email, password, subdomain })
      .pipe(tap(r => this.persist(r)));
  }

  registerTenant(body: { tenantName: string; subdomain: string; shortCode: string; email: string; password: string; displayName?: string }): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${environment.apiBaseUrl}/auth/register-tenant`, body)
      .pipe(tap(r => this.persist(r)));
  }

  logout(): void {
    localStorage.removeItem(this.accessKey);
    localStorage.removeItem(this.refreshKey);
    localStorage.removeItem(this.userKey);
    this.accessToken.set(null);
    this.user.set(null);
    this.tenant.set(null);
  }

  private persist(r: AuthResponse): void {
    localStorage.setItem(this.accessKey, r.accessToken);
    localStorage.setItem(this.refreshKey, r.refreshToken);
    localStorage.setItem(this.userKey, JSON.stringify(r.user));
    this.accessToken.set(r.accessToken);
    this.user.set(r.user);
    this.tenant.set(r.tenant);
  }

  private readUser(): AuthResponse['user'] | null {
    const raw = localStorage.getItem(this.userKey);
    return raw ? JSON.parse(raw) : null;
  }
}
