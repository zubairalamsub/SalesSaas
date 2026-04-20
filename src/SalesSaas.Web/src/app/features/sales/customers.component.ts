import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgFor, NgIf } from '@angular/common';
import { ApiService } from '../../core/api.service';
import { HasPermissionDirective } from '../../core/has-permission.directive';
import { IconComponent } from '../../shared/icon.component';

interface CustomerDto { id: string; code: string; name: string; email: string | null; }

@Component({
  selector: 'app-customers',
  standalone: true,
  imports: [NgFor, NgIf, FormsModule, HasPermissionDirective, IconComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Customers</h1>
        <p class="muted">Your customer master list.</p>
      </div>
    </div>

    <div class="card new-form" *hasPermission="'sales.customers.manage'">
      <h3>Add a customer</h3>
      <div class="row">
        <input [(ngModel)]="code" placeholder="Customer code (e.g. CUST-001)"/>
        <input [(ngModel)]="name" placeholder="Customer name"/>
        <input [(ngModel)]="email" placeholder="Email (optional)"/>
        <button class="btn-primary" (click)="create()"><app-icon name="plus" [size]="16"/> Add</button>
      </div>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>Code</th><th>Name</th><th>Email</th></tr>
        </thead>
        <tbody>
          <tr *ngFor="let c of customers()">
            <td><span class="code-inline">{{ c.code }}</span></td>
            <td>
              <div class="customer-cell">
                <div class="avatar-sm">{{ initial(c.name) }}</div>
                <span>{{ c.name }}</span>
              </div>
            </td>
            <td class="muted">{{ c.email || '—' }}</td>
          </tr>
          <tr *ngIf="!customers().length">
            <td colspan="3" class="empty">
              <div class="empty-state">
                <app-icon name="user" [size]="32"/>
                <div class="empty-title">No customers yet</div>
                <div class="empty-sub">Add your first customer above.</div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  `,
  styles: [`
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }
    .page-hd { margin-bottom: 24px; }
    .new-form h3 { margin: 0 0 12px; }
    .new-form .row { display: grid; grid-template-columns: 200px 1fr 1fr auto; gap: 10px; }
    .new-form { margin-bottom: 16px; }
    .customer-cell { display: flex; align-items: center; gap: 10px; }
    .avatar-sm {
      width: 28px; height: 28px; border-radius: 50%;
      background: linear-gradient(135deg, #8b5cf6, #3b82f6);
      color: white; display: grid; place-items: center;
      font-size: 12px; font-weight: 600;
    }
    .empty-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 20px; }
    .empty-state app-icon { color: var(--text-subtle); }
    .empty-title { font-size: 15px; font-weight: 600; color: var(--text); }
    .empty-sub { color: var(--text-muted); font-size: 13px; }
  `]
})
export class CustomersComponent implements OnInit {
  private api = inject(ApiService);
  readonly customers = signal<CustomerDto[]>([]);
  code = ''; name = ''; email = '';

  ngOnInit() { this.api.get<CustomerDto[]>('/customers').subscribe(r => this.customers.set(r)); }
  create() {
    if (!this.code || !this.name) return;
    this.api.post<CustomerDto>('/customers', { code: this.code, name: this.name, email: this.email }).subscribe(() => {
      this.code = ''; this.name = ''; this.email = '';
      this.ngOnInit();
    });
  }
  initial(n: string) { return (n || '?').charAt(0).toUpperCase(); }
}
