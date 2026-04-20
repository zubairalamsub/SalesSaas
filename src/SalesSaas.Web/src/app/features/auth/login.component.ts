import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIf } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { AuthzService } from '../../core/authz.service';
import { IconComponent } from '../../shared/icon.component';
import { switchMap } from 'rxjs';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, RouterLink, NgIf, IconComponent],
  template: `
    <div class="auth-page brand-gradient">
      <div class="auth-grid">
        <aside class="hero">
          <div class="hero-inner">
            <div class="logo">
              <div class="logo-mark">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                  <path d="M4 6h16M4 12h16M4 18h10" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
                </svg>
              </div>
              <span>SalesSaas</span>
            </div>
            <h1 class="hero-title">One source of truth<br/>for stock, sales &amp; cash.</h1>
            <p class="hero-sub">Multi-tenant, barcode-native, audit-friendly. Built for teams that move fast without dropping pallets.</p>
            <ul class="hero-points">
              <li><app-icon name="check" [size]="16"/> Real-time stock ledger with moving-average cost</li>
              <li><app-icon name="check" [size]="16"/> Dynamic RBAC &mdash; roles are data, not deploys</li>
              <li><app-icon name="check" [size]="16"/> Sub-100ms barcode scan to sell</li>
              <li><app-icon name="check" [size]="16"/> PostgreSQL RLS for tenant isolation at the DB layer</li>
            </ul>
          </div>
        </aside>

        <section class="form-panel">
          <form class="auth-card" (submit)="submit($event)">
            <div class="auth-card-hd">
              <h2>Welcome back</h2>
              <p>Sign in to your workspace</p>
            </div>

            <div class="field">
              <label>Email</label>
              <input [(ngModel)]="email" name="email" type="email" placeholder="you@company.com" required autofocus/>
            </div>
            <div class="field">
              <label>Password</label>
              <input [(ngModel)]="password" name="password" type="password" placeholder="••••••••" required/>
            </div>
            <div class="field">
              <label>Tenant subdomain <span class="optional">optional</span></label>
              <input [(ngModel)]="subdomain" name="subdomain" placeholder="acme"/>
            </div>

            <button type="submit" class="btn-primary submit" [disabled]="loading()">
              <span *ngIf="!loading()">Sign in</span>
              <span *ngIf="loading()">Signing in…</span>
            </button>

            <div class="err" *ngIf="error()">
              <app-icon name="x" [size]="14"/>
              <span>{{ error() }}</span>
            </div>

            <div class="quick-fill">
              <span class="quick-fill-label">Try demo:</span>
              <button type="button" class="chip" (click)="fillDemo('tenant')">
                Tenant admin
              </button>
              <button type="button" class="chip chip-platform" (click)="fillDemo('platform')">
                Platform admin
              </button>
            </div>

            <div class="divider"><span>or</span></div>

            <div class="hint">
              New here? <a routerLink="/register">Create a tenant workspace →</a>
            </div>
          </form>
        </section>
      </div>
    </div>
  `,
  styles: [`
    .auth-page {
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      color: #e2e8f0;
    }
    .auth-grid {
      display: grid;
      grid-template-columns: 1.1fr 1fr;
      max-width: 1100px; width: 100%;
      background: rgba(255,255,255,0.04);
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 24px;
      overflow: hidden;
      backdrop-filter: blur(20px);
      box-shadow: var(--shadow-xl);
    }
    /* Hero */
    .hero {
      padding: 56px 48px;
      background: linear-gradient(160deg, rgba(99,102,241,0.08), rgba(59,130,246,0.02));
      position: relative;
      overflow: hidden;
    }
    .hero::before {
      content: '';
      position: absolute; inset: -40%;
      background: radial-gradient(ellipse at 30% 20%, rgba(99,102,241,0.25), transparent 40%),
                  radial-gradient(ellipse at 70% 80%, rgba(59,130,246,0.25), transparent 45%);
      pointer-events: none;
    }
    .hero-inner { position: relative; display: flex; flex-direction: column; gap: 24px; height: 100%; }
    .logo { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 16px; color: white; }
    .logo-mark {
      width: 36px; height: 36px; border-radius: 10px;
      background: linear-gradient(135deg, #6366f1, #3b82f6);
      color: white; display: grid; place-items: center;
      box-shadow: 0 8px 24px rgba(99,102,241,0.4);
    }
    .hero-title { font-size: 32px; line-height: 1.15; letter-spacing: -0.02em; color: white; font-weight: 700; margin: 0; }
    .hero-sub { color: #94a3b8; font-size: 15px; margin: 0; max-width: 420px; }
    .hero-points { list-style: none; padding: 0; margin: auto 0 0; display: flex; flex-direction: column; gap: 10px; color: #cbd5e1; font-size: 14px; }
    .hero-points li { display: flex; align-items: center; gap: 10px; }
    .hero-points app-icon { color: #10b981; }

    /* Form */
    .form-panel {
      padding: 48px;
      background: rgba(255,255,255,0.98);
      color: var(--text);
      display: grid;
      place-items: center;
    }
    .auth-card {
      width: 100%;
      max-width: 380px;
      display: flex; flex-direction: column; gap: 14px;
    }
    .auth-card-hd { margin-bottom: 8px; }
    .auth-card-hd h2 { font-size: 26px; margin: 0 0 4px; letter-spacing: -0.02em; }
    .auth-card-hd p { color: var(--text-muted); margin: 0; }

    .field { display: flex; flex-direction: column; gap: 6px; }
    .field label { font-size: 12px; font-weight: 500; color: var(--text-muted); }
    .optional { color: var(--text-subtle); font-weight: 400; }

    .submit { margin-top: 8px; padding: 11px; font-weight: 600; }

    .err {
      display: flex; align-items: center; gap: 8px;
      color: var(--danger-600); background: var(--danger-50);
      padding: 10px 12px; border-radius: var(--r-sm);
      font-size: 13px;
    }

    .divider {
      text-align: center; position: relative; margin: 8px 0;
      color: var(--text-subtle); font-size: 12px;
    }
    .divider::before, .divider::after {
      content: ''; position: absolute; top: 50%;
      width: calc(50% - 20px); height: 1px; background: var(--border);
    }
    .divider::before { left: 0; }
    .divider::after { right: 0; }

    .hint { text-align: center; font-size: 13px; color: var(--text-muted); }

    .quick-fill {
      display: flex; align-items: center; flex-wrap: wrap; gap: 6px;
      font-size: 12px; color: var(--text-muted); margin-top: 2px;
    }
    .quick-fill-label { margin-right: 4px; }
    .chip {
      background: var(--bg-subtle); border: 1px solid var(--border);
      color: var(--text); padding: 4px 10px; border-radius: 999px;
      font-size: 12px; cursor: pointer; transition: background 120ms, border-color 120ms;
    }
    .chip:hover { background: var(--gray-100); border-color: var(--gray-300); transform: none; box-shadow: none; }
    .chip-platform { color: #6366f1; border-color: rgba(99,102,241,0.25); background: rgba(99,102,241,0.06); }
    .chip-platform:hover { background: rgba(99,102,241,0.12); border-color: rgba(99,102,241,0.4); }

    @media (max-width: 880px) {
      .auth-grid { grid-template-columns: 1fr; }
      .hero { display: none; }
      .form-panel { padding: 32px; }
    }
  `]
})
export class LoginComponent {
  email = ''; password = ''; subdomain = '';
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  private readonly auth = inject(AuthService);
  private readonly authz = inject(AuthzService);
  private readonly router = inject(Router);

  fillDemo(kind: 'tenant' | 'platform') {
    if (kind === 'tenant') {
      this.email = 'owner@acme.test';
      this.password = 'Demo1234!';
      this.subdomain = 'acme';
    } else {
      this.email = 'superadmin@salessaas.local';
      this.password = 'Sup3rAdm!n2026';
      this.subdomain = '';
    }
    this.error.set(null);
  }

  submit(e: Event) {
    e.preventDefault();
    this.loading.set(true);
    this.error.set(null);
    this.auth.login(this.email, this.password, this.subdomain || undefined).pipe(
      switchMap(() => this.authz.loadMe())
    ).subscribe({
      next: me => {
        if (me.isPlatformAdmin) this.router.navigate(['/platform']);
        else this.router.navigate(['/dashboard']);
      },
      error: err => { this.error.set(err?.error?.message ?? err?.error?.detail ?? 'Invalid email or password'); this.loading.set(false); }
    });
  }
}
