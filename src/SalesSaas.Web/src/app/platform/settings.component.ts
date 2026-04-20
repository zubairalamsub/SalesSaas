import { Component, OnInit, inject, signal } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../core/api.service';
import { IconComponent } from '../shared/icon.component';

interface SystemSetting {
  key: string; displayName: string; category: string; dataType: string;
  value: string | null; defaultValue: string | null; isSensitive: boolean;
}

@Component({
  selector: 'app-platform-settings',
  standalone: true,
  imports: [NgFor, NgIf, FormsModule, IconComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>System settings</h1>
        <p class="muted">Platform-wide configuration. These apply to every tenant.</p>
      </div>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Key</th>
            <th>Category</th>
            <th>Type</th>
            <th>Current value</th>
            <th style="width: 120px"></th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let s of rows(); trackBy: trackByKey">
            <td>
              <div><strong>{{ s.displayName }}</strong></div>
              <code class="key">{{ s.key }}</code>
            </td>
            <td class="muted">{{ s.category }}</td>
            <td class="muted">{{ s.dataType }}</td>
            <td class="value-cell">
              <input *ngIf="s.dataType !== 'Bool'" [(ngModel)]="values[s.key]"
                     [type]="s.isSensitive ? 'password' : 'text'"
                     [placeholder]="s.defaultValue || '(empty)'"/>
              <select *ngIf="s.dataType === 'Bool'" [(ngModel)]="values[s.key]">
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
            </td>
            <td>
              <button class="btn-secondary btn-sm" (click)="save(s)" [disabled]="busy().has(s.key)">
                <span *ngIf="!busy().has(s.key)">Save</span>
                <span *ngIf="busy().has(s.key)">Saving…</span>
              </button>
            </td>
          </tr>
          <tr *ngIf="!rows().length">
            <td colspan="5" class="empty">
              <div class="empty-state">
                <app-icon name="settings" [size]="32"/>
                <div class="empty-title">No system-scoped settings</div>
                <div class="empty-sub">Add a definition with allowedScopes including System.</div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div *ngIf="toast()" class="toast"><app-icon name="check" [size]="16"/><span>{{ toast() }}</span></div>
  `,
  styles: [`
    .page-hd { margin-bottom: 20px; }
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }

    .key { font-size: 11px; color: var(--text-subtle); font-family: var(--font-mono, monospace); }
    .value-cell input, .value-cell select { width: 100%; padding: 6px 10px; font-size: 13px; }
    .btn-sm { padding: 5px 10px; font-size: 13px; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }

    .empty-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 20px; }
    .toast { position: fixed; bottom: 24px; right: 24px; background: var(--gray-900); color: #e2e8f0; padding: 10px 14px; border-radius: var(--r-sm); display: flex; align-items: center; gap: 8px; box-shadow: var(--shadow-lg); font-size: 13px; z-index: 2000; }
    .toast app-icon { color: var(--success-500); }
  `]
})
export class PlatformSettingsComponent implements OnInit {
  private api = inject(ApiService);
  readonly rows = signal<SystemSetting[]>([]);
  readonly busy = signal<Set<string>>(new Set());
  readonly toast = signal<string | null>(null);
  values: Record<string, string> = {};

  trackByKey = (_: number, s: SystemSetting) => s.key;

  ngOnInit() {
    this.api.get<SystemSetting[]>('/platform/settings').subscribe(r => {
      this.rows.set(r);
      for (const s of r) this.values[s.key] = s.value ?? s.defaultValue ?? '';
    });
  }

  save(s: SystemSetting) {
    const next = new Set(this.busy()); next.add(s.key); this.busy.set(next);
    this.api.put(`/platform/settings/${s.key}`, { value: this.values[s.key] }).subscribe({
      next: () => {
        const n = new Set(this.busy()); n.delete(s.key); this.busy.set(n);
        this.flash(`Saved ${s.displayName}`);
      },
      error: () => {
        const n = new Set(this.busy()); n.delete(s.key); this.busy.set(n);
        this.flash('Save failed');
      }
    });
  }

  private flash(msg: string) {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(null), 2400);
  }
}
