import { Component, OnInit, inject, signal } from '@angular/core';
import { NgFor, NgIf, NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { HasPermissionDirective } from '../../core/has-permission.directive';
import { IconComponent } from '../../shared/icon.component';

interface Warehouse { id: string; code: string; name: string; isActive: boolean; }

@Component({
  selector: 'app-warehouses',
  standalone: true,
  imports: [NgFor, NgIf, NgClass, FormsModule, IconComponent, HasPermissionDirective],
  template: `
    <div class="page-hd">
      <div>
        <h1>Warehouses</h1>
        <p class="muted">Physical or logical stocking locations. Every stock level lives in one warehouse.</p>
      </div>
      <button *hasPermission="'inventory.warehouses.manage'" class="btn-primary" (click)="openNew()">
        <app-icon name="plus" [size]="16"/> New warehouse
      </button>
    </div>

    <div class="filters">
      <label class="toggle">
        <input type="checkbox" [(ngModel)]="includeInactive" (ngModelChange)="refresh()"/>
        Show inactive
      </label>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Code</th>
            <th>Name</th>
            <th>Status</th>
            <th style="width: 200px"></th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let w of rows()">
            <td><span class="code-inline">{{ w.code }}</span></td>
            <td>{{ w.name }}</td>
            <td>
              <span class="badge" [ngClass]="w.isActive ? 'success' : 'neutral'">
                {{ w.isActive ? 'Active' : 'Inactive' }}
              </span>
            </td>
            <td>
              <button *hasPermission="'inventory.warehouses.manage'" class="btn-secondary btn-sm" (click)="openEdit(w)">Edit</button>
              <button *hasPermission="'inventory.warehouses.manage'" class="btn-ghost btn-sm" (click)="toggle(w)">
                {{ w.isActive ? 'Deactivate' : 'Activate' }}
              </button>
            </td>
          </tr>
          <tr *ngIf="!rows().length">
            <td colspan="4" class="empty">
              <div class="empty-state">
                <app-icon name="box" [size]="32"/>
                <div class="empty-title">No warehouses</div>
                <div class="empty-sub">Create one to start tracking stock.</div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div *ngIf="showModal()" class="overlay" (click)="closeModal()">
      <div class="modal" (click)="$event.stopPropagation()">
        <header class="modal-hd">
          <div>
            <h2>{{ editingId() ? 'Edit warehouse' : 'New warehouse' }}</h2>
          </div>
          <button type="button" class="icon-close" (click)="closeModal()"><app-icon name="x" [size]="18"/></button>
        </header>
        <div class="modal-body">
          <div class="field">
            <label>Code <span class="req">*</span></label>
            <input [(ngModel)]="formCode" placeholder="MAIN" maxlength="32"/>
          </div>
          <div class="field">
            <label>Name <span class="req">*</span></label>
            <input [(ngModel)]="formName" placeholder="Main Warehouse"/>
          </div>
          <div class="err" *ngIf="error()">
            <app-icon name="x" [size]="14"/><span>{{ error() }}</span>
          </div>
        </div>
        <footer class="modal-ft">
          <button type="button" class="btn-ghost" (click)="closeModal()">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="saving() || !canSubmit()" (click)="submit()">
            <span *ngIf="!saving()">{{ editingId() ? 'Save changes' : 'Create warehouse' }}</span>
            <span *ngIf="saving()">Saving…</span>
          </button>
        </footer>
      </div>
    </div>

    <div *ngIf="toast()" class="toast" role="status">
      <app-icon name="check" [size]="16"/>
      <span>{{ toast() }}</span>
    </div>
  `,
  styles: [`
    .page-hd { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 20px; gap: 16px; }
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }

    .filters { margin-bottom: 12px; }
    .toggle { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text-muted); cursor: pointer; }

    .btn-sm { padding: 5px 10px; font-size: 13px; margin-right: 4px; }
    .empty-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 20px; }
    .empty-state app-icon { color: var(--text-subtle); }
    .empty-title { font-size: 15px; font-weight: 600; color: var(--text); }
    .empty-sub { color: var(--text-muted); font-size: 13px; }

    .overlay { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.5); display: grid; place-items: center; padding: 24px; z-index: 1000; }
    .modal { background: var(--bg-surface); border-radius: var(--r-lg); box-shadow: var(--shadow-xl); width: 100%; max-width: 480px; display: grid; grid-template-rows: auto 1fr auto; overflow: hidden; }
    .modal-hd { display: flex; justify-content: space-between; align-items: center; padding: 20px 24px; border-bottom: 1px solid var(--border); }
    .modal-hd h2 { margin: 0; }
    .modal-body { padding: 20px 24px; display: flex; flex-direction: column; gap: 12px; }
    .modal-ft { padding: 14px 24px; display: flex; justify-content: flex-end; gap: 8px; border-top: 1px solid var(--border); background: var(--bg-subtle); }
    .icon-close { background: transparent; border: 0; color: var(--text-muted); padding: 6px; border-radius: var(--r-sm); cursor: pointer; display: inline-flex; }
    .icon-close:hover { background: var(--gray-100); color: var(--text); }

    .field { display: flex; flex-direction: column; gap: 6px; }
    .field label { font-size: 12px; font-weight: 500; color: var(--text-muted); }
    .req { color: var(--danger-500); }
    .err { display: flex; align-items: center; gap: 8px; color: var(--danger-600); background: var(--danger-50); padding: 10px 12px; border-radius: var(--r-sm); font-size: 13px; }

    .toast { position: fixed; bottom: 24px; right: 24px; background: var(--gray-900); color: #e2e8f0; padding: 10px 14px; border-radius: var(--r-sm); display: flex; align-items: center; gap: 8px; box-shadow: var(--shadow-lg); font-size: 13px; z-index: 500; }
    .toast app-icon { color: var(--success-500); }
  `]
})
export class WarehousesComponent implements OnInit {
  private api = inject(ApiService);
  readonly rows = signal<Warehouse[]>([]);
  readonly showModal = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly toast = signal<string | null>(null);

  includeInactive = false;
  formCode = '';
  formName = '';

  ngOnInit() { this.refresh(); }

  refresh() {
    const qs = this.includeInactive ? '?includeInactive=true' : '';
    this.api.get<Warehouse[]>(`/warehouses${qs}`).subscribe(r => this.rows.set(r));
  }

  openNew() {
    this.editingId.set(null);
    this.formCode = ''; this.formName = '';
    this.error.set(null);
    this.showModal.set(true);
  }

  openEdit(w: Warehouse) {
    this.editingId.set(w.id);
    this.formCode = w.code; this.formName = w.name;
    this.error.set(null);
    this.showModal.set(true);
  }

  closeModal() { this.showModal.set(false); }

  canSubmit(): boolean { return this.formCode.trim().length > 0 && this.formName.trim().length > 0; }

  submit() {
    if (!this.canSubmit()) return;
    this.saving.set(true);
    this.error.set(null);
    const payload = { code: this.formCode.trim(), name: this.formName.trim() };
    const id = this.editingId();
    const obs = id
      ? this.api.put(`/warehouses/${id}`, payload)
      : this.api.post('/warehouses', payload);
    obs.subscribe({
      next: () => {
        this.saving.set(false);
        this.showModal.set(false);
        this.refresh();
        this.flash(id ? 'Warehouse updated' : 'Warehouse created');
      },
      error: err => {
        this.error.set(err?.error?.detail || err?.error?.message || 'Save failed');
        this.saving.set(false);
      }
    });
  }

  toggle(w: Warehouse) {
    const action = w.isActive ? 'deactivate' : 'activate';
    this.api.post(`/warehouses/${w.id}/${action}`, {}).subscribe({
      next: () => { this.refresh(); this.flash(`Warehouse ${action}d`); },
      error: err => this.flash(err?.error?.message || 'Failed')
    });
  }

  private flash(msg: string) {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(null), 2400);
  }
}
