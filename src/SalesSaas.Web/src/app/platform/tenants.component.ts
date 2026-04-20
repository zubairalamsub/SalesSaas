import { Component, OnInit, inject, signal } from '@angular/core';
import { NgFor, NgIf, NgClass, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../core/api.service';
import { IconComponent } from '../shared/icon.component';

interface Tenant {
  id: string; name: string; subdomain: string; shortCode: string;
  status: string; planId: string; planCode: string | null;
  baseCurrency: string; timezone: string;
  createdAt: string; userCount: number;
}
interface Plan { id: string; code: string; name: string; monthlyPrice: number; maxUsers: number; maxSkus: number; maxTxPerMonth: number; }

@Component({
  selector: 'app-platform-tenants',
  standalone: true,
  imports: [NgFor, NgIf, NgClass, DatePipe, FormsModule, IconComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Tenants</h1>
        <p class="muted">Every workspace on the platform. Create new ones with their owner account in one step.</p>
      </div>
      <button class="btn-primary" (click)="openNew()">
        <app-icon name="plus" [size]="16"/> New tenant
      </button>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Subdomain</th>
            <th>Plan</th>
            <th>Status</th>
            <th class="num">Users</th>
            <th>Currency</th>
            <th>Created</th>
            <th style="width: 160px"></th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let t of rows()">
            <td><strong>{{ t.name }}</strong></td>
            <td><span class="code-inline">{{ t.subdomain }}</span></td>
            <td>{{ t.planCode || '—' }}</td>
            <td><span class="badge" [ngClass]="statusClass(t.status)">{{ t.status }}</span></td>
            <td class="num">{{ t.userCount }}</td>
            <td class="muted">{{ t.baseCurrency }}</td>
            <td class="muted">{{ t.createdAt | date:'mediumDate' }}</td>
            <td>
              <button *ngIf="t.status !== 'Suspended'" class="btn-ghost btn-sm" (click)="suspend(t)">Suspend</button>
              <button *ngIf="t.status === 'Suspended'" class="btn-secondary btn-sm" (click)="activate(t)">Activate</button>
            </td>
          </tr>
          <tr *ngIf="!rows().length">
            <td colspan="8" class="empty">
              <div class="empty-state">
                <app-icon name="box" [size]="32"/>
                <div class="empty-title">No tenants yet</div>
                <div class="empty-sub">Create your first workspace to get started.</div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div *ngIf="showModal()" class="overlay" (click)="closeModal()">
      <div class="modal" (click)="$event.stopPropagation()">
        <header class="modal-hd">
          <h2>New tenant</h2>
          <button type="button" class="icon-close" (click)="closeModal()"><app-icon name="x" [size]="18"/></button>
        </header>
        <div class="modal-body">
          <div class="section">
            <h3>Workspace</h3>
            <div class="row-2">
              <div class="field">
                <label>Tenant name <span class="req">*</span></label>
                <input [(ngModel)]="form.name" placeholder="Acme Trading Co."/>
              </div>
              <div class="field">
                <label>Short code <span class="req">*</span></label>
                <input [(ngModel)]="form.shortCode" placeholder="ACME" maxlength="8"/>
              </div>
            </div>
            <div class="row-2">
              <div class="field">
                <label>Subdomain <span class="req">*</span></label>
                <input [(ngModel)]="form.subdomain" placeholder="acme" pattern="[a-z0-9-]+"/>
              </div>
              <div class="field">
                <label>Plan</label>
                <select [(ngModel)]="form.planId">
                  <option [value]="null">Starter (default)</option>
                  <option *ngFor="let p of plans()" [value]="p.id">{{ p.name }} — \${{ p.monthlyPrice }}/mo</option>
                </select>
              </div>
            </div>
            <div class="row-2">
              <div class="field">
                <label>Base currency</label>
                <input [(ngModel)]="form.baseCurrency" placeholder="USD" maxlength="3"/>
              </div>
              <div class="field">
                <label>Timezone</label>
                <input [(ngModel)]="form.timezone" placeholder="UTC"/>
              </div>
            </div>
          </div>

          <div class="section">
            <h3>Owner account</h3>
            <div class="row-2">
              <div class="field">
                <label>Email <span class="req">*</span></label>
                <input type="email" [(ngModel)]="form.ownerEmail" placeholder="owner@acme.test"/>
              </div>
              <div class="field">
                <label>Display name</label>
                <input [(ngModel)]="form.ownerDisplayName" placeholder="Acme Owner"/>
              </div>
            </div>
            <div class="field">
              <label>Password <span class="req">*</span></label>
              <input type="password" [(ngModel)]="form.ownerPassword" placeholder="Min 8 characters"/>
            </div>
          </div>

          <div class="err" *ngIf="error()">
            <app-icon name="x" [size]="14"/><span>{{ error() }}</span>
          </div>
        </div>
        <footer class="modal-ft">
          <button type="button" class="btn-ghost" (click)="closeModal()">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="saving() || !canSubmit()" (click)="submit()">
            <span *ngIf="!saving()">Create tenant</span>
            <span *ngIf="saving()">Creating…</span>
          </button>
        </footer>
      </div>
    </div>

    <div *ngIf="toast()" class="toast"><app-icon name="check" [size]="16"/><span>{{ toast() }}</span></div>
  `,
  styles: [`
    .page-hd { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 20px; }
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }
    .btn-sm { padding: 5px 10px; font-size: 13px; margin-right: 4px; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }

    .badge.trial { background: rgba(59,130,246,0.12); color: #1e40af; }
    .badge.active { background: rgba(16,185,129,0.12); color: #047857; }
    .badge.suspended { background: rgba(239,68,68,0.12); color: #b91c1c; }
    .badge.cancelled { background: var(--gray-100); color: var(--text-muted); }

    .empty-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 20px; }

    .overlay { position: fixed; inset: 0; background: rgba(15,23,42,0.5); display: grid; place-items: center; padding: 24px; z-index: 1000; }
    .modal { background: var(--bg-surface); border-radius: var(--r-lg); box-shadow: var(--shadow-xl); width: 100%; max-width: 680px; display: grid; grid-template-rows: auto 1fr auto; overflow: hidden; max-height: 90vh; }
    .modal-hd { display: flex; justify-content: space-between; align-items: center; padding: 18px 24px; border-bottom: 1px solid var(--border); }
    .modal-hd h2 { margin: 0; }
    .modal-body { padding: 20px 24px; overflow: auto; display: flex; flex-direction: column; gap: 20px; }
    .modal-ft { padding: 14px 24px; display: flex; justify-content: flex-end; gap: 8px; border-top: 1px solid var(--border); background: var(--bg-subtle); }

    .section { display: flex; flex-direction: column; gap: 10px; }
    .section h3 { margin: 0 0 4px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }

    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field label { font-size: 12px; font-weight: 500; color: var(--text-muted); }
    .req { color: var(--danger-500); }

    .icon-close { background: transparent; border: 0; color: var(--text-muted); padding: 6px; border-radius: var(--r-sm); cursor: pointer; display: inline-flex; }

    .err { display: flex; align-items: center; gap: 8px; color: var(--danger-600); background: var(--danger-50); padding: 10px 12px; border-radius: var(--r-sm); font-size: 13px; }
    .toast { position: fixed; bottom: 24px; right: 24px; background: var(--gray-900); color: #e2e8f0; padding: 10px 14px; border-radius: var(--r-sm); display: flex; align-items: center; gap: 8px; box-shadow: var(--shadow-lg); font-size: 13px; z-index: 2000; }
    .toast app-icon { color: var(--success-500); }
  `]
})
export class PlatformTenantsComponent implements OnInit {
  private api = inject(ApiService);
  readonly rows = signal<Tenant[]>([]);
  readonly plans = signal<Plan[]>([]);
  readonly showModal = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly toast = signal<string | null>(null);

  form = {
    name: '', subdomain: '', shortCode: '',
    planId: null as string | null,
    baseCurrency: 'USD', timezone: 'UTC',
    ownerEmail: '', ownerPassword: '', ownerDisplayName: ''
  };

  ngOnInit() {
    this.refresh();
    this.api.get<Plan[]>('/platform/plans').subscribe(r => this.plans.set(r));
  }

  refresh() { this.api.get<Tenant[]>('/platform/tenants').subscribe(r => this.rows.set(r)); }

  openNew() {
    this.form = { name: '', subdomain: '', shortCode: '', planId: null, baseCurrency: 'USD', timezone: 'UTC', ownerEmail: '', ownerPassword: '', ownerDisplayName: '' };
    this.error.set(null);
    this.showModal.set(true);
  }
  closeModal() { this.showModal.set(false); }

  canSubmit(): boolean {
    return !!this.form.name.trim() && !!this.form.subdomain.trim() && !!this.form.shortCode.trim()
      && !!this.form.ownerEmail.trim() && this.form.ownerPassword.length >= 8;
  }

  submit() {
    if (!this.canSubmit()) return;
    this.saving.set(true);
    this.error.set(null);
    this.api.post('/platform/tenants', this.form).subscribe({
      next: () => {
        this.saving.set(false);
        this.showModal.set(false);
        this.refresh();
        this.flash(`Tenant ${this.form.name} created`);
      },
      error: err => {
        this.error.set(err?.error?.detail || err?.error?.message || err?.error?.code || 'Create failed');
        this.saving.set(false);
      }
    });
  }

  suspend(t: Tenant) {
    this.api.post(`/platform/tenants/${t.id}/suspend`, {}).subscribe({
      next: () => { this.refresh(); this.flash(`${t.name} suspended`); }
    });
  }
  activate(t: Tenant) {
    this.api.post(`/platform/tenants/${t.id}/activate`, {}).subscribe({
      next: () => { this.refresh(); this.flash(`${t.name} activated`); }
    });
  }

  statusClass(status: string): string { return status.toLowerCase(); }

  private flash(msg: string) {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(null), 2400);
  }
}
