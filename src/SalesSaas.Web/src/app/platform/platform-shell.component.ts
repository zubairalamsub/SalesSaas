import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet, Router } from '@angular/router';
import { NgIf } from '@angular/common';
import { AuthService } from '../core/auth.service';
import { AuthzService } from '../core/authz.service';
import { IconComponent } from '../shared/icon.component';

@Component({
  selector: 'app-platform-shell',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, NgIf, IconComponent],
  template: `
    <div class="layout">
      <aside class="sidebar">
        <div class="brand">
          <div class="brand-mark"><app-icon name="shield" [size]="20"/></div>
          <div class="brand-text">
            <div class="brand-title">SalesSaas</div>
            <div class="brand-sub">Platform</div>
          </div>
        </div>

        <nav class="nav">
          <a routerLink="/platform/tenants" routerLinkActive="active">
            <app-icon name="box" [size]="16"/><span>Tenants</span>
          </a>
          <a routerLink="/platform/users" routerLinkActive="active">
            <app-icon name="shield" [size]="16"/><span>Users</span>
          </a>
          <a routerLink="/platform/permissions" routerLinkActive="active">
            <app-icon name="check" [size]="16"/><span>Permissions</span>
          </a>
          <a routerLink="/platform/settings" routerLinkActive="active">
            <app-icon name="settings" [size]="16"/><span>System settings</span>
          </a>
        </nav>

        <div class="sidebar-ft">
          <div class="user-chip" *ngIf="email() as e">
            <div class="avatar">{{ initials(e) }}</div>
            <div class="user-meta">
              <div class="user-name">{{ e }}</div>
              <div class="user-role">Platform admin</div>
            </div>
          </div>
          <button class="logout" (click)="signOut()">
            <app-icon name="x" [size]="14"/> Sign out
          </button>
        </div>
      </aside>

      <main class="content">
        <router-outlet/>
      </main>
    </div>
  `,
  styles: [`
    .layout { display: grid; grid-template-columns: 240px 1fr; min-height: 100vh; }
    .sidebar {
      background: linear-gradient(180deg, #0f172a 0%, #1e293b 100%);
      color: #cbd5e1;
      padding: 16px 12px;
      display: flex; flex-direction: column;
      gap: 18px;
      position: sticky; top: 0; height: 100vh;
      border-right: 1px solid rgba(255,255,255,0.06);
    }
    .brand { display: flex; gap: 10px; align-items: center; padding: 4px 8px; }
    .brand-mark {
      width: 36px; height: 36px; border-radius: 10px;
      background: linear-gradient(135deg, #6366f1, #3b82f6);
      color: white; display: grid; place-items: center;
      box-shadow: 0 4px 12px rgba(99,102,241,0.35);
    }
    .brand-title { font-weight: 700; color: white; font-size: 14px; }
    .brand-sub { color: #818cf8; font-size: 11px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }

    .nav { display: flex; flex-direction: column; gap: 2px; }
    .nav a {
      display: flex; align-items: center; gap: 10px;
      padding: 9px 10px;
      font-size: 13px; font-weight: 500;
      color: #94a3b8; text-decoration: none;
      border-radius: 8px;
      transition: all 140ms ease;
    }
    .nav a:hover { background: rgba(255,255,255,0.05); color: #e2e8f0; }
    .nav a.active { background: rgba(99,102,241,0.18); color: #c7d2fe; }

    .sidebar-ft { margin-top: auto; display: flex; flex-direction: column; gap: 8px; }
    .user-chip {
      display: flex; align-items: center; gap: 10px;
      background: rgba(255,255,255,0.04);
      border: 1px solid rgba(255,255,255,0.06);
      padding: 8px 10px; border-radius: 10px;
    }
    .avatar {
      width: 32px; height: 32px; border-radius: 50%;
      background: linear-gradient(135deg, #6366f1, #3b82f6);
      color: white; display: grid; place-items: center;
      font-weight: 600; font-size: 12px;
    }
    .user-meta { font-size: 12px; min-width: 0; }
    .user-name { color: #e2e8f0; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .user-role { color: #818cf8; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; }
    .logout {
      display: inline-flex; gap: 6px; align-items: center; justify-content: center;
      background: transparent; color: #94a3b8; border: 1px solid rgba(255,255,255,0.08);
      padding: 8px 12px; border-radius: 8px; cursor: pointer;
      font-size: 12px;
    }
    .logout:hover { background: rgba(255,255,255,0.04); color: #e2e8f0; }

    .content { padding: 28px 36px; background: var(--bg-base, #f8fafc); }
  `]
})
export class PlatformShellComponent {
  private auth = inject(AuthService);
  private authz = inject(AuthzService);
  private router = inject(Router);

  email = () => this.auth.user()?.email ?? '';

  initials(email: string): string {
    const parts = email.split('@')[0].split(/[._-]/);
    return (parts[0]?.[0] ?? 'A').toUpperCase() + (parts[1]?.[0] ?? '').toUpperCase();
  }

  signOut() {
    this.auth.logout();
    this.authz.clear();
    this.router.navigate(['/login']);
  }
}
