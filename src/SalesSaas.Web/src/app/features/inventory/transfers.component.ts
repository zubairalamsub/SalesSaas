import { Component, OnInit, inject, signal } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { IconComponent } from '../../shared/icon.component';

interface WarehouseRef { id: string; code: string; name: string; }
interface VariantOption { id: string; sku: string; name: string; uomCode: string; }

@Component({
  selector: 'app-transfers',
  standalone: true,
  imports: [NgFor, NgIf, FormsModule, IconComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Stock transfers</h1>
        <p class="muted">Move stock between warehouses. The transfer records two paired movements (out + in).</p>
      </div>
    </div>

    <div class="card">
      <h3>New transfer</h3>
      <div class="grid">
        <div class="field">
          <label>From warehouse <span class="req">*</span></label>
          <select [(ngModel)]="fromId">
            <option value="">Select source…</option>
            <option *ngFor="let w of warehouses()" [value]="w.id">{{ w.code }} — {{ w.name }}</option>
          </select>
        </div>
        <div class="field">
          <label>To warehouse <span class="req">*</span></label>
          <select [(ngModel)]="toId">
            <option value="">Select destination…</option>
            <option *ngFor="let w of warehouses()" [value]="w.id" [disabled]="w.id === fromId">{{ w.code }} — {{ w.name }}</option>
          </select>
        </div>
        <div class="field wide">
          <label>Product <span class="req">*</span></label>
          <select [(ngModel)]="variantId" (ngModelChange)="onVariantChange($event)">
            <option value="">Select product…</option>
            <option *ngFor="let v of variants()" [value]="v.id">{{ v.sku }} — {{ v.name }}</option>
          </select>
        </div>
        <div class="field">
          <label>Qty <span class="req">*</span><span class="hint" *ngIf="selectedVariant() as v">in {{ v.uomCode }}</span></label>
          <input type="number" [(ngModel)]="qty" min="0.001" step="0.001"/>
        </div>
        <div class="field actions">
          <button class="btn-primary" [disabled]="saving() || !canSubmit()" (click)="submit()">
            <span *ngIf="!saving()">Transfer stock</span>
            <span *ngIf="saving()">Transferring…</span>
          </button>
        </div>
      </div>

      <div class="err" *ngIf="error()">
        <app-icon name="x" [size]="14"/><span>{{ error() }}</span>
      </div>
    </div>

    <div *ngIf="toast()" class="toast" role="status">
      <app-icon name="check" [size]="16"/>
      <span>{{ toast() }}</span>
    </div>
  `,
  styles: [`
    .page-hd { margin-bottom: 20px; }
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }

    .card {
      background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: var(--r-md); padding: 20px 24px; max-width: 900px;
    }
    .card h3 { margin: 0 0 16px; font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }

    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      align-items: end;
    }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field.wide { grid-column: 1 / -1; }
    .field label { font-size: 12px; font-weight: 500; color: var(--text-muted); display: flex; justify-content: space-between; }
    .field .hint { color: var(--text-subtle); font-weight: 400; }
    .field.actions { align-items: flex-end; }
    .req { color: var(--danger-500); }

    .err { display: flex; align-items: center; gap: 8px; color: var(--danger-600); background: var(--danger-50); padding: 10px 12px; border-radius: var(--r-sm); font-size: 13px; margin-top: 12px; }
    .toast { position: fixed; bottom: 24px; right: 24px; background: var(--gray-900); color: #e2e8f0; padding: 10px 14px; border-radius: var(--r-sm); display: flex; align-items: center; gap: 8px; box-shadow: var(--shadow-lg); font-size: 13px; z-index: 500; }
    .toast app-icon { color: var(--success-500); }
  `]
})
export class TransfersComponent implements OnInit {
  private api = inject(ApiService);

  readonly warehouses = signal<WarehouseRef[]>([]);
  readonly variants = signal<VariantOption[]>([]);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly toast = signal<string | null>(null);

  fromId = '';
  toId = '';
  variantId = '';
  qty: number | null = null;

  selectedVariant = () => this.variants().find(v => v.id === this.variantId) ?? null;

  ngOnInit() {
    this.api.get<WarehouseRef[]>('/warehouses').subscribe(r => this.warehouses.set(r));
    this.api.get<{ id: string; code: string }[]>('/uoms').subscribe(uoms => {
      const uomById = new Map(uoms.map(u => [u.id, u.code]));
      this.api.get<{ items: any[] }>('/products').subscribe(r => {
        const opts: VariantOption[] = [];
        for (const p of r.items || []) {
          for (const v of p.variants || []) {
            opts.push({ id: v.id, sku: v.sku, name: p.name, uomCode: uomById.get(p.baseUomId) ?? '' });
          }
        }
        this.variants.set(opts);
      });
    });
  }

  onVariantChange(_: string) { /* reserved for future */ }

  canSubmit(): boolean {
    return !!this.fromId && !!this.toId && this.fromId !== this.toId
      && !!this.variantId && this.qty !== null && Number(this.qty) > 0;
  }

  submit() {
    if (!this.canSubmit()) return;
    this.saving.set(true);
    this.error.set(null);
    const payload = {
      fromWarehouseId: this.fromId,
      toWarehouseId: this.toId,
      productVariantId: this.variantId,
      qty: Number(this.qty),
      unitCost: null
    };
    this.api.post('/inventory/transfers', payload).subscribe({
      next: () => {
        this.saving.set(false);
        this.flash('Transfer recorded');
        this.qty = null;
      },
      error: err => {
        this.error.set(err?.error?.detail || err?.error?.message || 'Transfer failed');
        this.saving.set(false);
      }
    });
  }

  private flash(msg: string) {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(null), 2400);
  }
}
