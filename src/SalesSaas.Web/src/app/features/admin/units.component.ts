import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgFor, NgIf, NgClass, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { HasPermissionDirective } from '../../core/has-permission.directive';
import { IconComponent } from '../../shared/icon.component';

interface Uom {
  id: string; code: string; name: string;
  category: string; symbol: string | null;
  baseFactor: number; isBase: boolean; isActive: boolean;
}

@Component({
  selector: 'app-units',
  standalone: true,
  imports: [NgFor, NgIf, NgClass, DecimalPipe, FormsModule, HasPermissionDirective, IconComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Units of measure</h1>
        <p class="muted">
          Units are grouped by <em>category</em> (Count / Weight / Length / Volume / Area / Time).
          Each category has one <strong>base unit</strong>; every other unit expresses its size as a
          multiplier of the base (the <strong>factor</strong>). E.g. <code>1 KG = 1</code>, <code>1 G = 0.001</code>.
        </p>
      </div>
      <div class="hd-actions">
        <button *hasPermission="'catalog.products.manage'" class="btn-ghost" (click)="importDefaults()">
          <app-icon name="plus" [size]="14"/> Import defaults
        </button>
        <button *hasPermission="'catalog.products.manage'" class="btn-primary" (click)="openNew()">
          <app-icon name="plus" [size]="16"/> New unit
        </button>
      </div>
    </div>

    <div class="filters">
      <label class="toggle">
        <input type="checkbox" [(ngModel)]="includeInactive" (ngModelChange)="refresh()"/>
        Show inactive
      </label>
    </div>

    <div class="category" *ngFor="let g of grouped(); trackBy: trackByCategory">
      <h2>
        <app-icon [name]="iconFor(g.category)" [size]="16"/>
        {{ g.category }}
        <span class="count">{{ g.items.length }}</span>
      </h2>
      <div class="table-wrap">
        <table class="data-table compact">
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>Symbol</th>
              <th class="num">Factor (× base)</th>
              <th>Conversion</th>
              <th>Status</th>
              <th style="width: 180px"></th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let u of g.items; trackBy: trackById" [class.is-base]="u.isBase">
              <td>
                <span class="code-inline">{{ u.code }}</span>
                <span *ngIf="u.isBase" class="base-chip">BASE</span>
              </td>
              <td>{{ u.name }}</td>
              <td class="muted">{{ u.symbol || '—' }}</td>
              <td class="num">{{ u.baseFactor | number:'1.0-6' }}</td>
              <td class="conv-cell muted">
                <span *ngIf="!u.isBase && baseOf(g.category) as b">
                  1 {{ u.code }} = {{ u.baseFactor | number:'1.0-6' }} {{ b.code }}
                </span>
                <span *ngIf="u.isBase" class="muted">(base)</span>
              </td>
              <td>
                <span class="badge" [ngClass]="u.isActive ? 'success' : 'neutral'">
                  {{ u.isActive ? 'Active' : 'Inactive' }}
                </span>
              </td>
              <td>
                <button *hasPermission="'catalog.products.manage'" class="btn-secondary btn-sm" (click)="openEdit(u)">Edit</button>
                <button *hasPermission="'catalog.products.manage'" class="btn-ghost btn-sm" (click)="toggle(u)">
                  {{ u.isActive ? 'Deactivate' : 'Activate' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div *ngIf="!rows().length" class="empty">
      <div class="empty-state">
        <app-icon name="box" [size]="32"/>
        <div class="empty-title">No units yet</div>
        <div class="empty-sub">Click <strong>Import defaults</strong> to seed the standard set.</div>
      </div>
    </div>

    <div *ngIf="showModal()" class="overlay" (click)="closeModal()">
      <div class="modal" (click)="$event.stopPropagation()">
        <header class="modal-hd">
          <h2>{{ editingId() ? 'Edit unit' : 'New unit' }}</h2>
          <button type="button" class="icon-close" (click)="closeModal()"><app-icon name="x" [size]="18"/></button>
        </header>
        <div class="modal-body">
          <div class="row-2">
            <div class="field">
              <label>Code <span class="req">*</span></label>
              <input [(ngModel)]="form.code" placeholder="KG" maxlength="16"/>
            </div>
            <div class="field">
              <label>Symbol</label>
              <input [(ngModel)]="form.symbol" placeholder="kg" maxlength="8"/>
            </div>
          </div>
          <div class="field">
            <label>Name <span class="req">*</span></label>
            <input [(ngModel)]="form.name" placeholder="Kilogram"/>
          </div>
          <div class="row-2">
            <div class="field">
              <label>Category <span class="req">*</span></label>
              <select [(ngModel)]="form.category">
                <option *ngFor="let c of categories()" [value]="c">{{ c }}</option>
              </select>
            </div>
            <div class="field">
              <label>Base factor <span class="req">*</span></label>
              <input type="number" [(ngModel)]="form.baseFactor" step="0.000001" min="0.000001"/>
            </div>
          </div>
          <label class="toggle">
            <input type="checkbox" [(ngModel)]="form.isBase"/>
            This is the base unit for {{ form.category }}
          </label>
          <p class="hint muted">
            If set, every other unit in <strong>{{ form.category }}</strong> converts to this one.
            Only one base unit is allowed per category.
          </p>

          <div class="err" *ngIf="error()">
            <app-icon name="x" [size]="14"/><span>{{ error() }}</span>
          </div>
        </div>
        <footer class="modal-ft">
          <button type="button" class="btn-ghost" (click)="closeModal()">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="saving() || !canSubmit()" (click)="submit()">
            <span *ngIf="!saving()">{{ editingId() ? 'Save changes' : 'Create unit' }}</span>
            <span *ngIf="saving()">Saving…</span>
          </button>
        </footer>
      </div>
    </div>

    <div *ngIf="toast()" class="toast"><app-icon name="check" [size]="16"/><span>{{ toast() }}</span></div>
  `,
  styles: [`
    .page-hd { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 20px; gap: 24px; }
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; max-width: 700px; font-size: 13px; line-height: 1.55; }
    .page-hd code { font-family: var(--font-mono, monospace); font-size: 12px; background: var(--bg-subtle); padding: 1px 6px; border-radius: 4px; }
    .hd-actions { display: flex; gap: 8px; }

    .filters { margin-bottom: 16px; }
    .toggle { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text-muted); cursor: pointer; }

    .category { margin-bottom: 28px; }
    .category h2 {
      margin: 0 0 10px; font-size: 13px; text-transform: uppercase;
      letter-spacing: 0.05em; color: var(--text-muted);
      display: flex; align-items: center; gap: 8px;
    }
    .category .count {
      background: var(--bg-subtle); color: var(--text-muted);
      padding: 1px 8px; border-radius: 999px; font-size: 11px;
      font-weight: 500; text-transform: none; letter-spacing: 0;
    }

    .compact td, .compact th { padding: 8px 12px; font-size: 13px; }
    .is-base { background: rgba(99,102,241,0.03); }

    .base-chip {
      display: inline-block; margin-left: 8px;
      background: rgba(99,102,241,0.15); color: #4338ca;
      padding: 1px 6px; border-radius: 4px;
      font-size: 10px; font-weight: 600; letter-spacing: 0.05em;
    }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .conv-cell { font-size: 12px; }

    .btn-sm { padding: 5px 10px; font-size: 13px; margin-right: 4px; }
    .empty { margin-top: 40px; }
    .empty-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 20px; }
    .empty-state app-icon { color: var(--text-subtle); }
    .empty-title { font-size: 15px; font-weight: 600; }
    .empty-sub { color: var(--text-muted); font-size: 13px; }

    .overlay { position: fixed; inset: 0; background: rgba(15,23,42,0.5); display: grid; place-items: center; padding: 24px; z-index: 1000; }
    .modal { background: var(--bg-surface); border-radius: var(--r-lg); box-shadow: var(--shadow-xl); width: 100%; max-width: 560px; display: grid; grid-template-rows: auto 1fr auto; overflow: hidden; max-height: 90vh; }
    .modal-hd { display: flex; justify-content: space-between; align-items: center; padding: 18px 24px; border-bottom: 1px solid var(--border); }
    .modal-hd h2 { margin: 0; }
    .modal-body { padding: 20px 24px; display: flex; flex-direction: column; gap: 14px; overflow: auto; }
    .modal-ft { padding: 14px 24px; display: flex; justify-content: flex-end; gap: 8px; border-top: 1px solid var(--border); background: var(--bg-subtle); }

    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field label { font-size: 12px; font-weight: 500; color: var(--text-muted); }
    .req { color: var(--danger-500); }
    .hint { font-size: 12px; margin: 0; }

    .icon-close { background: transparent; border: 0; color: var(--text-muted); padding: 6px; border-radius: var(--r-sm); cursor: pointer; display: inline-flex; }
    .err { display: flex; align-items: center; gap: 8px; color: var(--danger-600); background: var(--danger-50); padding: 10px 12px; border-radius: var(--r-sm); font-size: 13px; }
    .toast { position: fixed; bottom: 24px; right: 24px; background: var(--gray-900); color: #e2e8f0; padding: 10px 14px; border-radius: var(--r-sm); display: flex; align-items: center; gap: 8px; box-shadow: var(--shadow-lg); font-size: 13px; z-index: 2000; }
    .toast app-icon { color: var(--success-500); }
  `]
})
export class UnitsComponent implements OnInit {
  private api = inject(ApiService);
  readonly rows = signal<Uom[]>([]);
  readonly categories = signal<string[]>([]);
  readonly showModal = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly toast = signal<string | null>(null);

  includeInactive = false;
  form = { code: '', name: '', category: 'Count', symbol: '', baseFactor: 1, isBase: false };

  readonly grouped = computed(() => {
    const map = new Map<string, Uom[]>();
    for (const u of this.rows()) {
      if (!map.has(u.category)) map.set(u.category, []);
      map.get(u.category)!.push(u);
    }
    const order = ['Count', 'Weight', 'Length', 'Volume', 'Area', 'Time', 'Other'];
    return order
      .filter(c => map.has(c))
      .map(c => ({ category: c, items: map.get(c)! }));
  });

  trackByCategory = (_: number, g: { category: string }) => g.category;
  trackById = (_: number, u: Uom) => u.id;

  ngOnInit() {
    this.api.get<string[]>('/uoms/categories').subscribe(r => this.categories.set(r));
    this.refresh();
  }

  refresh() {
    const qs = this.includeInactive ? '?includeInactive=true' : '';
    this.api.get<Uom[]>(`/uoms${qs}`).subscribe(r => this.rows.set(r));
  }

  baseOf(category: string): Uom | null {
    return this.rows().find(u => u.category === category && u.isBase) ?? null;
  }

  iconFor(category: string): string {
    const map: Record<string, string> = {
      Count: 'box', Weight: 'tag', Length: 'shopping-cart',
      Volume: 'box', Area: 'box', Time: 'settings', Other: 'settings'
    };
    return map[category] || 'tag';
  }

  openNew() {
    this.editingId.set(null);
    this.form = { code: '', name: '', category: 'Count', symbol: '', baseFactor: 1, isBase: false };
    this.error.set(null);
    this.showModal.set(true);
  }

  openEdit(u: Uom) {
    this.editingId.set(u.id);
    this.form = { code: u.code, name: u.name, category: u.category, symbol: u.symbol ?? '', baseFactor: u.baseFactor, isBase: u.isBase };
    this.error.set(null);
    this.showModal.set(true);
  }

  closeModal() { this.showModal.set(false); }

  canSubmit(): boolean {
    return this.form.code.trim().length > 0
        && this.form.name.trim().length > 0
        && this.form.baseFactor > 0;
  }

  submit() {
    if (!this.canSubmit()) return;
    this.saving.set(true);
    this.error.set(null);
    const payload = { ...this.form, symbol: this.form.symbol.trim() || null };
    const id = this.editingId();
    const obs = id ? this.api.put(`/uoms/${id}`, payload) : this.api.post('/uoms', payload);
    obs.subscribe({
      next: () => {
        this.saving.set(false);
        this.showModal.set(false);
        this.refresh();
        this.flash(id ? 'Unit updated' : 'Unit created');
      },
      error: err => {
        this.error.set(err?.error?.detail || err?.error?.message || err?.error?.code || 'Save failed');
        this.saving.set(false);
      }
    });
  }

  toggle(u: Uom) {
    const action = u.isActive ? 'deactivate' : 'activate';
    this.api.post(`/uoms/${u.id}/${action}`, {}).subscribe({
      next: () => { this.refresh(); this.flash(`Unit ${action}d`); },
      error: err => this.flash(err?.error?.detail || err?.error?.message || 'Failed')
    });
  }

  importDefaults() {
    this.api.post('/uoms/import-defaults', {}).subscribe({
      next: () => { this.refresh(); this.flash('Standard units imported'); },
      error: err => this.flash(err?.error?.message || 'Import failed')
    });
  }

  private flash(msg: string) {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(null), 2400);
  }
}
