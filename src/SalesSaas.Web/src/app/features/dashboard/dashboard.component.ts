import { Component, inject } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { AuthzService } from '../../core/authz.service';
import { IconComponent } from '../../shared/icon.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [NgFor, NgIf, RouterLink, IconComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Welcome back, {{ firstName() }} 👋</h1>
        <p class="muted">Here's what's happening in your workspace today.</p>
      </div>
      <div class="hd-actions">
        <button class="btn-secondary" (click)="goToReports()"><app-icon name="bar-chart" [size]="16"/> View reports</button>
        <button class="btn-primary" (click)="newOrder()"><app-icon name="plus" [size]="16"/> New order</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi">
        <div class="kpi-hd">
          <span class="kpi-label">Sales today</span>
          <div class="kpi-icon success"><app-icon name="shopping-cart" [size]="16"/></div>
        </div>
        <div class="kpi-value">$12,840</div>
        <div class="kpi-delta success">+12.4% vs yesterday</div>
      </div>
      <div class="kpi">
        <div class="kpi-hd">
          <span class="kpi-label">Orders this week</span>
          <div class="kpi-icon brand"><app-icon name="list" [size]="16"/></div>
        </div>
        <div class="kpi-value">248</div>
        <div class="kpi-delta muted">Avg 35 / day</div>
      </div>
      <div class="kpi">
        <div class="kpi-hd">
          <span class="kpi-label">Low stock items</span>
          <div class="kpi-icon warn"><app-icon name="box" [size]="16"/></div>
        </div>
        <div class="kpi-value">6</div>
        <div class="kpi-delta warn">Needs attention</div>
      </div>
      <div class="kpi">
        <div class="kpi-hd">
          <span class="kpi-label">Overdue invoices</span>
          <div class="kpi-icon danger"><app-icon name="credit-card" [size]="16"/></div>
        </div>
        <div class="kpi-value">$1,240</div>
        <div class="kpi-delta danger">3 customers</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-hd">
          <h2>Your profile</h2>
          <span class="badge neutral">{{ auth.user()?.roles?.[0] || 'member' }}</span>
        </div>
        <dl class="def-list">
          <div><dt>Email</dt><dd>{{ auth.user()?.email }}</dd></div>
          <div><dt>Tenant</dt><dd>{{ auth.tenant()?.name || '—' }}</dd></div>
          <div><dt>Tenant code</dt><dd><span class="chip">{{ auth.tenant()?.shortCode }}</span></dd></div>
          <div><dt>Permissions</dt><dd>{{ authz.permissions().size }} granted</dd></div>
        </dl>
      </div>

      <div class="card">
        <div class="card-hd">
          <h2>Quick actions</h2>
        </div>
        <div class="quick-actions">
          <a class="qa" routerLink="/sales/orders" *ngIf="authz.has('sales.orders.view')">
            <div class="qa-icon brand"><app-icon name="shopping-cart" [size]="18"/></div>
            <div>
              <div class="qa-title">Sales orders</div>
              <div class="qa-sub">View &amp; manage</div>
            </div>
            <app-icon name="chevron-right" [size]="16"/>
          </a>
          <a class="qa" routerLink="/catalog/products" *ngIf="authz.has('catalog.products.view')">
            <div class="qa-icon accent"><app-icon name="tag" [size]="18"/></div>
            <div>
              <div class="qa-title">Products</div>
              <div class="qa-sub">Catalog &amp; pricing</div>
            </div>
            <app-icon name="chevron-right" [size]="16"/>
          </a>
          <a class="qa" routerLink="/inventory/stock" *ngIf="authz.has('inventory.stock.view')">
            <div class="qa-icon warn"><app-icon name="box" [size]="18"/></div>
            <div>
              <div class="qa-title">Stock levels</div>
              <div class="qa-sub">On-hand by warehouse</div>
            </div>
            <app-icon name="chevron-right" [size]="16"/>
          </a>
          <a class="qa" routerLink="/admin/roles" *ngIf="authz.has('admin.roles.view')">
            <div class="qa-icon danger"><app-icon name="key" [size]="18"/></div>
            <div>
              <div class="qa-title">Roles</div>
              <div class="qa-sub">Permissions &amp; access</div>
            </div>
            <app-icon name="chevron-right" [size]="16"/>
          </a>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .page-hd {
      display: flex; justify-content: space-between; align-items: flex-end;
      margin-bottom: 24px; gap: 16px; flex-wrap: wrap;
    }
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }
    .hd-actions { display: flex; gap: 8px; }

    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .kpi { background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--r-md); padding: 20px; box-shadow: var(--shadow-xs); transition: all 200ms var(--ease); }
    .kpi:hover { box-shadow: var(--shadow-md); transform: translateY(-1px); }
    .kpi-hd { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    .kpi-label { color: var(--text-muted); font-size: 12px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.03em; }
    .kpi-icon { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; }
    .kpi-icon.brand   { background: var(--brand-50);   color: var(--brand-600); }
    .kpi-icon.success { background: var(--success-50); color: var(--success-600); }
    .kpi-icon.warn    { background: var(--warn-50);    color: var(--warn-600); }
    .kpi-icon.danger  { background: var(--danger-50);  color: var(--danger-600); }
    .kpi-value { font-size: 28px; font-weight: 700; letter-spacing: -0.02em; }
    .kpi-delta { font-size: 12px; margin-top: 4px; font-weight: 500; }
    .kpi-delta.success { color: var(--success-600); }
    .kpi-delta.warn    { color: var(--warn-600); }
    .kpi-delta.danger  { color: var(--danger-600); }
    .kpi-delta.muted   { color: var(--text-muted); }

    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    @media (max-width: 900px) { .grid-2 { grid-template-columns: 1fr; } }

    .card-hd { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
    .card-hd h2 { margin: 0; font-size: 16px; }

    .def-list { display: flex; flex-direction: column; gap: 12px; margin: 0; }
    .def-list > div { display: flex; justify-content: space-between; align-items: center; padding-bottom: 12px; border-bottom: 1px solid var(--gray-100); }
    .def-list > div:last-child { border-bottom: 0; padding-bottom: 0; }
    .def-list dt { color: var(--text-muted); font-size: 13px; margin: 0; }
    .def-list dd { margin: 0; font-weight: 500; }

    .quick-actions { display: flex; flex-direction: column; gap: 8px; }
    .qa { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: var(--r-sm); border: 1px solid var(--border); color: var(--text); transition: all 160ms var(--ease); }
    .qa:hover { background: var(--gray-50); border-color: var(--border-strong); transform: translateX(2px); }
    .qa > app-icon:last-child { margin-left: auto; color: var(--text-subtle); }
    .qa-icon { width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; flex-shrink: 0; }
    .qa-icon.brand   { background: var(--brand-50);   color: var(--brand-600); }
    .qa-icon.accent  { background: #eef2ff;           color: var(--accent-600); }
    .qa-icon.warn    { background: var(--warn-50);    color: var(--warn-600); }
    .qa-icon.danger  { background: var(--danger-50);  color: var(--danger-600); }
    .qa-title { font-weight: 600; font-size: 14px; }
    .qa-sub { color: var(--text-muted); font-size: 12px; }
  `]
})
export class DashboardComponent {
  readonly auth = inject(AuthService);
  readonly authz = inject(AuthzService);
  private readonly router = inject(Router);

  firstName(): string {
    const u = this.auth.user();
    if (!u) return 'there';
    const src = u.displayName || u.email || '';
    return src.split(/[\s@]/)[0] || 'there';
  }

  newOrder() { this.router.navigate(['/sales/orders'], { queryParams: { new: 1 } }); }
  goToReports() { this.router.navigate(['/sales/orders']); }
}
