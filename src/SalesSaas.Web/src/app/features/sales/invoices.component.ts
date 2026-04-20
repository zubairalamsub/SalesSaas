import { Component, OnInit, inject, signal } from '@angular/core';
import { NgFor, NgIf, NgClass, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { HasPermissionDirective } from '../../core/has-permission.directive';
import { IconComponent } from '../../shared/icon.component';
import { InvoiceDetailComponent } from './invoice-detail.component';

interface InvoiceRow {
  id: string; invoiceNo: string; status: string;
  total: number; paid: number; balance: number;
  invoiceDate: string; dueDate: string; currency: string;
  customerName: string; customerCode: string; orderNo: string | null;
}

@Component({
  selector: 'app-invoices',
  standalone: true,
  imports: [NgFor, NgIf, NgClass, DatePipe, DecimalPipe, FormsModule, HasPermissionDirective, IconComponent, InvoiceDetailComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Invoices</h1>
        <p class="muted">Generated from sales orders. Track balance, record payments, void when needed.</p>
      </div>
    </div>

    <div class="filters">
      <div class="chips">
        <button class="chip" [class.active]="statusFilter() === ''" (click)="setStatus('')">All</button>
        <button class="chip" [class.active]="statusFilter() === 'Draft'" (click)="setStatus('Draft')">Draft</button>
        <button class="chip" [class.active]="statusFilter() === 'Posted'" (click)="setStatus('Posted')">Posted</button>
        <button class="chip" [class.active]="statusFilter() === 'PartiallyPaid'" (click)="setStatus('PartiallyPaid')">Partial</button>
        <button class="chip" [class.active]="statusFilter() === 'Paid'" (click)="setStatus('Paid')">Paid</button>
        <button class="chip" [class.active]="statusFilter() === 'Void'" (click)="setStatus('Void')">Void</button>
      </div>
      <div class="search">
        <app-icon name="shopping-cart" [size]="14"/>
        <input [(ngModel)]="searchText" (ngModelChange)="onSearchChange()" placeholder="Search invoice #, customer…"/>
      </div>
    </div>

    <div class="summary" *ngIf="summary() as s">
      <div class="stat"><div class="stat-label">Outstanding</div><div class="stat-value">{{ s.outstanding | number:'1.2-2' }}</div></div>
      <div class="stat"><div class="stat-label">Collected</div><div class="stat-value">{{ s.collected | number:'1.2-2' }}</div></div>
      <div class="stat"><div class="stat-label">Overdue</div><div class="stat-value warn">{{ s.overdue | number:'1.2-2' }}</div></div>
      <div class="stat"><div class="stat-label">Invoices</div><div class="stat-value">{{ s.count }}</div></div>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Invoice #</th>
            <th>Customer</th>
            <th>Order</th>
            <th>Issued</th>
            <th>Due</th>
            <th>Status</th>
            <th class="num">Total</th>
            <th class="num">Balance</th>
            <th style="width: 180px"></th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let i of invoices()" class="row" (click)="openDetail(i.id)">
            <td><span class="code-inline">{{ i.invoiceNo }}</span></td>
            <td>
              <div>{{ i.customerName }}</div>
              <div class="muted code">{{ i.customerCode }}</div>
            </td>
            <td class="muted"><span *ngIf="i.orderNo" class="code-inline">{{ i.orderNo }}</span><span *ngIf="!i.orderNo">—</span></td>
            <td class="muted">{{ i.invoiceDate | date:'mediumDate' }}</td>
            <td [class.overdue]="isOverdue(i)">{{ i.dueDate | date:'mediumDate' }}</td>
            <td><span class="badge" [ngClass]="statusClass(i.status)">{{ i.status }}</span></td>
            <td class="num">{{ i.total | number:'1.2-2' }}</td>
            <td class="num"><strong [class.danger]="i.balance > 0">{{ i.balance | number:'1.2-2' }}</strong></td>
            <td (click)="$event.stopPropagation()">
              <ng-container *ngIf="i.status === 'Draft'">
                <button *hasPermission="'billing.invoices.create'" class="btn-secondary btn-sm" (click)="post(i)">Post</button>
              </ng-container>
              <ng-container *ngIf="canRecordPayment(i)">
                <button *hasPermission="'billing.payments.record'" class="btn-primary btn-sm" (click)="openPayment(i)">Record payment</button>
              </ng-container>
            </td>
          </tr>
          <tr *ngIf="!invoices().length">
            <td colspan="9" class="empty">
              <div class="empty-state">
                <app-icon name="credit-card" [size]="32"/>
                <div class="empty-title">No invoices match these filters</div>
                <div class="empty-sub">Generate an invoice from a confirmed sales order to get started.</div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Payment modal -->
    <div *ngIf="paymentFor() as inv" class="overlay" (click)="closePayment()">
      <div class="modal" (click)="$event.stopPropagation()">
        <header class="modal-hd">
          <h2>Record payment for {{ inv.invoiceNo }}</h2>
          <button class="icon-close" (click)="closePayment()"><app-icon name="x" [size]="18"/></button>
        </header>
        <div class="modal-body">
          <div class="balance-hint">
            Balance due: <strong>{{ inv.balance | number:'1.2-2' }} {{ inv.currency }}</strong>
          </div>
          <div class="row-2">
            <div class="field">
              <label>Amount <span class="req">*</span></label>
              <input type="number" [(ngModel)]="payment.amount" [max]="inv.balance" step="0.01" min="0.01"/>
            </div>
            <div class="field">
              <label>Method <span class="req">*</span></label>
              <select [(ngModel)]="payment.method">
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
                <option value="BankTransfer">Bank transfer</option>
                <option value="Cheque">Cheque</option>
                <option value="MobileMoney">Mobile money</option>
              </select>
            </div>
          </div>
          <div class="err" *ngIf="paymentError()">
            <app-icon name="x" [size]="14"/><span>{{ paymentError() }}</span>
          </div>
        </div>
        <footer class="modal-ft">
          <button class="btn-ghost" (click)="closePayment()">Cancel</button>
          <button class="btn-primary" [disabled]="savingPayment() || !payment.amount" (click)="submitPayment()">
            <span *ngIf="!savingPayment()">Save payment</span>
            <span *ngIf="savingPayment()">Saving…</span>
          </button>
        </footer>
      </div>
    </div>

    <app-invoice-detail *ngIf="detailId() as did"
      [invoiceId]="did"
      (close)="detailId.set(null)"
      (act)="onDetailAction($event)"/>

    <div *ngIf="toast()" class="toast" [ngClass]="{ error: toastIsError() }">
      <app-icon [name]="toastIsError() ? 'x' : 'check'" [size]="16"/>
      <span>{{ toast() }}</span>
    </div>
  `,
  styles: [`
    .page-hd { margin-bottom: 20px; }
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }

    .filters { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 16px; flex-wrap: wrap; }
    .chips { display: flex; gap: 6px; }
    .chip { background: var(--bg-subtle); border: 1px solid var(--border); color: var(--text-muted); padding: 6px 14px; border-radius: 999px; font-size: 12px; font-weight: 500; cursor: pointer; transition: all 120ms; }
    .chip:hover { background: var(--gray-100); border-color: var(--gray-300); color: var(--text); }
    .chip.active { background: rgba(99,102,241,0.08); border-color: rgba(99,102,241,0.3); color: #4338ca; }

    .search { display: flex; align-items: center; gap: 8px; background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--r-sm); padding: 0 10px; min-width: 280px; }
    .search app-icon { color: var(--text-subtle); }
    .search input { border: 0; padding: 8px 0; font-size: 13px; flex: 1; background: transparent; outline: none; }

    .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }
    .stat { background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--r-md); padding: 12px 16px; }
    .stat-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); margin-bottom: 6px; }
    .stat-value { font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
    .stat-value.warn { color: var(--danger-600); }

    .row { cursor: pointer; transition: background 100ms; }
    .row:hover { background: var(--gray-50, #fafafa); }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .num strong.danger { color: var(--danger-600); }
    .overdue { color: var(--danger-600); font-weight: 500; }
    .code { font-family: var(--font-mono, monospace); font-size: 11px; }

    .btn-sm { padding: 4px 10px; font-size: 12px; margin-right: 4px; }

    .badge.draft { background: var(--gray-100); color: var(--text-muted); }
    .badge.posted { background: rgba(59,130,246,0.12); color: #1e40af; }
    .badge.partiallypaid { background: rgba(245,158,11,0.12); color: #b45309; }
    .badge.paid { background: rgba(16,185,129,0.12); color: #047857; }
    .badge.void { background: rgba(239,68,68,0.12); color: #b91c1c; }
    .badge.overdue { background: rgba(239,68,68,0.12); color: #b91c1c; }

    .empty-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 20px; }
    .empty-state app-icon { color: var(--text-subtle); }
    .empty-title { font-size: 15px; font-weight: 600; }
    .empty-sub { color: var(--text-muted); font-size: 13px; }

    .overlay { position: fixed; inset: 0; background: rgba(15,23,42,0.5); display: grid; place-items: center; padding: 24px; z-index: 1200; }
    .modal { background: var(--bg-surface); border-radius: var(--r-lg); box-shadow: var(--shadow-xl); width: 100%; max-width: 520px; display: grid; grid-template-rows: auto 1fr auto; overflow: hidden; }
    .modal-hd { display: flex; justify-content: space-between; align-items: center; padding: 18px 24px; border-bottom: 1px solid var(--border); }
    .modal-hd h2 { margin: 0; font-size: 18px; }
    .modal-body { padding: 20px 24px; display: flex; flex-direction: column; gap: 14px; }
    .modal-ft { padding: 14px 24px; display: flex; justify-content: flex-end; gap: 8px; border-top: 1px solid var(--border); background: var(--bg-subtle); }
    .icon-close { background: transparent; border: 0; color: var(--text-muted); padding: 6px; border-radius: var(--r-sm); cursor: pointer; display: inline-flex; }
    .balance-hint { background: var(--bg-subtle); padding: 10px 12px; border-radius: var(--r-sm); font-size: 13px; border-left: 3px solid #6366f1; }
    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field label { font-size: 12px; font-weight: 500; color: var(--text-muted); }
    .req { color: var(--danger-500); }
    .err { display: flex; align-items: center; gap: 8px; color: var(--danger-600); background: var(--danger-50); padding: 10px 12px; border-radius: var(--r-sm); font-size: 13px; }

    .toast { position: fixed; bottom: 24px; right: 24px; background: var(--gray-900); color: #e2e8f0; padding: 10px 14px; border-radius: var(--r-sm); display: flex; align-items: center; gap: 8px; box-shadow: var(--shadow-lg); font-size: 13px; z-index: 2000; }
    .toast.error { background: var(--danger-700, #991b1b); }
    .toast app-icon { color: var(--success-500); }
    .toast.error app-icon { color: #fecaca; }
  `]
})
export class InvoicesComponent implements OnInit {
  private api = inject(ApiService);

  readonly invoices = signal<InvoiceRow[]>([]);
  readonly statusFilter = signal<string>('');
  readonly detailId = signal<string | null>(null);
  readonly paymentFor = signal<InvoiceRow | null>(null);
  readonly savingPayment = signal(false);
  readonly paymentError = signal<string | null>(null);
  readonly toast = signal<string | null>(null);
  readonly toastIsError = signal(false);

  searchText = '';
  payment = { amount: 0, method: 'Cash' };
  private searchDebounce: any;

  ngOnInit() { this.refresh(); }

  summary = () => {
    const rs = this.invoices();
    const nonVoid = rs.filter(i => i.status !== 'Void');
    const now = Date.now();
    return {
      outstanding: nonVoid.reduce((s, i) => s + i.balance, 0),
      collected: nonVoid.reduce((s, i) => s + i.paid, 0),
      overdue: nonVoid
        .filter(i => i.balance > 0 && new Date(i.dueDate).getTime() < now)
        .reduce((s, i) => s + i.balance, 0),
      count: rs.length
    };
  };

  refresh() {
    const params: string[] = ['take=200'];
    if (this.statusFilter()) params.push(`status=${this.statusFilter()}`);
    if (this.searchText.trim()) params.push(`q=${encodeURIComponent(this.searchText.trim())}`);
    this.api.get<InvoiceRow[]>(`/invoices?${params.join('&')}`).subscribe(r => this.invoices.set(r));
  }

  setStatus(s: string) { this.statusFilter.set(s); this.refresh(); }
  onSearchChange() {
    clearTimeout(this.searchDebounce);
    this.searchDebounce = setTimeout(() => this.refresh(), 250);
  }

  openDetail(id: string) { this.detailId.set(id); }

  post(i: InvoiceRow) {
    this.api.post(`/invoices/${i.id}/post`, {}).subscribe({
      next: () => { this.refresh(); this.flash(`${i.invoiceNo} posted`); },
      error: err => this.flash(err?.error?.detail || err?.error?.code || 'Post failed', true)
    });
  }

  openPayment(i: InvoiceRow) {
    this.paymentFor.set(i);
    this.payment = { amount: i.balance, method: 'Cash' };
    this.paymentError.set(null);
  }

  closePayment() { this.paymentFor.set(null); }

  submitPayment() {
    const inv = this.paymentFor();
    if (!inv) return;
    this.savingPayment.set(true);
    this.paymentError.set(null);
    const idempotencyKey = `pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this.api.post(`/invoices/${inv.id}/payments`, this.payment, { 'Idempotency-Key': idempotencyKey }).subscribe({
      next: () => {
        this.savingPayment.set(false);
        this.paymentFor.set(null);
        this.refresh();
        this.flash(`Payment recorded for ${inv.invoiceNo}`);
      },
      error: err => {
        this.paymentError.set(err?.error?.detail || err?.error?.code || 'Payment failed');
        this.savingPayment.set(false);
      }
    });
  }

  onDetailAction(ev: { type: 'post' | 'void'; id: string }) {
    const path = `/invoices/${ev.id}/${ev.type}`;
    this.api.post(path, {}).subscribe({
      next: () => { this.detailId.set(null); this.refresh(); this.flash(`Invoice ${ev.type}ed`); },
      error: err => this.flash(err?.error?.detail || err?.error?.code || 'Action failed', true)
    });
  }

  canRecordPayment(i: InvoiceRow): boolean {
    return (i.status === 'Posted' || i.status === 'PartiallyPaid' || i.status === 'Overdue') && i.balance > 0;
  }

  isOverdue(i: InvoiceRow): boolean {
    return i.balance > 0 && i.status !== 'Void' && new Date(i.dueDate).getTime() < Date.now();
  }

  statusClass(status: string): string { return status.toLowerCase(); }

  private flash(msg: string, isError = false) {
    this.toast.set(msg);
    this.toastIsError.set(isError);
    setTimeout(() => this.toast.set(null), 2600);
  }
}
