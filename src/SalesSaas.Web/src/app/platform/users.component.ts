import { Component, OnInit, inject, signal } from '@angular/core';
import { NgFor, NgIf, NgClass, DatePipe } from '@angular/common';
import { ApiService } from '../core/api.service';
import { IconComponent } from '../shared/icon.component';

interface PlatformUser {
  id: string; email: string; displayName: string | null;
  isPlatformAdmin: boolean; status: string;
  lastLoginAt: string | null; tenants: string[];
}

@Component({
  selector: 'app-platform-users',
  standalone: true,
  imports: [NgFor, NgIf, NgClass, DatePipe, IconComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Users</h1>
        <p class="muted">Every user across every tenant on the platform. Read-only for now.</p>
      </div>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Email</th>
            <th>Display name</th>
            <th>Status</th>
            <th>Tenants</th>
            <th>Last login</th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let u of rows()">
            <td>
              <strong>{{ u.email }}</strong>
              <span *ngIf="u.isPlatformAdmin" class="pa-chip">Platform admin</span>
            </td>
            <td>{{ u.displayName || '—' }}</td>
            <td><span class="badge" [ngClass]="statusClass(u.status)">{{ u.status }}</span></td>
            <td>
              <span *ngIf="!u.tenants.length" class="muted">—</span>
              <span *ngFor="let t of u.tenants" class="tenant-chip">{{ t }}</span>
            </td>
            <td class="muted">{{ u.lastLoginAt ? (u.lastLoginAt | date:'short') : 'Never' }}</td>
          </tr>
          <tr *ngIf="!rows().length">
            <td colspan="5" class="empty">
              <div class="empty-state">
                <app-icon name="shield" [size]="32"/>
                <div class="empty-title">No users</div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  `,
  styles: [`
    .page-hd { margin-bottom: 20px; }
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }

    .pa-chip { background: rgba(99,102,241,0.12); color: #4338ca; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 500; margin-left: 8px; }
    .tenant-chip { background: var(--bg-subtle); color: var(--text-muted); padding: 2px 8px; border-radius: 6px; font-family: var(--font-mono, monospace); font-size: 11px; margin-right: 4px; }

    .badge.active { background: rgba(16,185,129,0.12); color: #047857; }
    .badge.pending { background: rgba(245,158,11,0.12); color: #b45309; }
    .badge.disabled, .badge.locked { background: rgba(239,68,68,0.12); color: #b91c1c; }

    .empty-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 20px; }
    .empty-state app-icon { color: var(--text-subtle); }
    .empty-title { font-size: 15px; font-weight: 600; color: var(--text); }
  `]
})
export class PlatformUsersComponent implements OnInit {
  private api = inject(ApiService);
  readonly rows = signal<PlatformUser[]>([]);

  ngOnInit() { this.api.get<PlatformUser[]>('/platform/users').subscribe(r => this.rows.set(r)); }

  statusClass(status: string): string { return status.toLowerCase(); }
}
