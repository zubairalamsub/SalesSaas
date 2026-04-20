import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { NgFor, NgIf, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { IconComponent } from '../../shared/icon.component';

interface WarehouseRef { id: string; code: string; name: string; }
interface VariantOption { id: string; sku: string; name: string; uomCode: string; cost: number; }

@Component({
  selector: 'app-adjust-stock',
  standalone: true,
  imports: [NgFor, NgIf, FormsModule, DecimalPipe, IconComponent],
  template: `
    <div class="overlay" (click)="onBackdrop($event)">
      <div class="modal" (click)="$event.stopPropagation()">
        <header class="modal-hd">
          <div>
            <h2>Adjust stock</h2>
            <p class="muted">Record a stock increment or decrement. Positive = receive, negative = write-off.</p>
          </div>
          <button type="button" class="icon-close" (click)="cancel.emit()" aria-label="Close">
            <app-icon name="x" [size]="18"/>
          </button>
        </header>

        <div class="modal-body">
          <div class="row-2">
            <div class="field">
              <label>Warehouse <span class="req">*</span></label>
              <select [(ngModel)]="warehouseId">
                <option value="">Select warehouse…</option>
                <option *ngFor="let w of warehouses" [value]="w.id">{{ w.code }} — {{ w.name }}</option>
              </select>
            </div>
            <div class="field">
              <label>Product <span class="req">*</span></label>
              <select [(ngModel)]="variantId" (ngModelChange)="onVariantChange($event)">
                <option value="">Select product…</option>
                <option *ngFor="let v of variants()" [value]="v.id">{{ v.sku }} — {{ v.name }}</option>
              </select>
            </div>
          </div>

          <div class="unit-hint" *ngIf="selectedVariant() as v">
            Quantity is in <strong>{{ v.uomCode }}</strong> (base unit for {{ v.sku }})
          </div>

          <div class="row-3">
            <div class="field">
              <label>Delta (qty) <span class="req">*</span></label>
              <input type="number" [(ngModel)]="delta" step="0.001" placeholder="+ or - qty"/>
            </div>
            <div class="field">
              <label>Unit cost</label>
              <input type="number" [(ngModel)]="unitCost" step="0.01" min="0"/>
            </div>
            <div class="field">
              <label>Reason <span class="req">*</span></label>
              <select [(ngModel)]="reason">
                <option value="">Select reason…</option>
                <option value="stocktake">Stocktake variance</option>
                <option value="damage">Damage / breakage</option>
                <option value="expiry">Expiry</option>
                <option value="correction">Correction</option>
                <option value="receive">Manual receive</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div class="err" *ngIf="error()">
            <app-icon name="x" [size]="14"/><span>{{ error() }}</span>
          </div>
        </div>

        <footer class="modal-ft">
          <button type="button" class="btn-ghost" (click)="cancel.emit()">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="saving() || !canSubmit()" (click)="submit()">
            <span *ngIf="!saving()">Save adjustment</span>
            <span *ngIf="saving()">Saving…</span>
          </button>
        </footer>
      </div>
    </div>
  `,
  styles: [`
    .overlay {
      position: fixed; inset: 0; background: rgba(15, 23, 42, 0.5);
      display: grid; place-items: center; padding: 24px; z-index: 1000;
    }
    .modal {
      background: var(--bg-surface); border-radius: var(--r-lg); box-shadow: var(--shadow-xl);
      width: 100%; max-width: 720px; display: grid; grid-template-rows: auto 1fr auto; overflow: hidden;
    }
    .modal-hd { display: flex; justify-content: space-between; align-items: flex-start; padding: 20px 24px; border-bottom: 1px solid var(--border); }
    .modal-hd h2 { margin: 0 0 4px; }
    .modal-hd p { margin: 0; }
    .modal-body { padding: 20px 24px; display: flex; flex-direction: column; gap: 14px; }
    .modal-ft { padding: 14px 24px; display: flex; justify-content: flex-end; gap: 8px; border-top: 1px solid var(--border); background: var(--bg-subtle); }

    .icon-close { background: transparent; border: 0; color: var(--text-muted); padding: 6px; border-radius: var(--r-sm); cursor: pointer; display: inline-flex; }
    .icon-close:hover { background: var(--gray-100); color: var(--text); transform: none; box-shadow: none; }

    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .row-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field label { font-size: 12px; font-weight: 500; color: var(--text-muted); }
    .req { color: var(--danger-500); }

    .unit-hint {
      background: var(--bg-subtle); padding: 8px 12px; border-radius: var(--r-sm);
      font-size: 12px; color: var(--text-muted); border-left: 3px solid var(--brand-500, #6366f1);
    }
    .unit-hint strong { color: var(--text); font-family: var(--font-mono, monospace); }

    .err {
      display: flex; align-items: center; gap: 8px;
      color: var(--danger-600); background: var(--danger-50);
      padding: 10px 12px; border-radius: var(--r-sm); font-size: 13px;
    }
  `]
})
export class AdjustStockComponent implements OnInit {
  private api = inject(ApiService);

  @Input() initialWarehouseId: string | null = null;
  @Input() initialVariantId: string | null = null;
  @Input() warehouses: WarehouseRef[] = [];

  @Output() cancel = new EventEmitter<void>();
  @Output() saved = new EventEmitter<string>();

  warehouseId = '';
  variantId = '';
  delta: number | null = null;
  unitCost: number = 0;
  reason = '';

  readonly variants = signal<VariantOption[]>([]);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  selectedVariant = () => this.variants().find(v => v.id === this.variantId) ?? null;

  ngOnInit() {
    this.warehouseId = this.initialWarehouseId ?? '';
    this.variantId = this.initialVariantId ?? '';
    this.api.get<{ items: any[] }>('/products').subscribe(r => {
      const opts: VariantOption[] = [];
      const uomById = new Map<string, string>();
      this.api.get<{ id: string; code: string }[]>('/uoms').subscribe(uoms => {
        uoms.forEach(u => uomById.set(u.id, u.code));
        for (const p of r.items || []) {
          for (const v of p.variants || []) {
            opts.push({
              id: v.id, sku: v.sku, name: p.name,
              uomCode: uomById.get(p.baseUomId) ?? '',
              cost: v.costPrice ?? 0
            });
          }
        }
        this.variants.set(opts);
        this.onVariantChange(this.variantId);
      });
    });
  }

  onVariantChange(id: string) {
    const v = this.variants().find(x => x.id === id);
    if (v && !this.unitCost) this.unitCost = v.cost;
  }

  canSubmit(): boolean {
    return !!this.warehouseId && !!this.variantId && !!this.reason
      && this.delta !== null && Number(this.delta) !== 0;
  }

  onBackdrop(_: MouseEvent) { this.cancel.emit(); }

  submit() {
    if (!this.canSubmit()) return;
    this.saving.set(true);
    this.error.set(null);
    const payload = {
      warehouseId: this.warehouseId,
      productVariantId: this.variantId,
      delta: Number(this.delta),
      unitCost: Number(this.unitCost) || 0,
      reason: this.reason
    };
    this.api.post('/inventory/adjustments', payload).subscribe({
      next: () => this.saved.emit(`Stock adjusted by ${payload.delta > 0 ? '+' : ''}${payload.delta}`),
      error: err => {
        this.error.set(err?.error?.detail || err?.error?.message || err?.error?.code || 'Adjustment failed');
        this.saving.set(false);
      }
    });
  }
}
