import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIf } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { AuthzService } from '../../core/authz.service';
import { IconComponent } from '../../shared/icon.component';
import { switchMap } from 'rxjs';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [FormsModule, RouterLink, NgIf, IconComponent],
  template: `
    <div class="auth-page brand-gradient">
      <div class="wrap">
        <form class="card" (submit)="submit($event)">
          <div class="hd">
            <div class="logo-mark">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <path d="M4 6h16M4 12h16M4 18h10" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
              </svg>
            </div>
            <h2>Create your workspace</h2>
            <p>Get your team up and running in under 5 minutes.</p>
          </div>

          <div class="grid">
            <div class="field">
              <label>Company name</label>
              <input [(ngModel)]="tenantName" name="tenantName" placeholder="Acme Trading Co." required/>
            </div>
            <div class="field">
              <label>Subdomain</label>
              <div class="subdomain-input">
                <input [(ngModel)]="subdomain" name="subdomain" placeholder="acme" pattern="^[a-z0-9-]{3,40}$" required/>
                <span>.app.example.com</span>
              </div>
            </div>
            <div class="field">
              <label>Short code</label>
              <input [(ngModel)]="shortCode" name="shortCode" placeholder="ACME" pattern="^[A-Z0-9]{2,6}$" required/>
            </div>
            <div class="field full">
              <label>Your email</label>
              <input [(ngModel)]="email" name="email" type="email" placeholder="you@company.com" required/>
            </div>
            <div class="field">
              <label>Password</label>
              <input [(ngModel)]="password" name="password" type="password" placeholder="At least 8 chars" minlength="8" required/>
            </div>
            <div class="field">
              <label>Your name <span class="optional">optional</span></label>
              <input [(ngModel)]="displayName" name="displayName" placeholder="Jane Doe"/>
            </div>
          </div>

          <button type="submit" class="btn-primary submit" [disabled]="loading()">
            {{ loading() ? 'Creating workspace…' : 'Create workspace' }}
          </button>

          <div class="err" *ngIf="error()">
            <app-icon name="x" [size]="14"/>
            <span>{{ error() }}</span>
          </div>

          <div class="hint">
            Already have an account? <a routerLink="/login">Sign in</a>
          </div>
        </form>
      </div>
    </div>
  `,
  styles: [`
    .auth-page { min-height: 100vh; display: grid; place-items: center; padding: 24px; }
    .wrap { width: 100%; max-width: 520px; }
    .card {
      background: var(--bg-surface);
      border-radius: var(--r-xl);
      padding: 36px;
      box-shadow: var(--shadow-xl);
      display: flex; flex-direction: column; gap: 16px;
    }
    .hd { text-align: center; display: flex; flex-direction: column; align-items: center; gap: 12px; margin-bottom: 8px; }
    .hd h2 { margin: 0; font-size: 24px; letter-spacing: -0.02em; }
    .hd p  { margin: 0; color: var(--text-muted); }
    .logo-mark {
      width: 44px; height: 44px; border-radius: 12px;
      background: linear-gradient(135deg, #6366f1, #3b82f6);
      color: white; display: grid; place-items: center;
      box-shadow: 0 8px 24px rgba(99,102,241,0.3);
    }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field.full { grid-column: 1 / -1; }
    .field label { font-size: 12px; font-weight: 500; color: var(--text-muted); }
    .optional { color: var(--text-subtle); font-weight: 400; }
    .subdomain-input { display: flex; align-items: center; }
    .subdomain-input input { border-top-right-radius: 0; border-bottom-right-radius: 0; border-right: 0; }
    .subdomain-input span {
      background: var(--gray-100); color: var(--text-muted);
      padding: 9px 12px; font-size: 12px;
      border: 1px solid var(--border);
      border-top-right-radius: var(--r-sm); border-bottom-right-radius: var(--r-sm);
      white-space: nowrap;
    }
    .submit { padding: 11px; font-weight: 600; margin-top: 8px; }
    .err {
      display: flex; align-items: center; gap: 8px;
      color: var(--danger-600); background: var(--danger-50);
      padding: 10px 12px; border-radius: var(--r-sm); font-size: 13px;
    }
    .hint { text-align: center; font-size: 13px; color: var(--text-muted); }
    @media (max-width: 520px) { .grid { grid-template-columns: 1fr; } }
  `]
})
export class RegisterComponent {
  tenantName = ''; subdomain = ''; shortCode = ''; email = ''; password = ''; displayName = '';
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  private readonly auth = inject(AuthService);
  private readonly authz = inject(AuthzService);
  private readonly router = inject(Router);

  submit(e: Event) {
    e.preventDefault();
    this.loading.set(true);
    this.error.set(null);
    this.auth.registerTenant({
      tenantName: this.tenantName, subdomain: this.subdomain, shortCode: this.shortCode,
      email: this.email, password: this.password, displayName: this.displayName
    }).pipe(switchMap(() => this.authz.loadMe()))
     .subscribe({
      next: () => this.router.navigate(['/dashboard']),
      error: err => { this.error.set(err?.error?.message ?? err?.error?.detail ?? 'Registration failed'); this.loading.set(false); }
    });
  }
}
