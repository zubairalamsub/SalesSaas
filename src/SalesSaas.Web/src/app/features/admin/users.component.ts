import { Component, OnInit, inject, signal } from '@angular/core';
import { NgFor, NgIf, DatePipe } from '@angular/common';
import { ApiService } from '../../core/api.service';
import { HasPermissionDirective } from '../../core/has-permission.directive';
import { IconComponent } from '../../shared/icon.component';
import { ToastComponent } from '../../shared/modal.component';
import { InviteUserComponent } from './invite-user.component';

interface UserItem { id: string; email: string; displayName: string | null; roles: string[]; lastLoginAt: string | null; }

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [NgFor, NgIf, DatePipe, HasPermissionDirective, IconComponent, InviteUserComponent, ToastComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Users</h1>
        <p class="muted">Members of this workspace.</p>
      </div>
      <button *hasPermission="'admin.users.invite'" class="btn-primary" (click)="showModal.set(true)">
        <app-icon name="plus" [size]="16"/> Invite user
      </button>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>User</th><th>Roles</th><th>Last login</th></tr>
        </thead>
        <tbody>
          <tr *ngFor="let u of users()">
            <td>
              <div class="user-cell">
                <div class="avatar-sm">{{ initial(u) }}</div>
                <div>
                  <div class="user-name">{{ u.displayName || u.email }}</div>
                  <div class="user-email">{{ u.email }}</div>
                </div>
              </div>
            </td>
            <td>
              <span class="chip" *ngFor="let r of u.roles">{{ r }}</span>
              <span *ngIf="!u.roles.length" class="muted small">—</span>
            </td>
            <td class="muted">{{ u.lastLoginAt ? (u.lastLoginAt | date:'MMM d, h:mm a') : 'Never' }}</td>
          </tr>
          <tr *ngIf="!users().length">
            <td colspan="3" class="empty">
              <div class="empty-state">
                <app-icon name="users" [size]="32"/>
                <div class="empty-title">No users yet</div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <app-invite-user *ngIf="showModal()" (cancel)="showModal.set(false)" (created)="onCreated($event)"/>
    <app-toast [message]="toast()"/>
  `,
  styles: [`
    .page-hd { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 24px; }
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }
    .user-cell { display: flex; align-items: center; gap: 12px; }
    .avatar-sm { width: 36px; height: 36px; border-radius: 50%; background: linear-gradient(135deg, #8b5cf6, #3b82f6); color: white; display: grid; place-items: center; font-weight: 600; font-size: 13px; }
    .user-name { font-weight: 500; font-size: 14px; }
    .user-email { color: var(--text-muted); font-size: 12px; }
    .chip { margin-right: 4px; }
    .small { font-size: 13px; }
    .empty-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 20px; }
    .empty-state app-icon { color: var(--text-subtle); }
    .empty-title { font-size: 15px; font-weight: 600; color: var(--text); }
  `]
})
export class UsersComponent implements OnInit {
  private api = inject(ApiService);
  readonly users = signal<UserItem[]>([]);
  readonly showModal = signal(false);
  readonly toast = signal<string | null>(null);

  ngOnInit() { this.refresh(); }
  refresh() { this.api.get<UserItem[]>('/users').subscribe(r => this.users.set(r)); }

  initial(u: UserItem) { return ((u.displayName || u.email || '?').charAt(0)).toUpperCase(); }

  onCreated(e: { email: string; password: string }) {
    this.showModal.set(false);
    this.refresh();
    this.toast.set(`Invited ${e.email}. Temp password: ${e.password}`);
    setTimeout(() => this.toast.set(null), 6000);
  }
}
