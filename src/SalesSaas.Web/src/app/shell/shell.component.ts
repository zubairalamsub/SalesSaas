import { Component, OnInit, inject } from '@angular/core';
import { RouterLink, RouterOutlet, Router, RouterLinkActive } from '@angular/router';
import { NgFor, NgIf } from '@angular/common';
import { AuthzService, MenuNode } from '../core/authz.service';
import { AuthService } from '../core/auth.service';
import { IconComponent } from '../shared/icon.component';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NgFor, NgIf, IconComponent],
  template: `
    <div class="layout">
      <aside class="sidebar">
        <div class="brand">
          <div class="brand-mark">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path d="M4 6h16M4 12h16M4 18h10" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
            </svg>
          </div>
          <div>
            <div class="brand-name">SalesSaas</div>
            <div class="brand-tenant" *ngIf="auth.tenant()">{{ auth.tenant()?.name }}</div>
          </div>
        </div>

        <nav>
          <ng-container *ngFor="let item of authz.menu()">
            <a *ngIf="!item.children.length && item.route"
               [routerLink]="item.route"
               routerLinkActive="active"
               class="nav-item">
              <app-icon [name]="iconFor(item)" [size]="18"/>
              <span>{{ item.displayName }}</span>
            </a>
            <div *ngIf="item.children.length" class="nav-group">
              <div class="nav-group-title">
                <app-icon [name]="iconFor(item)" [size]="16"/>
                <span>{{ item.displayName }}</span>
              </div>
              <a *ngFor="let child of item.children"
                 [routerLink]="child.route"
                 routerLinkActive="active"
                 class="nav-item nav-child">
                <span>{{ child.displayName }}</span>
              </a>
            </div>
          </ng-container>
        </nav>

        <div class="sidebar-footer">
          <div class="user-chip">
            <div class="avatar">{{ initial() }}</div>
            <div class="user-info">
              <div class="user-name">{{ auth.user()?.displayName || auth.user()?.email }}</div>
              <div class="user-roles">{{ auth.user()?.roles?.[0] || 'member' }}</div>
            </div>
            <button class="icon-btn" (click)="logout()" title="Sign out">
              <app-icon name="log-out" [size]="16"/>
            </button>
          </div>
        </div>
      </aside>

      <main class="main">
        <header class="topbar">
          <div class="topbar-left">
            <div class="search-wrap">
              <app-icon name="search" [size]="16"/>
              <input placeholder="Search products, orders, customers…"/>
              <kbd>⌘K</kbd>
            </div>
          </div>
          <div class="topbar-right">
            <span class="tenant-badge" *ngIf="auth.tenant()">{{ auth.tenant()?.shortCode }}</span>
            <span class="user-email">{{ auth.user()?.email }}</span>
          </div>
        </header>
        <section class="content">
          <router-outlet/>
        </section>
      </main>
    </div>
  `,
  styles: [`
    :host { display: block; height: 100vh; overflow: hidden; }

    .layout {
      display: grid;
      grid-template-columns: 260px 1fr;
      height: 100%;
    }

    /* Sidebar */
    .sidebar {
      background: linear-gradient(180deg, #0f172a 0%, #020617 100%);
      color: #cbd5e1;
      display: flex;
      flex-direction: column;
      padding: 20px 14px;
      overflow: hidden;
    }
    .brand {
      display: flex; align-items: center; gap: 10px;
      padding: 0 6px 20px;
      border-bottom: 1px solid rgba(255,255,255,0.05);
      margin-bottom: 16px;
    }
    .brand-mark {
      width: 36px; height: 36px; border-radius: 10px;
      background: linear-gradient(135deg, #3b82f6, #6366f1);
      color: white; display: grid; place-items: center;
      box-shadow: 0 4px 12px rgba(59, 130, 246, 0.3);
    }
    .brand-name { font-weight: 700; font-size: 15px; color: white; letter-spacing: -0.01em; }
    .brand-tenant { font-size: 11px; color: #64748b; margin-top: 2px; }

    nav {
      flex: 1;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding-right: 4px;
    }
    nav::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.08); }

    .nav-item {
      display: flex; align-items: center; gap: 10px;
      color: #94a3b8;
      padding: 9px 12px; border-radius: 8px;
      font-size: 13.5px; font-weight: 500;
      transition: all 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .nav-item:hover { background: rgba(255,255,255,0.04); color: #e2e8f0; }
    .nav-item.active {
      background: linear-gradient(180deg, rgba(59,130,246,0.18), rgba(59,130,246,0.08));
      color: #e0f2fe;
      box-shadow: inset 0 0 0 1px rgba(59,130,246,0.2);
    }
    .nav-item.active::before {
      content: ''; width: 3px; height: 16px;
      background: linear-gradient(180deg, #3b82f6, #6366f1);
      border-radius: 2px; margin-right: -4px;
    }
    .nav-group { margin: 8px 0; }
    .nav-group-title {
      display: flex; align-items: center; gap: 10px;
      font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em;
      color: #475569; padding: 8px 12px 4px; font-weight: 600;
    }
    .nav-child { padding-left: 40px; font-size: 13px; }

    .sidebar-footer { border-top: 1px solid rgba(255,255,255,0.05); padding-top: 12px; }
    .user-chip {
      display: flex; align-items: center; gap: 10px;
      padding: 8px; border-radius: 10px;
      background: rgba(255,255,255,0.03);
    }
    .avatar {
      width: 34px; height: 34px; border-radius: 50%;
      background: linear-gradient(135deg, #8b5cf6, #3b82f6);
      color: white; display: grid; place-items: center;
      font-weight: 600; font-size: 13px;
    }
    .user-info { flex: 1; min-width: 0; }
    .user-name { font-size: 13px; color: #e2e8f0; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .user-roles { font-size: 11px; color: #64748b; text-transform: capitalize; }
    .icon-btn {
      background: transparent; border: 0; color: #64748b;
      padding: 6px; border-radius: 6px; cursor: pointer;
      display: grid; place-items: center;
    }
    .icon-btn:hover { background: rgba(255,255,255,0.06); color: #ef4444; transform: none; box-shadow: none; }

    /* Main */
    .main {
      display: grid;
      grid-template-rows: 60px 1fr;
      overflow: hidden;
      background: var(--bg-app);
    }
    .topbar {
      background: rgba(255,255,255,0.7);
      backdrop-filter: saturate(180%) blur(8px);
      -webkit-backdrop-filter: saturate(180%) blur(8px);
      border-bottom: 1px solid var(--border);
      display: flex; align-items: center;
      padding: 0 24px;
      gap: 16px;
    }
    .topbar-left { flex: 1; max-width: 480px; }
    .search-wrap {
      position: relative;
      display: flex; align-items: center;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--r-md);
      padding: 0 12px;
      transition: all 160ms var(--ease);
    }
    .search-wrap:focus-within { border-color: var(--brand-500); box-shadow: var(--shadow-glow); }
    .search-wrap app-icon { color: var(--text-subtle); }
    .search-wrap input {
      border: 0; background: transparent; padding: 8px 10px;
      font-size: 13px; flex: 1;
    }
    .search-wrap input:focus { box-shadow: none; }
    kbd {
      font-family: var(--font-mono); font-size: 11px;
      background: var(--gray-100); color: var(--text-muted);
      padding: 2px 6px; border-radius: 4px;
      border: 1px solid var(--border);
    }
    .topbar-right {
      display: flex; align-items: center; gap: 14px;
      margin-left: auto;
    }
    .tenant-badge {
      font-family: var(--font-mono); font-size: 11px;
      background: var(--brand-50); color: var(--brand-700);
      padding: 3px 8px; border-radius: var(--r-sm);
      font-weight: 600;
    }
    .user-email { font-size: 13px; color: var(--text-muted); }

    .content { padding: 32px; overflow: auto; }
    @media (max-width: 900px) {
      .layout { grid-template-columns: 72px 1fr; }
      .brand-name, .brand-tenant, .user-info, .nav-item span, .nav-group-title span { display: none; }
      .nav-item, .nav-group-title { justify-content: center; padding: 10px; }
      .nav-child { padding-left: 10px; }
    }
  `]
})
export class ShellComponent implements OnInit {
  readonly authz = inject(AuthzService);
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  ngOnInit(): void {
    this.authz.loadMe().subscribe({
      next: () => this.authz.loadMenu().subscribe()
    });
  }

  logout(): void {
    this.auth.logout();
    this.authz.clear();
    this.router.navigate(['/login']);
  }

  initial(): string {
    const u = this.auth.user();
    const src = u?.displayName || u?.email || '?';
    return src.charAt(0).toUpperCase();
  }

  iconFor(item: MenuNode): string {
    const c = item.code;
    if (c === 'dashboard') return 'home';
    if (c === 'sales' || c === 'sales.orders') return 'shopping-cart';
    if (c === 'inventory' || c === 'inventory.stock') return 'box';
    if (c === 'procurement') return 'truck';
    if (c === 'catalog' || c === 'catalog.products') return 'tag';
    if (c === 'admin') return 'shield';
    if (c === 'admin.users') return 'users';
    if (c === 'admin.roles') return 'key';
    if (c === 'admin.settings') return 'settings';
    if (c === 'admin.audit') return 'list';
    if (c.startsWith('sales.customers')) return 'user';
    if (c === 'sales.invoices') return 'credit-card';
    if (c === 'sales.pos') return 'credit-card';
    if (c === 'inventory.warehouses') return 'package';
    return item.icon || 'box';
  }
}
