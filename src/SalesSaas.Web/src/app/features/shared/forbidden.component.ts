import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/icon.component';

@Component({
  selector: 'app-forbidden',
  standalone: true,
  imports: [RouterLink, IconComponent],
  template: `
    <div class="wrap">
      <div class="card">
        <div class="icon"><app-icon name="shield" [size]="40"/></div>
        <h2>Access denied</h2>
        <p>You don't have permission to view this page. If you think this is a mistake, contact your workspace admin.</p>
        <a routerLink="/dashboard" class="btn-primary">Back to dashboard</a>
      </div>
    </div>
  `,
  styles: [`
    .wrap { display: grid; place-items: center; min-height: 80vh; padding: 24px; }
    .card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: var(--r-lg);
      padding: 40px;
      text-align: center;
      box-shadow: var(--shadow-sm);
      max-width: 420px;
    }
    .icon {
      width: 72px; height: 72px; border-radius: 50%;
      background: linear-gradient(135deg, var(--danger-50), #fee2e2);
      color: var(--danger-600);
      display: grid; place-items: center;
      margin: 0 auto 16px;
    }
    h2 { margin: 0 0 8px; }
    p { margin: 0 0 20px; }
    a.btn-primary { display: inline-block; text-decoration: none; }
  `]
})
export class ForbiddenComponent {}
