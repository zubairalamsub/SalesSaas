import { Component, EventEmitter, OnInit, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgFor, NgIf } from '@angular/common';
import { ApiService } from '../../core/api.service';
import { ModalComponent } from '../../shared/modal.component';
import { IconComponent } from '../../shared/icon.component';

interface Role { id: string; code: string; name: string; }

@Component({
  selector: 'app-invite-user',
  standalone: true,
  imports: [FormsModule, NgFor, NgIf, ModalComponent, IconComponent],
  template: `
    <app-modal title="Invite user" subtitle="Add a teammate to your workspace" [maxWidth]="520" (close)="cancel.emit()">
      <div class="form">
        <div class="field">
          <label>Email <span class="req">*</span></label>
          <input [(ngModel)]="email" name="email" type="email" placeholder="teammate@company.com"/>
        </div>
        <div class="field">
          <label>Display name</label>
          <input [(ngModel)]="displayName" name="displayName" placeholder="Full name"/>
        </div>
        <div class="field">
          <label>Temporary password <span class="req">*</span></label>
          <div class="pw">
            <input [(ngModel)]="password" name="password" type="text" minlength="8"/>
            <button type="button" class="btn-secondary btn-sm" (click)="regen()">Generate</button>
          </div>
          <div class="hint">They can change it after first sign-in.</div>
        </div>
        <div class="field">
          <label>Assign roles <span class="req">*</span></label>
          <div class="roles">
            <label class="role-chip" *ngFor="let r of roles()">
              <input type="checkbox" [checked]="selected.has(r.id)" (change)="toggle(r.id)"/>
              <span>{{ r.name }}</span>
              <small>{{ r.code }}</small>
            </label>
            <div *ngIf="!roles().length" class="muted small">No roles available yet</div>
          </div>
        </div>
        <div class="err" *ngIf="error()"><app-icon name="x" [size]="14"/><span>{{ error() }}</span></div>
      </div>

      <ng-container modal-footer>
        <button type="button" class="btn-ghost" (click)="cancel.emit()">Cancel</button>
        <button type="button" class="btn-primary" [disabled]="saving() || !canSubmit()" (click)="submit()">
          {{ saving() ? 'Inviting…' : 'Send invite' }}
        </button>
      </ng-container>
    </app-modal>
  `,
  styles: [`
    .form { display: flex; flex-direction: column; gap: 14px; }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field label { font-size: 12px; font-weight: 500; color: var(--text-muted); }
    .req { color: var(--danger-500); }
    .pw { display: flex; gap: 8px; }
    .btn-sm { padding: 6px 10px; font-size: 12px; white-space: nowrap; }
    .hint { color: var(--text-subtle); font-size: 12px; }
    .roles { display: flex; flex-wrap: wrap; gap: 6px; }
    .role-chip {
      display: flex; align-items: center; gap: 6px;
      border: 1px solid var(--border); border-radius: var(--r-sm);
      padding: 6px 10px; cursor: pointer; background: var(--bg-surface);
      transition: all 140ms var(--ease); font-size: 13px;
    }
    .role-chip:hover { border-color: var(--border-strong); background: var(--gray-50); }
    .role-chip input { width: auto; }
    .role-chip small { color: var(--text-subtle); font-family: var(--font-mono); font-size: 11px; margin-left: 2px; }
    .small { font-size: 13px; }
    .err { display: flex; align-items: center; gap: 8px; color: var(--danger-600); background: var(--danger-50); padding: 10px 12px; border-radius: var(--r-sm); font-size: 13px; }
  `]
})
export class InviteUserComponent implements OnInit {
  private api = inject(ApiService);
  @Output() cancel = new EventEmitter<void>();
  @Output() created = new EventEmitter<{ userId: string; email: string; password: string }>();

  roles = signal<Role[]>([]);
  email = ''; displayName = ''; password = this.genPw();
  selected = new Set<string>();
  saving = signal(false);
  error = signal<string | null>(null);

  ngOnInit() { this.api.get<Role[]>('/roles').subscribe(r => this.roles.set(r)); }

  toggle(id: string) {
    const next = new Set(this.selected);
    next.has(id) ? next.delete(id) : next.add(id);
    this.selected = next;
  }

  regen() { this.password = this.genPw(); }
  private genPw(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    let s = ''; for (let i = 0; i < 12; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
    return s + '!';
  }

  canSubmit(): boolean {
    return /\S+@\S+\.\S+/.test(this.email)
      && (this.password?.length ?? 0) >= 8
      && this.selected.size > 0;
  }

  submit() {
    if (!this.canSubmit()) return;
    this.saving.set(true);
    this.error.set(null);
    this.api.post<any>('/users/invite', {
      email: this.email.trim(), displayName: this.displayName || null,
      password: this.password, roleIds: Array.from(this.selected)
    }).subscribe({
      next: r => {
        const dto = r?.value ?? r;
        this.created.emit({ userId: dto.userId, email: dto.email, password: dto.password });
      },
      error: err => {
        const body = err?.error;
        this.error.set(body?.detail || body?.message || body?.code || `Failed (${err?.status || 'network'})`);
        this.saving.set(false);
      }
    });
  }
}
