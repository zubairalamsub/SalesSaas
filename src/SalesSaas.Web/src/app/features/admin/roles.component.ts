import { Component, OnInit, inject, signal } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { ApiService } from '../../core/api.service';
import { HasPermissionDirective } from '../../core/has-permission.directive';
import { IconComponent } from '../../shared/icon.component';
import { ToastComponent } from '../../shared/modal.component';
import { NewRoleComponent } from './new-role.component';

interface RoleDto { id: string; code: string; name: string; isSystem: boolean; isActive: boolean; permissions: string[]; }

@Component({
  selector: 'app-roles',
  standalone: true,
  imports: [NgFor, NgIf, HasPermissionDirective, IconComponent, NewRoleComponent, ToastComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Roles &amp; permissions</h1>
        <p class="muted">Bundle permissions into roles, assign them to users.</p>
      </div>
      <button *hasPermission="'admin.roles.manage'" class="btn-primary" (click)="showModal.set(true)">
        <app-icon name="plus" [size]="16"/> New role
      </button>
    </div>

    <div class="list">
      <div class="role-card" *ngFor="let r of roles()">
        <div class="role-hd">
          <div class="role-name-wrap">
            <div class="role-icon"><app-icon name="key" [size]="16"/></div>
            <div>
              <div class="role-name">{{ r.name }}</div>
              <div class="role-code">{{ r.code }}</div>
            </div>
          </div>
          <div class="role-tags">
            <span class="badge warn" *ngIf="r.isSystem">system</span>
            <span class="badge" *ngIf="!r.isSystem">editable</span>
            <span class="badge neutral">{{ r.permissions.length }} perms</span>
          </div>
        </div>
        <div class="perms" *ngIf="r.permissions.length">
          <span class="chip" *ngFor="let p of r.permissions.slice(0, 12)">{{ p }}</span>
          <span class="chip muted" *ngIf="r.permissions.length > 12">+{{ r.permissions.length - 12 }} more</span>
        </div>
        <div *ngIf="!r.permissions.length" class="muted small">No permissions granted</div>
      </div>
      <div *ngIf="!roles().length" class="empty-state">
        <app-icon name="key" [size]="32"/>
        <div class="empty-title">No roles defined</div>
      </div>
    </div>

    <app-new-role *ngIf="showModal()" (cancel)="showModal.set(false)" (created)="onCreated($event)"/>
    <app-toast [message]="toast()"/>
  `,
  styles: [`
    .page-hd { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 24px; }
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }
    .list { display: flex; flex-direction: column; gap: 12px; }
    .role-card { background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--r-md); padding: 20px; box-shadow: var(--shadow-xs); transition: all 160ms var(--ease); }
    .role-card:hover { box-shadow: var(--shadow-sm); }
    .role-hd { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
    .role-name-wrap { display: flex; align-items: center; gap: 12px; }
    .role-icon { width: 36px; height: 36px; border-radius: 10px; background: linear-gradient(135deg, var(--brand-50), #eef2ff); color: var(--brand-600); display: grid; place-items: center; }
    .role-name { font-weight: 600; font-size: 15px; }
    .role-code { color: var(--text-muted); font-family: var(--font-mono); font-size: 12px; }
    .role-tags { display: flex; gap: 6px; }
    .perms { display: flex; flex-wrap: wrap; gap: 6px; }
    .small { font-size: 13px; }
    .empty-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 60px 20px; color: var(--text-subtle); }
    .empty-title { font-size: 15px; font-weight: 600; color: var(--text); }
  `]
})
export class RolesComponent implements OnInit {
  private api = inject(ApiService);
  readonly roles = signal<RoleDto[]>([]);
  readonly showModal = signal(false);
  readonly toast = signal<string | null>(null);

  ngOnInit() { this.refresh(); }
  refresh() { this.api.get<RoleDto[]>('/roles').subscribe(r => this.roles.set(r)); }

  onCreated(e: { name: string }) {
    this.showModal.set(false);
    this.refresh();
    this.toast.set(`Role ${e.name} created`);
    setTimeout(() => this.toast.set(null), 2400);
  }
}
