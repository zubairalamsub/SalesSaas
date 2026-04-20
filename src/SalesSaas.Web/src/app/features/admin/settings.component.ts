import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { HasPermissionDirective } from '../../core/has-permission.directive';
import { IconComponent } from '../../shared/icon.component';

interface SettingDef { key: string; displayName: string; category: string; dataType: string; allowedScopes: string; defaultValue: string | null; isSensitive: boolean; }

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [NgFor, NgIf, FormsModule, HasPermissionDirective, IconComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Settings</h1>
        <p class="muted">Configure your workspace. Sensitive values are encrypted at rest.</p>
      </div>
    </div>

    <div class="settings-layout">
      <nav class="side-nav">
        <a *ngFor="let g of grouped(); trackBy: trackByCategory" [class.active]="activeCategory() === g.category" (click)="activeCategory.set(g.category)">
          <app-icon [name]="iconFor(g.category)" [size]="16"/>
          <span>{{ g.category }}</span>
        </a>
      </nav>

      <div class="settings-panel">
        <div class="card" *ngFor="let g of grouped(); trackBy: trackByCategory" [hidden]="activeCategory() !== g.category">
          <h2>{{ g.category }}</h2>
          <p class="muted">Settings scoped to your tenant or your user profile.</p>
          <div class="setting-row" *ngFor="let d of g.items; trackBy: trackByKey">
            <div class="setting-meta">
              <div class="setting-label">{{ d.displayName }}</div>
              <div class="setting-key">{{ d.key }}</div>
              <div class="setting-scopes">
                <span class="chip" *ngIf="d.allowedScopes.includes('Tenant')">tenant</span>
                <span class="chip" *ngIf="d.allowedScopes.includes('User')">user</span>
                <span class="chip" *ngIf="d.allowedScopes.includes('System')">system</span>
              </div>
            </div>
            <div class="setting-input">
              <input *ngIf="d.dataType !== 'Bool'" [(ngModel)]="values[d.key]" [type]="d.isSensitive ? 'password' : 'text'" [placeholder]="d.defaultValue ?? ''"/>
              <select *ngIf="d.dataType === 'Bool'" [(ngModel)]="values[d.key]">
                <option value="true">true</option><option value="false">false</option>
              </select>
              <button *hasPermission="'admin.settings.edit'" class="btn-secondary btn-sm" (click)="save(d)">Save</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }
    .page-hd { margin-bottom: 24px; }

    .settings-layout {
      display: grid;
      grid-template-columns: 220px 1fr;
      gap: 20px;
      align-items: flex-start;
    }
    .side-nav {
      display: flex; flex-direction: column; gap: 2px;
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--r-md);
      padding: 6px;
      position: sticky; top: 0;
    }
    .side-nav a {
      display: flex; align-items: center; gap: 10px;
      padding: 9px 12px;
      font-size: 13px; font-weight: 500;
      color: var(--text-muted);
      border-radius: var(--r-sm);
      cursor: pointer;
      transition: all 140ms var(--ease);
    }
    .side-nav a:hover { background: var(--gray-100); color: var(--text); }
    .side-nav a.active {
      background: var(--brand-50); color: var(--brand-700);
    }
    .card h2 { margin: 0 0 4px; }
    .card > p { margin-bottom: 20px; }
    .setting-row {
      display: grid;
      grid-template-columns: 1fr 360px;
      gap: 20px;
      padding: 16px 0;
      border-top: 1px solid var(--gray-100);
    }
    .setting-row:first-of-type { border-top: 0; }
    .setting-label { font-weight: 500; }
    .setting-key { color: var(--text-subtle); font-family: var(--font-mono); font-size: 11px; margin-top: 2px; }
    .setting-scopes { display: flex; gap: 4px; margin-top: 8px; }
    .setting-input { display: flex; gap: 8px; align-items: flex-start; }
    .setting-input input, .setting-input select { flex: 1; }
    .btn-sm { padding: 7px 12px; font-size: 13px; }
    @media (max-width: 800px) {
      .settings-layout { grid-template-columns: 1fr; }
      .setting-row { grid-template-columns: 1fr; }
    }
  `]
})
export class SettingsComponent implements OnInit {
  private api = inject(ApiService);
  readonly definitions = signal<SettingDef[]>([]);
  readonly activeCategory = signal<string>('');
  values: Record<string, string> = {};

  readonly grouped = computed(() => {
    const groups = new Map<string, SettingDef[]>();
    for (const d of this.definitions()) {
      if (!groups.has(d.category)) groups.set(d.category, []);
      groups.get(d.category)!.push(d);
    }
    return Array.from(groups.entries()).map(([category, items]) => ({ category, items }));
  });

  trackByCategory = (_: number, g: { category: string }) => g.category;
  trackByKey = (_: number, d: SettingDef) => d.key;

  ngOnInit() {
    this.api.get<SettingDef[]>('/settings/definitions').subscribe(defs => {
      this.definitions.set(defs);
      const first = this.grouped()[0];
      if (first) this.activeCategory.set(first.category);
      for (const d of defs) if (d.allowedScopes.includes('Tenant')) this.loadTenant(d);
    });
  }

  private loadTenant(d: SettingDef) {
    this.api.get<string>(`/settings/tenant/${d.key}`).subscribe({
      next: v => this.values[d.key] = v ?? d.defaultValue ?? '',
      error: () => this.values[d.key] = d.defaultValue ?? ''
    });
  }

  save(d: SettingDef) {
    this.api.put(`/settings/tenant/${d.key}`, { value: this.values[d.key] }).subscribe();
  }

  iconFor(category: string): string {
    const map: Record<string, string> = { UI: 'settings', Sales: 'shopping-cart', Inventory: 'box', Billing: 'credit-card', Platform: 'shield' };
    return map[category] || 'settings';
  }
}
