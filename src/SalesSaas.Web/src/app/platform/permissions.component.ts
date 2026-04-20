import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgFor, NgIf, NgClass } from '@angular/common';
import { ApiService } from '../core/api.service';
import { IconComponent } from '../shared/icon.component';

interface PermissionItem { code: string; display: string; category: string; dangerous: boolean; }

@Component({
  selector: 'app-platform-permissions',
  standalone: true,
  imports: [NgFor, NgIf, NgClass, IconComponent],
  template: `
    <div class="page-hd">
      <div>
        <h1>Permissions catalogue</h1>
        <p class="muted">The full permission set seeded into every tenant. Dangerous permissions are flagged.</p>
      </div>
    </div>

    <div class="category" *ngFor="let g of grouped(); trackBy: trackByCategory">
      <h2>{{ g.category }} <span class="count">{{ g.items.length }}</span></h2>
      <div class="grid">
        <div class="perm" *ngFor="let p of g.items; trackBy: trackByCode" [class.dangerous]="p.dangerous">
          <div class="perm-top">
            <code>{{ p.code }}</code>
            <span *ngIf="p.dangerous" class="danger-flag"><app-icon name="x" [size]="12"/> dangerous</span>
          </div>
          <div class="perm-display">{{ p.display }}</div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .page-hd { margin-bottom: 24px; }
    .page-hd h1 { margin: 0; }
    .page-hd p { margin: 4px 0 0; }

    .category { margin-bottom: 28px; }
    .category h2 { margin: 0 0 12px; font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); display: flex; align-items: center; gap: 10px; }
    .category .count { background: var(--bg-subtle); color: var(--text-muted); padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 500; text-transform: none; letter-spacing: 0; }

    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 8px; }
    .perm {
      background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: var(--r-sm); padding: 10px 12px;
      display: flex; flex-direction: column; gap: 4px;
    }
    .perm.dangerous { border-color: rgba(239,68,68,0.3); background: rgba(239,68,68,0.03); }
    .perm-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .perm code { font-size: 12px; color: var(--text); font-family: var(--font-mono, monospace); }
    .danger-flag {
      display: inline-flex; align-items: center; gap: 2px;
      background: rgba(239,68,68,0.12); color: #b91c1c;
      padding: 1px 6px; border-radius: 4px; font-size: 10px; font-weight: 600;
    }
    .perm-display { font-size: 13px; color: var(--text-muted); }
  `]
})
export class PlatformPermissionsComponent implements OnInit {
  private api = inject(ApiService);
  readonly items = signal<PermissionItem[]>([]);

  readonly grouped = computed(() => {
    const map = new Map<string, PermissionItem[]>();
    for (const p of this.items()) {
      if (!map.has(p.category)) map.set(p.category, []);
      map.get(p.category)!.push(p);
    }
    return Array.from(map.entries()).map(([category, items]) => ({ category, items }));
  });

  trackByCategory = (_: number, g: { category: string }) => g.category;
  trackByCode = (_: number, p: PermissionItem) => p.code;

  ngOnInit() { this.api.get<PermissionItem[]>('/platform/permissions').subscribe(r => this.items.set(r)); }
}
