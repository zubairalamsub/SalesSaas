import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgFor, NgIf, NgClass, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { IconComponent } from '../../shared/icon.component';

interface Movement {
  id: string;
  occurredAt: string;
  warehouseId: string;
  warehouseCode: string;
  productVariantId: string;
  sku: string;
  productName: string;
  uomCode: string;
  movementType: string;
  qty: number;
  unitCost: number;
  referenceType: string | null;
  referenceId: string | null;
}

interface WarehouseRef { id: string; code: string; name: string; }

@Component({
  selector: 'app-movements',
  standalone: true,
  imports: [NgFor, NgIf, NgClass, DatePipe, DecimalPipe, FormsModule, IconComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Stock movements</h1>
        <p class="muted">Every receipt, issue, transfer, adjustment, and reservation. Ordered newest first.</p>
      </div>
    </div>

    <div class="filters">
      <div class="field">
        <label>Warehouse</label>
        <select [(ngModel)]="warehouseFilter" (ngModelChange)="refresh()">
          <option value="">All warehouses</option>
          <option *ngFor="let w of warehouses()" [value]="w.id">{{ w.code }} — {{ w.name }}</option>
        </select>
      </div>
      <div class="field">
        <label>Show</label>
        <select [(ngModel)]="take" (ngModelChange)="refresh()">
          <option [value]="50">Last 50</option>
          <option [value]="100">Last 100</option>
          <option [value]="250">Last 250</option>
          <option [value]="500">Last 500</option>
        </select>
      </div>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>When</th>
            <th>Type</th>
            <th>Warehouse</th>
            <th>SKU</th>
            <th>Product</th>
            <th class="num">Qty</th>
            <th>Unit</th>
            <th class="num">Unit cost</th>
            <th>Reference</th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let m of rows()">
            <td class="muted">{{ m.occurredAt | date:'short' }}</td>
            <td><span class="badge" [ngClass]="typeClass(m.movementType)">{{ m.movementType }}</span></td>
            <td><span class="code-inline">{{ m.warehouseCode }}</span></td>
            <td><span class="code-inline">{{ m.sku }}</span></td>
            <td>{{ m.productName }}</td>
            <td class="num">{{ m.qty | number:'1.0-3' }}</td>
            <td><span class="uom-chip">{{ m.uomCode }}</span></td>
            <td class="num muted">{{ m.unitCost | number:'1.2-2' }}</td>
            <td class="muted">{{ m.referenceType || '—' }}</td>
          </tr>
          <tr *ngIf="!rows().length">
            <td colspan="9" class="empty">
              <div class="empty-state">
                <app-icon name="box" [size]="32"/>
                <div class="empty-title">No movements yet</div>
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

    .filters { display: flex; gap: 12px; margin-bottom: 16px; }
    .filters .field { display: flex; flex-direction: column; gap: 4px; min-width: 180px; }
    .filters label { font-size: 12px; color: var(--text-muted); font-weight: 500; }
    .filters select { padding: 7px 10px; font-size: 13px; }

    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .uom-chip {
      display: inline-block; background: var(--bg-subtle); color: var(--text-muted);
      padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 500;
      font-family: var(--font-mono, monospace); letter-spacing: 0.03em;
    }

    .badge.receipt, .badge.transfer { background: rgba(16, 185, 129, 0.12); color: #047857; }
    .badge.issue { background: rgba(239, 68, 68, 0.12); color: #b91c1c; }
    .badge.adjustment { background: rgba(245, 158, 11, 0.12); color: #b45309; }
    .badge.reservation { background: rgba(99, 102, 241, 0.12); color: #4338ca; }

    .empty-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 20px; }
    .empty-state app-icon { color: var(--text-subtle); }
    .empty-title { font-size: 15px; font-weight: 600; color: var(--text); }
  `]
})
export class MovementsComponent implements OnInit {
  private api = inject(ApiService);
  readonly rows = signal<Movement[]>([]);
  readonly warehouses = signal<WarehouseRef[]>([]);

  warehouseFilter = '';
  take: number = 100;

  ngOnInit() {
    this.api.get<WarehouseRef[]>('/warehouses').subscribe(r => this.warehouses.set(r));
    this.refresh();
  }

  refresh() {
    const params: string[] = [`take=${this.take}`];
    if (this.warehouseFilter) params.push(`warehouseId=${this.warehouseFilter}`);
    this.api.get<Movement[]>(`/inventory/movements?${params.join('&')}`).subscribe(r => this.rows.set(r));
  }

  typeClass(type: string): string {
    return type.toLowerCase();
  }
}
