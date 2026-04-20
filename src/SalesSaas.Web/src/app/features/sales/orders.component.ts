import { Component, OnInit, inject, signal } from '@angular/core';
import { NgFor, NgIf, NgClass, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { HasPermissionDirective } from '../../core/has-permission.directive';
import { IconComponent } from '../../shared/icon.component';
import { NewOrderComponent } from './new-order.component';
import { OrderDetailComponent } from './order-detail.component';

interface SalesOrderRow {
  id: string; orderNo: string; status: string;
  totalAmount: number; currency: string;
  orderDate: string;
  customerName: string; customerCode: string; warehouseCode: string;
}

@Component({
  selector: 'app-orders',
  standalone: true,
  imports: [NgFor, NgIf, NgClass, DatePipe, DecimalPipe, FormsModule, HasPermissionDirective, IconComponent, NewOrderComponent, OrderDetailComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Sales orders</h1>
        <p class="muted">Track orders as they flow: Draft → Confirmed → Invoiced.</p>
      </div>
      <button *hasPermission="'sales.orders.create'" class="btn-primary" (click)="openNew()">
        <app-icon name="plus" [size]="16"/> New order
      </button>
    </div>

    <div class="filters">
      <div class="chips">
        <button class="chip" [class.active]="statusFilter() === ''" (click)="setStatus('')">All</button>
        <button class="chip" [class.active]="statusFilter() === 'Draft'" (click)="setStatus('Draft')">Draft</button>
        <button class="chip" [class.active]="statusFilter() === 'Confirmed'" (click)="setStatus('Confirmed')">Confirmed</button>
        <button class="chip" [class.active]="statusFilter() === 'Invoiced'" (click)="setStatus('Invoiced')">Invoiced</button>
        <button class="chip" [class.active]="statusFilter() === 'Cancelled'" (click)="setStatus('Cancelled')">Cancelled</button>
      </div>
      <div class="search">
        <app-icon name="shopping-cart" [size]="14"/>
        <input [(ngModel)]="searchText" (ngModelChange)="onSearchChange()" placeholder="Search order #, customer…"/>
      </div>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Order #</th>
            <th>Customer</th>
            <th>Warehouse</th>
            <th>Date</th>
            <th>Status</th>
            <th class="num">Total</th>
            <th style="width: 160px"></th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let o of orders()" class="row" (click)="openDetail(o.id)">
            <td><span class="code-inline">{{ o.orderNo }}</span></td>
            <td>
              <div>{{ o.customerName }}</div>
              <div class="muted code">{{ o.customerCode }}</div>
            </td>
            <td><span class="code-inline">{{ o.warehouseCode }}</span></td>
            <td class="muted">{{ o.orderDate | date:'mediumDate' }}</td>
            <td><span class="badge" [ngClass]="statusClass(o.status)">{{ o.status }}</span></td>
            <td class="num">{{ o.totalAmount | number:'1.2-2' }} <span class="currency">{{ o.currency }}</span></td>
            <td (click)="$event.stopPropagation()">
              <ng-container *ngIf="o.status === 'Draft'">
                <button *hasPermission="'sales.orders.confirm'" class="btn-secondary btn-sm" (click)="confirm(o)">
                  Confirm
                </button>
              </ng-container>
              <ng-container *ngIf="canInvoice(o.status)">
                <button *hasPermission="'billing.invoices.create'" class="btn-primary btn-sm" (click)="generateInvoice(o)">
                  <app-icon name="plus" [size]="12"/> Invoice
                </button>
              </ng-container>
            </td>
          </tr>
          <tr *ngIf="!orders().length">
            <td colspan="7" class="empty">
              <div class="empty-state">
                <app-icon name="shopping-cart" [size]="32"/>
                <div class="empty-title">No orders match these filters</div>
                <div class="empty-sub">Try clearing filters or create a new order.</div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div *ngIf="toast()" class="toast" [ngClass]="{ error: toastIsError() }">
      <app-icon [name]="toastIsError() ? 'x' : 'check'" [size]="16"/>
      <span>{{ toast() }}</span>
    </div>

    <app-new-order *ngIf="showModal()"
      (cancel)="showModal.set(false)"
      (created)="onCreated($event)"/>

    <app-order-detail *ngIf="detailId() as did"
      [orderId]="did"
      (close)="detailId.set(null)"
      (act)="onDetailAction($event)"/>
  `,
  styles: [`
    .page-hd { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 20px; gap: 16px; }
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }

    .filters { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 16px; flex-wrap: wrap; }
    .chips { display: flex; gap: 6px; }
    .chip {
      background: var(--bg-subtle); border: 1px solid var(--border);
      color: var(--text-muted); padding: 6px 14px; border-radius: 999px;
      font-size: 12px; font-weight: 500; cursor: pointer; transition: all 120ms;
    }
    .chip:hover { background: var(--gray-100); border-color: var(--gray-300); color: var(--text); }
    .chip.active { background: var(--brand-50, rgba(99,102,241,0.08)); border-color: rgba(99,102,241,0.3); color: #4338ca; }

    .search {
      display: flex; align-items: center; gap: 8px;
      background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: var(--r-sm); padding: 0 10px; min-width: 280px;
    }
    .search app-icon { color: var(--text-subtle); }
    .search input { border: 0; padding: 8px 0; font-size: 13px; flex: 1; background: transparent; outline: none; }

    .row { cursor: pointer; transition: background 100ms; }
    .row:hover { background: var(--gray-50, #fafafa); }

    .num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 500; }
    .currency { color: var(--text-muted); font-size: 12px; font-weight: 400; margin-left: 2px; }
    .code { font-family: var(--font-mono, monospace); font-size: 11px; }

    .btn-sm { padding: 4px 10px; font-size: 12px; margin-right: 4px; display: inline-flex; align-items: center; gap: 4px; }
    .empty-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 20px; }
    .empty-state app-icon { color: var(--text-subtle); }
    .empty-title { font-size: 15px; font-weight: 600; color: var(--text); }
    .empty-sub { color: var(--text-muted); font-size: 13px; }

    .badge.draft { background: var(--gray-100); color: var(--text-muted); }
    .badge.confirmed { background: rgba(59,130,246,0.12); color: #1e40af; }
    .badge.fulfilled, .badge.partiallyfulfilled { background: rgba(16,185,129,0.12); color: #047857; }
    .badge.invoiced { background: rgba(99,102,241,0.15); color: #4338ca; }
    .badge.cancelled { background: rgba(239,68,68,0.12); color: #b91c1c; }

    .toast {
      position: fixed; bottom: 24px; right: 24px;
      background: var(--gray-900); color: #e2e8f0;
      padding: 10px 14px; border-radius: var(--r-sm);
      display: flex; align-items: center; gap: 8px;
      box-shadow: var(--shadow-lg); font-size: 13px; z-index: 500;
    }
    .toast app-icon { color: var(--success-500); }
    .toast.error { background: var(--danger-700, #991b1b); }
    .toast.error app-icon { color: #fecaca; }
  `]
})
export class OrdersComponent implements OnInit {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly orders = signal<SalesOrderRow[]>([]);
  readonly showModal = signal(false);
  readonly detailId = signal<string | null>(null);
  readonly statusFilter = signal<string>('');
  readonly toast = signal<string | null>(null);
  readonly toastIsError = signal(false);

  searchText = '';
  private searchDebounce: any;

  ngOnInit() {
    this.refresh();
    if (this.route.snapshot.queryParamMap.get('new') === '1') this.showModal.set(true);
  }

  refresh() {
    const params: string[] = ['take=200'];
    if (this.statusFilter()) params.push(`status=${this.statusFilter()}`);
    if (this.searchText.trim()) params.push(`q=${encodeURIComponent(this.searchText.trim())}`);
    this.api.get<SalesOrderRow[]>(`/sales-orders?${params.join('&')}`).subscribe(r => this.orders.set(r));
  }

  setStatus(s: string) { this.statusFilter.set(s); this.refresh(); }

  onSearchChange() {
    clearTimeout(this.searchDebounce);
    this.searchDebounce = setTimeout(() => this.refresh(), 250);
  }

  openNew() { this.showModal.set(true); }
  openDetail(id: string) { this.detailId.set(id); }

  confirm(o: SalesOrderRow) {
    this.api.post(`/sales-orders/${o.id}/confirm`, {}).subscribe({
      next: () => { this.refresh(); this.flash(`Confirmed ${o.orderNo}`); },
      error: err => this.flash(err?.error?.detail || 'Failed to confirm', true)
    });
  }

  generateInvoice(o: SalesOrderRow) {
    this.api.post<any>(`/invoices/from-order/${o.id}`, {}).subscribe({
      next: inv => {
        this.refresh();
        this.flash(`Invoice ${inv.invoiceNo} created`);
        this.router.navigate(['/sales/invoices']);
      },
      error: err => this.flash(err?.error?.detail || err?.error?.code || 'Invoice creation failed', true)
    });
  }

  onDetailAction(ev: { type: 'confirm' | 'cancel' | 'invoice'; id: string }) {
    const pathMap: Record<string, { path: string; msg: string }> = {
      confirm: { path: `/sales-orders/${ev.id}/confirm`, msg: 'Confirmed' },
      cancel: { path: `/sales-orders/${ev.id}/cancel`, msg: 'Cancelled' }
    };
    if (ev.type === 'invoice') {
      this.api.post<any>(`/invoices/from-order/${ev.id}`, {}).subscribe({
        next: inv => {
          this.detailId.set(null);
          this.refresh();
          this.flash(`Invoice ${inv.invoiceNo} created`);
          this.router.navigate(['/sales/invoices']);
        },
        error: err => this.flash(err?.error?.detail || err?.error?.code || 'Invoice creation failed', true)
      });
      return;
    }
    const meta = pathMap[ev.type];
    this.api.post(meta.path, {}).subscribe({
      next: () => { this.detailId.set(null); this.refresh(); this.flash(meta.msg); },
      error: err => this.flash(err?.error?.detail || err?.error?.code || 'Action failed', true)
    });
  }

  onCreated(e: { id: string; orderNo: string }) {
    this.showModal.set(false);
    this.refresh();
    this.flash(`Order ${e.orderNo} created`);
  }

  canInvoice(status: string) { return status === 'Confirmed' || status === 'Fulfilled' || status === 'PartiallyFulfilled'; }
  statusClass(status: string): string { return status?.toLowerCase() || ''; }

  private flash(msg: string, isError = false) {
    this.toast.set(msg);
    this.toastIsError.set(isError);
    setTimeout(() => this.toast.set(null), 2600);
  }
}
