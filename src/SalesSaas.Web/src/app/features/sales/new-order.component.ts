import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { NgFor, NgIf, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { IconComponent } from '../../shared/icon.component';

interface Customer { id: string; code: string; name: string; }
interface Warehouse { id: string; code: string; name: string; }
interface VariantOption { id: string; sku: string; name: string; sellingPrice: number; currency: string; }

interface LineDraft {
  variantId: string;
  sku: string;
  name: string;
  qty: number;
  unitPrice: number;
  discountPct: number;
  taxPct: number;
}

@Component({
  selector: 'app-new-order',
  standalone: true,
  imports: [NgFor, NgIf, FormsModule, DecimalPipe, IconComponent],
  template: `
    <div class="overlay" (click)="onBackdrop($event)">
      <div class="modal" (click)="$event.stopPropagation()">
        <header class="modal-hd">
          <div>
            <h2>New sales order</h2>
            <p class="muted">Create a draft order. Confirming it will reserve stock.</p>
          </div>
          <button type="button" class="icon-close" (click)="cancel.emit()" aria-label="Close">
            <app-icon name="x" [size]="18"/>
          </button>
        </header>

        <div class="modal-body">
          <div class="row-2">
            <div class="field">
              <label>Customer <span class="req">*</span></label>
              <select [(ngModel)]="customerId" name="customer">
                <option value="">Select a customer…</option>
                <option *ngFor="let c of customers()" [value]="c.id">{{ c.code }} — {{ c.name }}</option>
              </select>
            </div>
            <div class="field">
              <label>Warehouse <span class="req">*</span></label>
              <select [(ngModel)]="warehouseId" name="warehouse">
                <option value="">Select a warehouse…</option>
                <option *ngFor="let w of warehouses()" [value]="w.id">{{ w.code }} — {{ w.name }}</option>
              </select>
            </div>
          </div>

          <div class="lines-header">
            <h3>Lines</h3>
            <button type="button" class="btn-secondary btn-sm" (click)="addLine()">
              <app-icon name="plus" [size]="14"/> Add line
            </button>
          </div>

          <div class="lines">
            <div *ngIf="!lines().length" class="empty-lines">
              No lines yet. Click <strong>Add line</strong> to get started.
            </div>
            <div class="line" *ngFor="let line of lines(); let i = index">
              <select [ngModel]="line.variantId" (ngModelChange)="pickVariant(i, $event)" [name]="'variant-' + i" [attr.name]="'variant-' + i">
                <option value="">Select product…</option>
                <option *ngFor="let v of variants()" [value]="v.id">{{ v.sku }} — {{ v.name }}</option>
              </select>
              <input type="number" [(ngModel)]="line.qty" [name]="'qty-' + i" [attr.name]="'qty-' + i" min="1" step="1" placeholder="Qty"/>
              <input type="number" [(ngModel)]="line.unitPrice" [name]="'price-' + i" [attr.name]="'price-' + i" min="0" step="0.01" placeholder="Unit price"/>
              <input type="number" [(ngModel)]="line.discountPct" [name]="'disc-' + i" [attr.name]="'disc-' + i" min="0" max="100" step="0.1" placeholder="Disc %"/>
              <input type="number" [(ngModel)]="line.taxPct" [name]="'tax-' + i" [attr.name]="'tax-' + i" min="0" max="100" step="0.1" placeholder="Tax %"/>
              <div class="line-total">{{ lineTotal(line) | number:'1.2-2' }}</div>
              <button type="button" class="icon-close" (click)="removeLine(i)"><app-icon name="x" [size]="14"/></button>
            </div>
          </div>

          <div class="totals" *ngIf="lines().length">
            <div class="total-row"><span>Subtotal</span><strong>{{ subtotal() | number:'1.2-2' }}</strong></div>
            <div class="total-row"><span>Discount</span><strong class="neg">−{{ discountTotal() | number:'1.2-2' }}</strong></div>
            <div class="total-row"><span>Tax</span><strong>{{ taxTotal() | number:'1.2-2' }}</strong></div>
            <div class="total-row grand"><span>Total</span><strong>{{ grandTotal() | number:'1.2-2' }} USD</strong></div>
          </div>

          <div class="err" *ngIf="error()">
            <app-icon name="x" [size]="14"/><span>{{ error() }}</span>
          </div>
        </div>

        <footer class="modal-ft">
          <button type="button" class="btn-ghost" (click)="cancel.emit()">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="saving() || !canSubmit()" (click)="submit()">
            <span *ngIf="!saving()">Create order</span>
            <span *ngIf="saving()">Creating…</span>
          </button>
        </footer>
      </div>
    </div>
  `,
  styles: [`
    .overlay {
      position: fixed; inset: 0; background: rgba(15, 23, 42, 0.5);
      display: grid; place-items: center; padding: 24px; z-index: 1000;
      animation: fade 180ms ease;
    }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    .modal {
      background: var(--bg-surface);
      border-radius: var(--r-lg);
      box-shadow: var(--shadow-xl);
      width: 100%; max-width: 880px;
      max-height: 90vh;
      display: grid; grid-template-rows: auto 1fr auto;
      overflow: hidden;
      animation: pop 200ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    @keyframes pop {
      from { transform: translateY(16px) scale(0.98); opacity: 0; }
      to   { transform: translateY(0)    scale(1);    opacity: 1; }
    }
    .modal-hd { display: flex; justify-content: space-between; align-items: flex-start; padding: 24px; border-bottom: 1px solid var(--border); }
    .modal-hd h2 { margin: 0 0 4px; }
    .modal-hd p { margin: 0; }
    .modal-body { padding: 24px; overflow: auto; display: flex; flex-direction: column; gap: 16px; }
    .modal-ft { padding: 16px 24px; display: flex; justify-content: flex-end; gap: 8px; border-top: 1px solid var(--border); background: var(--bg-subtle); }

    .icon-close {
      background: transparent; border: 0; color: var(--text-muted);
      padding: 6px; border-radius: var(--r-sm); cursor: pointer;
      display: inline-flex;
    }
    .icon-close:hover { background: var(--gray-100); color: var(--text); transform: none; box-shadow: none; }

    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field label { font-size: 12px; font-weight: 500; color: var(--text-muted); }
    .req { color: var(--danger-500); }

    .lines-header { display: flex; justify-content: space-between; align-items: center; margin-top: 4px; }
    .lines-header h3 { margin: 0; color: var(--text-muted); font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; }
    .btn-sm { padding: 5px 10px; font-size: 13px; }

    .lines { display: flex; flex-direction: column; gap: 8px; }
    .empty-lines {
      background: var(--bg-subtle); border: 1px dashed var(--border);
      padding: 24px; text-align: center; color: var(--text-muted);
      border-radius: var(--r-sm); font-size: 13px;
    }
    .line {
      display: grid;
      grid-template-columns: 2fr 80px 110px 80px 80px 90px 28px;
      gap: 8px; align-items: center;
    }
    .line input, .line select { padding: 7px 10px; font-size: 13px; }
    .line-total { text-align: right; font-variant-numeric: tabular-nums; font-weight: 500; }

    .totals { margin-top: 8px; padding-top: 16px; border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 4px; align-items: flex-end; }
    .total-row { display: flex; gap: 20px; min-width: 220px; justify-content: space-between; font-size: 13px; }
    .total-row.grand { font-size: 15px; margin-top: 4px; padding-top: 8px; border-top: 1px solid var(--gray-100); }
    .total-row .neg { color: var(--danger-600); }

    .err {
      display: flex; align-items: center; gap: 8px;
      color: var(--danger-600); background: var(--danger-50);
      padding: 10px 12px; border-radius: var(--r-sm); font-size: 13px;
    }
  `]
})
export class NewOrderComponent implements OnInit {
  private api = inject(ApiService);

  @Output() cancel = new EventEmitter<void>();
  @Output() created = new EventEmitter<{ id: string; orderNo: string }>();

  customers = signal<Customer[]>([]);
  warehouses = signal<Warehouse[]>([]);
  variants = signal<VariantOption[]>([]);

  customerId = '';
  warehouseId = '';
  lines = signal<LineDraft[]>([]);
  saving = signal(false);
  error = signal<string | null>(null);

  ngOnInit() {
    this.api.get<Customer[]>('/customers').subscribe(r => this.customers.set(r));
    this.api.get<Warehouse[]>('/warehouses').subscribe(r => {
      this.warehouses.set(r);
      if (r.length && !this.warehouseId) this.warehouseId = r[0].id;
    });
    this.api.get<{ items: any[] }>('/products').subscribe(r => {
      const opts: VariantOption[] = [];
      for (const p of r.items || []) {
        for (const v of p.variants || []) {
          opts.push({ id: v.id, sku: v.sku, name: p.name, sellingPrice: v.sellingPrice, currency: v.currency });
        }
      }
      this.variants.set(opts);
    });
  }

  addLine() {
    this.lines.update(xs => [...xs, { variantId: '', sku: '', name: '', qty: 1, unitPrice: 0, discountPct: 0, taxPct: 0 }]);
  }

  removeLine(i: number) {
    this.lines.update(xs => xs.filter((_, idx) => idx !== i));
  }

  pickVariant(i: number, variantId: string) {
    const v = this.variants().find(x => x.id === variantId);
    this.lines.update(xs => xs.map((l, idx) => idx === i
      ? { ...l, variantId, sku: v?.sku ?? '', name: v?.name ?? '', unitPrice: v?.sellingPrice ?? l.unitPrice }
      : l));
  }

  lineTotal(l: LineDraft): number {
    const sub = (l.qty || 0) * (l.unitPrice || 0);
    const afterDisc = sub - sub * ((l.discountPct || 0) / 100);
    return Math.round((afterDisc + afterDisc * ((l.taxPct || 0) / 100)) * 100) / 100;
  }
  subtotal(): number { return this.lines().reduce((s, l) => s + (l.qty || 0) * (l.unitPrice || 0), 0); }
  discountTotal(): number { return this.lines().reduce((s, l) => s + (l.qty || 0) * (l.unitPrice || 0) * ((l.discountPct || 0) / 100), 0); }
  taxTotal(): number {
    return this.lines().reduce((s, l) => {
      const sub = (l.qty || 0) * (l.unitPrice || 0);
      const afterDisc = sub - sub * ((l.discountPct || 0) / 100);
      return s + afterDisc * ((l.taxPct || 0) / 100);
    }, 0);
  }
  grandTotal(): number { return this.subtotal() - this.discountTotal() + this.taxTotal(); }

  canSubmit(): boolean {
    return !!this.customerId && !!this.warehouseId
      && this.lines().length > 0
      && this.lines().every(l => l.variantId && l.qty > 0 && l.unitPrice >= 0);
  }

  onBackdrop(_: MouseEvent) { this.cancel.emit(); }

  submit() {
    if (!this.canSubmit()) return;
    this.saving.set(true);
    this.error.set(null);
    const idempotencyKey = `ui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const payload = {
      customerId: this.customerId,
      warehouseId: this.warehouseId,
      currency: 'USD',
      lines: this.lines().map(l => ({
        productVariantId: l.variantId,
        qty: Number(l.qty),
        unitPrice: Number(l.unitPrice),
        discountPct: Number(l.discountPct) || 0,
        taxPct: Number(l.taxPct) || 0
      }))
    };
    this.api.post<any>('/sales-orders', payload, { 'Idempotency-Key': idempotencyKey }).subscribe({
      next: r => {
        const dto = r?.value ?? r;
        this.created.emit({ id: dto.id, orderNo: dto.orderNo });
      },
      error: err => {
        const body = err?.error;
        this.error.set(body?.detail || body?.message || body?.code || 'Failed to create order');
        this.saving.set(false);
      }
    });
  }
}
