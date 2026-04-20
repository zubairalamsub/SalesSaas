import { Component, EventEmitter, OnInit, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgFor, NgIf } from '@angular/common';
import { ApiService } from '../../core/api.service';
import { ModalComponent } from '../../shared/modal.component';
import { IconComponent } from '../../shared/icon.component';

interface Uom { id: string; code: string; name: string; }

@Component({
  selector: 'app-new-product',
  standalone: true,
  imports: [FormsModule, NgFor, NgIf, ModalComponent, IconComponent],
  template: `
    <app-modal title="New product" subtitle="Add an item to your catalog" [maxWidth]="560" (close)="cancel.emit()">
      <div class="form">
        <div class="field">
          <label>SKU <span class="req">*</span></label>
          <input [(ngModel)]="sku" name="sku" placeholder="RICE-5KG" required/>
        </div>
        <div class="field">
          <label>Name <span class="req">*</span></label>
          <input [(ngModel)]="name" name="name" placeholder="Basmati Rice 5kg" required/>
        </div>
        <div class="field">
          <label>Unit of measure</label>
          <select [(ngModel)]="uomId" name="uom">
            <option value="">Select…</option>
            <option *ngFor="let u of uoms()" [value]="u.id">{{ u.code }} — {{ u.name }}</option>
          </select>
        </div>
        <div class="row-2">
          <div class="field">
            <label>Cost price</label>
            <input type="number" [(ngModel)]="cost" name="cost" min="0" step="0.01"/>
          </div>
          <div class="field">
            <label>Selling price <span class="req">*</span></label>
            <input type="number" [(ngModel)]="price" name="price" min="0" step="0.01"/>
          </div>
        </div>
        <div class="field">
          <label>Currency</label>
          <select [(ngModel)]="currency" name="currency">
            <option value="USD">USD</option><option value="EUR">EUR</option><option value="GBP">GBP</option>
          </select>
        </div>
        <div class="checks">
          <label><input type="checkbox" [(ngModel)]="trackBatch" name="trackBatch"/> Track batch</label>
          <label><input type="checkbox" [(ngModel)]="trackSerial" name="trackSerial"/> Track serial</label>
          <label><input type="checkbox" [(ngModel)]="trackExpiry" name="trackExpiry"/> Track expiry</label>
        </div>
        <div class="err" *ngIf="error()"><app-icon name="x" [size]="14"/><span>{{ error() }}</span></div>
      </div>

      <ng-container modal-footer>
        <button type="button" class="btn-ghost" (click)="cancel.emit()">Cancel</button>
        <button type="button" class="btn-primary" [disabled]="saving() || !canSubmit()" (click)="submit()">
          {{ saving() ? 'Creating…' : 'Create product' }}
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .form { display: flex; flex-direction: column; gap: 12px; }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field label { font-size: 12px; font-weight: 500; color: var(--text-muted); }
    .req { color: var(--danger-500); }
    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .checks { display: flex; gap: 16px; flex-wrap: wrap; padding-top: 4px; }
    .checks label { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text-muted); cursor: pointer; }
    .checks input { width: auto; }
    .err { display: flex; align-items: center; gap: 8px; color: var(--danger-600); background: var(--danger-50); padding: 10px 12px; border-radius: var(--r-sm); font-size: 13px; }
  `]
})
export class NewProductComponent implements OnInit {
  private api = inject(ApiService);

  @Output() cancel = new EventEmitter<void>();
  @Output() created = new EventEmitter<{ id: string; sku: string; name: string }>();

  uoms = signal<Uom[]>([]);
  sku = '';
  name = '';
  uomId = '';
  cost = 0;
  price = 0;
  currency = 'USD';
  trackBatch = false;
  trackSerial = false;
  trackExpiry = false;
  saving = signal(false);
  error = signal<string | null>(null);

  ngOnInit() {
    this.api.get<Uom[]>('/uoms').subscribe(r => {
      this.uoms.set(r);
      if (r.length && !this.uomId) this.uomId = r[0].id;
    });
  }

  canSubmit(): boolean {
    return !!this.sku.trim() && !!this.name.trim() && !!this.uomId && this.price > 0;
  }

  submit() {
    if (!this.canSubmit()) return;
    this.saving.set(true);
    this.error.set(null);
    this.api.post<any>('/products', {
      sku: this.sku.trim(), name: this.name.trim(),
      baseUomId: this.uomId, categoryId: null, brandId: null,
      trackBatch: this.trackBatch, trackSerial: this.trackSerial, trackExpiry: this.trackExpiry,
      costPrice: this.cost, sellingPrice: this.price, currency: this.currency
    }).subscribe({
      next: r => {
        const dto = r?.value ?? r;
        this.created.emit({ id: dto.id, sku: dto.sku, name: dto.name });
      },
      error: err => {
        const body = err?.error;
        this.error.set(body?.detail || body?.message || body?.code || `Failed (${err?.status || 'network'})`);
        this.saving.set(false);
      }
    });
  }
}
