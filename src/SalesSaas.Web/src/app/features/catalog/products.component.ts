import { Component, OnInit, inject, signal } from '@angular/core';
import { NgFor, NgIf, NgClass, DecimalPipe } from '@angular/common';
import { ApiService } from '../../core/api.service';
import { HasPermissionDirective } from '../../core/has-permission.directive';
import { IconComponent } from '../../shared/icon.component';
import { ToastComponent } from '../../shared/modal.component';
import { NewProductComponent } from './new-product.component';

interface ProductRow {
  id: string; sku: string; name: string; status: string | number;
  variants: { sku: string; sellingPrice: number; currency: string }[];
}

@Component({
  selector: 'app-products',
  standalone: true,
  imports: [NgFor, NgIf, NgClass, DecimalPipe, HasPermissionDirective, IconComponent, NewProductComponent, ToastComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Products</h1>
        <p class="muted">Your catalog of goods for sale.</p>
      </div>
      <button *hasPermission="'catalog.products.manage'" class="btn-primary" (click)="showModal.set(true)">
        <app-icon name="plus" [size]="16"/> New product
      </button>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>SKU</th><th>Name</th><th class="num">Price</th><th>Status</th></tr>
        </thead>
        <tbody>
          <tr *ngFor="let p of products()">
            <td><span class="code-inline">{{ p.sku }}</span></td>
            <td>{{ p.name }}</td>
            <td class="num">{{ p.variants[0]?.sellingPrice | number:'1.2-2' }} <span class="muted">{{ p.variants[0]?.currency }}</span></td>
            <td><span class="badge" [ngClass]="statusClass(p.status)">{{ statusLabel(p.status) }}</span></td>
          </tr>
          <tr *ngIf="!products().length">
            <td colspan="4" class="empty">
              <div class="empty-state">
                <app-icon name="tag" [size]="32"/>
                <div class="empty-title">No products yet</div>
                <div class="empty-sub">Click <strong>New product</strong> to add your first.</div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <app-new-product *ngIf="showModal()" (cancel)="showModal.set(false)" (created)="onCreated($event)"/>
    <app-toast [message]="toast()"/>
  `,
  styles: [`
    .page-hd { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 24px; gap: 16px; }
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .empty-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 20px; }
    .empty-state app-icon { color: var(--text-subtle); }
    .empty-title { font-size: 15px; font-weight: 600; color: var(--text); }
    .empty-sub { color: var(--text-muted); font-size: 13px; }
  `]
})
export class ProductsComponent implements OnInit {
  private api = inject(ApiService);
  readonly products = signal<ProductRow[]>([]);
  readonly showModal = signal(false);
  readonly toast = signal<string | null>(null);

  ngOnInit() { this.refresh(); }
  refresh() { this.api.get<{ items: ProductRow[] }>('/products').subscribe(r => this.products.set(r.items || [])); }

  onCreated(e: { sku: string; name: string }) {
    this.showModal.set(false);
    this.refresh();
    this.toast.set(`Product ${e.sku} created`);
    setTimeout(() => this.toast.set(null), 2400);
  }

  statusLabel(s: string | number): string {
    if (typeof s === 'number') return s === 1 ? 'Active' : s === 2 ? 'Discontinued' : 'Draft';
    return s;
  }
  statusClass(s: string | number): string {
    const label = this.statusLabel(s).toLowerCase();
    return label === 'active' ? 'success' : label === 'discontinued' ? 'danger' : 'neutral';
  }
}
