import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgFor, NgIf, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { HasPermissionDirective } from '../../core/has-permission.directive';
import { IconComponent } from '../../shared/icon.component';
import { AdjustStockComponent } from './adjust-stock.component';

interface StockRow {
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  productVariantId: string;
  sku: string;
  productName: string;
  uomId: string;
  uomCode: string;
  onHand: number;
  reserved: number;
  available: number;
  movingAverageCost: number;
}

interface WarehouseRef { id: string; code: string; name: string; }

@Component({
  selector: 'app-stock',
  standalone: true,
  imports: [NgFor, NgIf, DecimalPipe, FormsModule, IconComponent, HasPermissionDirective, AdjustStockComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Stock levels</h1>
        <p class="muted">On-hand, reserved, and available quantities per warehouse. Units shown per product.</p>
      </div>
      <button *hasPermission="'inventory.stock.adjust'" class="btn-primary" (click)="openAdjust()">
        <app-icon name="plus" [size]="16"/> Adjust stock
      </button>
    </div>

    <div class="filters">
      <div class="field">
        <label>Warehouse</label>
        <select [(ngModel)]="warehouseFilter" (ngModelChange)="refresh()">
          <option value="">All warehouses</option>
          <option *ngFor="let w of warehouses()" [value]="w.id">{{ w.code }} — {{ w.name }}</option>
        </select>
      </div>
      <div class="field search">
        <label>Search</label>
        <input [(ngModel)]="searchText" placeholder="SKU, product name, or warehouse"/>
      </div>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Warehouse</th>
            <th>SKU</th>
            <th>Product</th>
            <th>Unit</th>
            <th class="num">On-hand</th>
            <th class="num">Reserved</th>
            <th class="num">Available</th>
            <th class="num">Avg cost</th>
            <th style="width: 100px"></th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let s of filtered()">
            <td><span class="code-inline">{{ s.warehouseCode }}</span> <span class="muted">{{ s.warehouseName }}</span></td>
            <td><span class="code-inline">{{ s.sku }}</span></td>
            <td>{{ s.productName }}</td>
            <td><span class="uom-chip">{{ s.uomCode }}</span></td>
            <td class="num">{{ s.onHand | number:'1.0-3' }}</td>
            <td class="num muted">{{ s.reserved | number:'1.0-3' }}</td>
            <td class="num"><strong [class.low]="s.available <= 0">{{ s.available | number:'1.0-3' }}</strong></td>
            <td class="num muted">{{ s.movingAverageCost | number:'1.2-2' }}</td>
            <td>
              <button *hasPermission="'inventory.stock.adjust'" class="btn-secondary btn-sm" (click)="openAdjust(s)">
                Adjust
              </button>
            </td>
          </tr>
          <tr *ngIf="!filtered().length">
            <td colspan="9" class="empty">
              <div class="empty-state">
                <app-icon name="box" [size]="32"/>
                <div class="empty-title">No stock data</div>
                <div class="empty-sub">Adjust stock or receive via a purchase order to populate this list.</div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div *ngIf="toast()" class="toast" role="status">
      <app-icon name="check" [size]="16"/>
      <span>{{ toast() }}</span>
    </div>

    <app-adjust-stock *ngIf="showAdjust()"
      [initialWarehouseId]="selectedRow()?.warehouseId ?? null"
      [initialVariantId]="selectedRow()?.productVariantId ?? null"
      [warehouses]="warehouses()"
      (cancel)="showAdjust.set(false)"
      (saved)="onAdjusted($event)"/>
  `,
  styles: [`
    .page-hd { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 20px; gap: 16px; }
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }

    .filters { display: flex; gap: 12px; margin-bottom: 16px; }
    .filters .field { display: flex; flex-direction: column; gap: 4px; min-width: 220px; }
    .filters .field.search { flex: 1; }
    .filters label { font-size: 12px; color: var(--text-muted); font-weight: 500; }
    .filters input, .filters select { padding: 7px 10px; font-size: 13px; }

    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .num.low, strong.low { color: var(--danger-600); }

    .uom-chip {
      display: inline-block; background: var(--bg-subtle); color: var(--text-muted);
      padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 500;
      font-family: var(--font-mono, monospace); letter-spacing: 0.03em;
    }

    .btn-sm { padding: 5px 10px; font-size: 13px; }
    .empty-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 20px; }
    .empty-state app-icon { color: var(--text-subtle); }
    .empty-title { font-size: 15px; font-weight: 600; color: var(--text); }
    .empty-sub { color: var(--text-muted); font-size: 13px; }

    .toast {
      position: fixed; bottom: 24px; right: 24px;
      background: var(--gray-900); color: #e2e8f0;
      padding: 10px 14px; border-radius: var(--r-sm);
      display: flex; align-items: center; gap: 8px;
      box-shadow: var(--shadow-lg); font-size: 13px; z-index: 500;
    }
    .toast app-icon { color: var(--success-500); }
  `]
})
export class StockComponent implements OnInit {
  private api = inject(ApiService);
  readonly rows = signal<StockRow[]>([]);
  readonly warehouses = signal<WarehouseRef[]>([]);
  readonly showAdjust = signal(false);
  readonly selectedRow = signal<StockRow | null>(null);
  readonly toast = signal<string | null>(null);

  warehouseFilter = '';
  searchText = '';

  readonly filtered = computed(() => {
    const term = this.searchText.trim().toLowerCase();
    if (!term) return this.rows();
    return this.rows().filter(r =>
      r.sku.toLowerCase().includes(term) ||
      r.productName.toLowerCase().includes(term) ||
      r.warehouseCode.toLowerCase().includes(term) ||
      r.warehouseName.toLowerCase().includes(term));
  });

  ngOnInit() {
    this.api.get<WarehouseRef[]>('/warehouses').subscribe(r => this.warehouses.set(r));
    this.refresh();
  }

  refresh() {
    const qs = this.warehouseFilter ? `?warehouseId=${this.warehouseFilter}` : '';
    this.api.get<StockRow[]>(`/inventory/stock${qs}`).subscribe(r => this.rows.set(r));
  }

  openAdjust(row?: StockRow) {
    this.selectedRow.set(row ?? null);
    this.showAdjust.set(true);
  }

  onAdjusted(msg: string) {
    this.showAdjust.set(false);
    this.refresh();
    this.flash(msg);
  }

  private flash(msg: string) {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(null), 2400);
  }
}
