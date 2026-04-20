import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { NgFor, NgIf, NgClass, DatePipe, DecimalPipe } from '@angular/common';
import { ApiService } from '../../core/api.service';
import { HasPermissionDirective } from '../../core/has-permission.directive';
import { IconComponent } from '../../shared/icon.component';

interface OrderLine {
  id: string; productVariantId: string; sku: string; productName: string; uomCode: string;
  qty: number; unitPrice: number; discountPct: number; taxPct: number; lineTotal: number;
}
interface OrderDetail {
  id: string; orderNo: string; status: string; currency: string;
  orderDate: string;
  customerId: string; customerName: string; customerCode: string;
  warehouseId: string; warehouseCode: string; warehouseName: string;
  subTotal: number; discountTotal: number; taxTotal: number; totalAmount: number;
  lines: OrderLine[];
}

@Component({
  selector: 'app-order-detail',
  standalone: true,
  imports: [NgFor, NgIf, NgClass, DatePipe, DecimalPipe, HasPermissionDirective, IconComponent],
  template: `
    <div class="drawer-backdrop" (click)="close.emit()">
      <div class="drawer" (click)="$event.stopPropagation()">
        <header class="drawer-hd">
          <div>
            <h2 *ngIf="order() as o">{{ o.orderNo }}</h2>
            <div *ngIf="order() as o" class="meta">
              <span class="badge" [ngClass]="statusClass(o.status)">{{ o.status }}</span>
              <span class="muted">{{ o.orderDate | date:'medium' }}</span>
            </div>
          </div>
          <button class="icon-close" (click)="close.emit()"><app-icon name="x" [size]="18"/></button>
        </header>

        <div class="drawer-body" *ngIf="order() as o; else loading">
          <section class="grid-2">
            <div class="info-card">
              <div class="info-label">Customer</div>
              <div class="info-value"><strong>{{ o.customerName }}</strong></div>
              <div class="info-sub"><span class="code-inline">{{ o.customerCode }}</span></div>
            </div>
            <div class="info-card">
              <div class="info-label">Warehouse</div>
              <div class="info-value"><span class="code-inline">{{ o.warehouseCode }}</span> {{ o.warehouseName }}</div>
            </div>
          </section>

          <section>
            <h3>Lines</h3>
            <table class="data-table compact">
              <thead>
                <tr>
                  <th>SKU</th><th>Product</th><th>Unit</th>
                  <th class="num">Qty</th><th class="num">Unit price</th>
                  <th class="num">Disc %</th><th class="num">Tax %</th>
                  <th class="num">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let l of o.lines">
                  <td><span class="code-inline">{{ l.sku }}</span></td>
                  <td>{{ l.productName }}</td>
                  <td><span class="uom-chip">{{ l.uomCode }}</span></td>
                  <td class="num">{{ l.qty | number:'1.0-3' }}</td>
                  <td class="num">{{ l.unitPrice | number:'1.2-2' }}</td>
                  <td class="num muted">{{ l.discountPct | number:'1.0-2' }}</td>
                  <td class="num muted">{{ l.taxPct | number:'1.0-2' }}</td>
                  <td class="num"><strong>{{ l.lineTotal | number:'1.2-2' }}</strong></td>
                </tr>
              </tbody>
            </table>
          </section>

          <section class="totals">
            <div class="total-row"><span>Subtotal</span><strong>{{ o.subTotal | number:'1.2-2' }}</strong></div>
            <div class="total-row"><span>Discount</span><strong class="neg">−{{ o.discountTotal | number:'1.2-2' }}</strong></div>
            <div class="total-row"><span>Tax</span><strong>{{ o.taxTotal | number:'1.2-2' }}</strong></div>
            <div class="total-row grand"><span>Total</span><strong>{{ o.totalAmount | number:'1.2-2' }} {{ o.currency }}</strong></div>
          </section>
        </div>
        <ng-template #loading><div class="drawer-body"><p class="muted">Loading…</p></div></ng-template>

        <footer class="drawer-ft" *ngIf="order() as o">
          <button class="btn-ghost" (click)="close.emit()">Close</button>
          <ng-container *ngIf="o.status === 'Draft'">
            <button *hasPermission="'sales.orders.confirm'" class="btn-secondary" (click)="act.emit({ type: 'confirm', id: o.id })">
              Confirm
            </button>
          </ng-container>
          <ng-container *ngIf="canCancel(o.status)">
            <button *hasPermission="'sales.orders.cancel'" class="btn-ghost danger" (click)="act.emit({ type: 'cancel', id: o.id })">
              Cancel order
            </button>
          </ng-container>
          <ng-container *ngIf="canInvoice(o.status)">
            <button *hasPermission="'billing.invoices.create'" class="btn-primary" (click)="act.emit({ type: 'invoice', id: o.id })">
              <app-icon name="plus" [size]="14"/> Generate invoice
            </button>
          </ng-container>
        </footer>
      </div>
    </div>
  `,
  styles: [`
    .drawer-backdrop {
      position: fixed; inset: 0; background: rgba(15,23,42,0.5);
      display: flex; justify-content: flex-end; z-index: 1000;
    }
    .drawer {
      width: 100%; max-width: 860px; background: var(--bg-surface);
      display: grid; grid-template-rows: auto 1fr auto; height: 100%;
      box-shadow: var(--shadow-xl);
      animation: slide-in 200ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    @keyframes slide-in { from { transform: translateX(40px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }

    .drawer-hd { display: flex; justify-content: space-between; align-items: flex-start; padding: 20px 28px; border-bottom: 1px solid var(--border); }
    .drawer-hd h2 { margin: 0 0 6px; }
    .meta { display: flex; gap: 10px; align-items: center; font-size: 12px; }
    .icon-close { background: transparent; border: 0; color: var(--text-muted); padding: 6px; border-radius: var(--r-sm); cursor: pointer; display: inline-flex; }

    .drawer-body { padding: 24px 28px; overflow: auto; display: flex; flex-direction: column; gap: 24px; }
    .drawer-ft { padding: 14px 28px; display: flex; gap: 8px; justify-content: flex-end; border-top: 1px solid var(--border); background: var(--bg-subtle); }
    .btn-ghost.danger { color: var(--danger-600); }
    .btn-ghost.danger:hover { background: var(--danger-50); }

    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    .info-card { background: var(--bg-subtle); border-radius: var(--r-sm); padding: 12px 14px; }
    .info-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); margin-bottom: 4px; }
    .info-value { font-size: 14px; }
    .info-sub { margin-top: 4px; font-size: 12px; color: var(--text-muted); }

    h3 { margin: 0 0 10px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); }
    .compact td, .compact th { padding: 8px 10px; font-size: 12px; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .uom-chip { display: inline-block; background: var(--bg-subtle); color: var(--text-muted); padding: 2px 8px; border-radius: 999px; font-size: 11px; font-family: var(--font-mono, monospace); }

    .totals { border-top: 1px solid var(--border); padding-top: 16px; display: flex; flex-direction: column; gap: 4px; align-items: flex-end; }
    .total-row { display: flex; gap: 24px; min-width: 280px; justify-content: space-between; font-size: 13px; }
    .total-row.grand { font-size: 16px; margin-top: 4px; padding-top: 8px; border-top: 1px solid var(--gray-100); }
    .total-row .neg { color: var(--danger-600); }

    .badge.draft { background: var(--gray-100); color: var(--text-muted); }
    .badge.confirmed { background: rgba(59,130,246,0.12); color: #1e40af; }
    .badge.fulfilled { background: rgba(16,185,129,0.12); color: #047857; }
    .badge.invoiced { background: rgba(99,102,241,0.15); color: #4338ca; }
    .badge.cancelled { background: rgba(239,68,68,0.12); color: #b91c1c; }
  `]
})
export class OrderDetailComponent implements OnInit {
  private api = inject(ApiService);
  @Input({ required: true }) orderId!: string;
  @Output() close = new EventEmitter<void>();
  @Output() act = new EventEmitter<{ type: 'confirm' | 'cancel' | 'invoice'; id: string }>();

  readonly order = signal<OrderDetail | null>(null);

  ngOnInit() {
    this.api.get<OrderDetail>(`/sales-orders/${this.orderId}`).subscribe(r => this.order.set(r));
  }

  canCancel(status: string) { return status === 'Draft' || status === 'Confirmed' || status === 'PartiallyFulfilled'; }
  canInvoice(status: string) { return status === 'Confirmed' || status === 'Fulfilled' || status === 'PartiallyFulfilled'; }
  statusClass(status: string) { return status.toLowerCase(); }
}
