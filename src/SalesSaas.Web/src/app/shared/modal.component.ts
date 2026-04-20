import { Component, EventEmitter, Input, Output } from '@angular/core';
import { NgIf } from '@angular/common';
import { IconComponent } from './icon.component';

@Component({
  selector: 'app-modal',
  standalone: true,
  imports: [NgIf, IconComponent],
  template: `
    <div class="overlay" (click)="onBackdrop()">
      <div class="modal" [style.max-width.px]="maxWidth" (click)="$event.stopPropagation()">
        <header class="modal-hd">
          <div>
            <h2>{{ title }}</h2>
            <p class="muted" *ngIf="subtitle">{{ subtitle }}</p>
          </div>
          <button type="button" class="icon-close" (click)="close.emit()" aria-label="Close">
            <app-icon name="x" [size]="18"/>
          </button>
        </header>
        <div class="modal-body">
          <ng-content/>
        </div>
        <footer class="modal-ft" *ngIf="showFooter">
          <ng-content select="[modal-footer]"/>
        </footer>
      </div>
    </div>
  `,
  styles: [`
    .overlay {
      position: fixed; inset: 0; background: rgba(15, 23, 42, 0.5);
      display: grid; place-items: center; padding: 24px; z-index: 1000;
      animation: fade 180ms ease;
    }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    .modal {
      background: var(--bg-surface);
      border-radius: var(--r-lg);
      box-shadow: var(--shadow-xl);
      width: 100%; max-height: 90vh;
      display: grid; grid-template-rows: auto 1fr auto;
      overflow: hidden;
      animation: pop 200ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    @keyframes pop {
      from { transform: translateY(16px) scale(0.98); opacity: 0; }
      to   { transform: translateY(0)    scale(1);    opacity: 1; }
    }
    .modal-hd { display: flex; justify-content: space-between; align-items: flex-start; padding: 24px; border-bottom: 1px solid var(--border); }
    .modal-hd h2 { margin: 0 0 4px; }
    .modal-hd p { margin: 0; }
    .modal-body { padding: 24px; overflow: auto; }
    .modal-ft { padding: 16px 24px; display: flex; justify-content: flex-end; gap: 8px; border-top: 1px solid var(--border); background: var(--bg-subtle); }
    .icon-close {
      background: transparent; border: 0; color: var(--text-muted);
      padding: 6px; border-radius: var(--r-sm); cursor: pointer;
    }
    .icon-close:hover { background: var(--gray-100); color: var(--text); transform: none; box-shadow: none; }
  `]
})
export class ModalComponent {
  @Input() title = 'Dialog';
  @Input() subtitle: string | null = null;
  @Input() maxWidth = 560;
  @Input() showFooter = true;
  @Input() closeOnBackdrop = true;
  @Output() close = new EventEmitter<void>();

  onBackdrop() { if (this.closeOnBackdrop) this.close.emit(); }
}

@Component({
  selector: 'app-toast',
  standalone: true,
  imports: [IconComponent, NgIf],
  template: `
    <div class="toast" *ngIf="message" role="status" [class.err]="isError">
      <app-icon [name]="isError ? 'x' : 'check'" [size]="16"/>
      <span>{{ message }}</span>
    </div>
  `,
  styles: [`
    .toast {
      position: fixed; bottom: 24px; right: 24px;
      background: var(--gray-900); color: #e2e8f0;
      padding: 10px 14px; border-radius: var(--r-sm);
      display: flex; align-items: center; gap: 8px;
      box-shadow: var(--shadow-lg); font-size: 13px;
      z-index: 2000;
      animation: slide-up 200ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .toast app-icon { color: var(--success-500); }
    .toast.err { background: var(--danger-600); }
    .toast.err app-icon { color: white; }
    @keyframes slide-up { from { transform: translateY(16px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
  `]
})
export class ToastComponent {
  @Input() message: string | null = null;
  @Input() isError = false;
}
