import { Component, EventEmitter, OnInit, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgFor, NgIf } from '@angular/common';
import { ApiService } from '../../core/api.service';
import { ModalComponent } from '../../shared/modal.component';
import { IconComponent } from '../../shared/icon.component';

interface PermissionDto { id: string; code: string; module: string; category: string; displayName: string; isDangerous: boolean; }

@Component({
  selector: 'app-new-role',
  standalone: true,
  imports: [FormsModule, NgFor, NgIf, ModalComponent, IconComponent],
  template: `
    <app-modal title="New role" subtitle="Pick a name and a bundle of permissions" [maxWidth]="720" (close)="cancel.emit()">
      <div class="form">
        <div class="row-2">
          <div class="field">
            <label>Role name <span class="req">*</span></label>
            <input [(ngModel)]="name" name="name" placeholder="Sales Manager"/>
          </div>
          <div class="field">
            <label>Code <span class="req">*</span></label>
            <input [(ngModel)]="code" name="code" placeholder="sales-manager" pattern="^[a-z0-9-]{2,50}$"/>
          </div>
        </div>
        <div class="field">
          <label>Description</label>
          <input [(ngModel)]="description" name="description" placeholder="Optional short description"/>
        </div>

        <div class="perm-section">
          <div class="section-hd">
            <h3>Permissions <span class="count">({{ selected.size }} selected)</span></h3>
            <div class="section-actions">
              <button type="button" class="btn-ghost btn-sm" (click)="selectAll()">Select all</button>
              <button type="button" class="btn-ghost btn-sm" (click)="clearAll()">Clear</button>
            </div>
          </div>

          <div class="perm-categories">
            <div class="perm-cat" *ngFor="let cat of categories()">
              <div class="cat-hd">
                <label class="cat-toggle">
                  <input type="checkbox"
                         [checked]="isCatAllSelected(cat)"
                         (change)="toggleCategory(cat, $event)"/>
                  <strong>{{ cat.category }}</strong>
                </label>
                <span class="cat-count">{{ selectedInCat(cat) }}/{{ cat.items.length }}</span>
              </div>
              <div class="perm-list">
                <label class="perm" *ngFor="let p of cat.items" [class.danger]="p.isDangerous">
                  <input type="checkbox" [checked]="selected.has(p.code)" (change)="toggle(p.code)"/>
                  <div>
                    <div class="perm-name">{{ p.displayName }}</div>
                    <div class="perm-code">{{ p.code }}</div>
                  </div>
                </label>
              </div>
            </div>
          </div>
        </div>

        <div class="err" *ngIf="error()"><app-icon name="x" [size]="14"/><span>{{ error() }}</span></div>
      </div>

      <ng-container modal-footer>
        <button type="button" class="btn-ghost" (click)="cancel.emit()">Cancel</button>
        <button type="button" class="btn-primary" [disabled]="saving() || !canSubmit()" (click)="submit()">
          {{ saving() ? 'Creating…' : 'Create role' }}
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .form { display: flex; flex-direction: column; gap: 16px; }
    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field label { font-size: 12px; font-weight: 500; color: var(--text-muted); }
    .req { color: var(--danger-500); }

    .perm-section { border: 1px solid var(--border); border-radius: var(--r-md); overflow: hidden; }
    .section-hd {
      display: flex; justify-content: space-between; align-items: center;
      padding: 12px 16px; background: var(--bg-subtle); border-bottom: 1px solid var(--border);
    }
    .section-hd h3 { margin: 0; text-transform: none; letter-spacing: 0; font-size: 14px; color: var(--text); }
    .count { color: var(--text-muted); font-weight: 400; font-size: 12px; }
    .section-actions { display: flex; gap: 4px; }
    .btn-sm { padding: 4px 10px; font-size: 12px; }

    .perm-categories { max-height: 380px; overflow-y: auto; }
    .perm-cat { border-bottom: 1px solid var(--gray-100); }
    .perm-cat:last-child { border-bottom: 0; }
    .cat-hd {
      display: flex; justify-content: space-between; align-items: center;
      padding: 10px 16px; background: white;
      position: sticky; top: 0; z-index: 1;
    }
    .cat-toggle { display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 13px; }
    .cat-count { color: var(--text-subtle); font-size: 12px; font-family: var(--font-mono); }

    .perm-list { padding: 4px 16px 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
    .perm {
      display: flex; align-items: flex-start; gap: 8px; padding: 6px 8px;
      border-radius: var(--r-sm); cursor: pointer;
      transition: background 120ms var(--ease);
    }
    .perm:hover { background: var(--gray-50); }
    .perm.danger .perm-name::after { content: ' ⚠'; color: var(--danger-500); }
    .perm input { width: auto; margin-top: 2px; flex-shrink: 0; }
    .perm-name { font-size: 13px; font-weight: 500; }
    .perm-code { color: var(--text-subtle); font-family: var(--font-mono); font-size: 11px; }

    .err { display: flex; align-items: center; gap: 8px; color: var(--danger-600); background: var(--danger-50); padding: 10px 12px; border-radius: var(--r-sm); font-size: 13px; }
  `]
})
export class NewRoleComponent implements OnInit {
  private api = inject(ApiService);
  @Output() cancel = new EventEmitter<void>();
  @Output() created = new EventEmitter<{ id: string; code: string; name: string }>();

  permissions = signal<PermissionDto[]>([]);
  name = ''; code = ''; description = '';
  selected = new Set<string>();
  saving = signal(false);
  error = signal<string | null>(null);

  ngOnInit() {
    this.api.get<{ items: PermissionDto[] }>('/permissions').subscribe(r => this.permissions.set(r.items || []));
  }

  categories() {
    const map = new Map<string, PermissionDto[]>();
    for (const p of this.permissions()) {
      if (!map.has(p.category)) map.set(p.category, []);
      map.get(p.category)!.push(p);
    }
    return Array.from(map.entries()).map(([category, items]) => ({ category, items }));
  }

  selectedInCat(cat: { items: PermissionDto[] }): number {
    return cat.items.filter(i => this.selected.has(i.code)).length;
  }
  isCatAllSelected(cat: { items: PermissionDto[] }): boolean {
    return cat.items.length > 0 && cat.items.every(i => this.selected.has(i.code));
  }
  toggleCategory(cat: { items: PermissionDto[] }, e: Event) {
    const checked = (e.target as HTMLInputElement).checked;
    const next = new Set(this.selected);
    for (const i of cat.items) checked ? next.add(i.code) : next.delete(i.code);
    this.selected = next;
  }
  toggle(code: string) {
    const next = new Set(this.selected);
    next.has(code) ? next.delete(code) : next.add(code);
    this.selected = next;
  }
  selectAll() { this.selected = new Set(this.permissions().map(p => p.code)); }
  clearAll() { this.selected = new Set(); }

  canSubmit(): boolean {
    return !!this.name.trim() && /^[a-z0-9-]{2,50}$/.test(this.code.trim());
  }

  submit() {
    if (!this.canSubmit()) return;
    this.saving.set(true);
    this.error.set(null);
    this.api.post<any>('/roles', {
      code: this.code.trim(),
      name: this.name.trim(),
      description: this.description || null,
      permissions: Array.from(this.selected)
    }).subscribe({
      next: r => {
        const dto = r?.value ?? r;
        this.created.emit({ id: dto.id, code: dto.code, name: dto.name });
      },
      error: err => {
        const body = err?.error;
        this.error.set(body?.detail || body?.message || body?.code || `Failed (${err?.status || 'network'})`);
        this.saving.set(false);
      }
    });
  }
}
