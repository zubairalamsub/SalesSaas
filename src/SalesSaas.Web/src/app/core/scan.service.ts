import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Subject } from 'rxjs';

export interface ScanEvent {
  code: string;
  source: 'hid' | 'camera' | 'manual';
  at: number;
}

@Injectable({ providedIn: 'root' })
export class ScanService {
  readonly scan$ = new Subject<ScanEvent>();
  private buffer = '';
  private lastKeyAt = 0;
  private enabled = true;

  constructor() {
    const doc = inject(DOCUMENT);
    doc.addEventListener('keydown', (e: KeyboardEvent) => this.onKey(e));
  }

  setEnabled(v: boolean) { this.enabled = v; }

  emitManual(code: string) {
    this.scan$.next({ code, source: 'manual', at: performance.now() });
  }

  private onKey(e: KeyboardEvent) {
    if (!this.enabled) return;

    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') && !target.hasAttribute('data-scan-capture')) {
      return;
    }

    const now = performance.now();
    const delta = now - this.lastKeyAt;
    if (delta > 300) this.buffer = '';
    this.lastKeyAt = now;

    if (e.key === 'Enter') {
      if (this.buffer.length >= 4) {
        this.scan$.next({ code: this.buffer, source: 'hid', at: now });
        e.preventDefault();
      }
      this.buffer = '';
      return;
    }

    if (e.key.length === 1) this.buffer += e.key;
  }
}
