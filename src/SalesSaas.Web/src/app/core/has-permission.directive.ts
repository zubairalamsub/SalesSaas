import { Directive, Input, TemplateRef, ViewContainerRef, effect, inject } from '@angular/core';
import { AuthzService } from './authz.service';

@Directive({ selector: '[hasPermission]', standalone: true })
export class HasPermissionDirective {
  private readonly tpl = inject(TemplateRef<unknown>);
  private readonly vcr = inject(ViewContainerRef);
  private readonly authz = inject(AuthzService);
  private code: string | null = null;
  private shown = false;

  constructor() {
    effect(() => {
      this.authz.permissions();
      this.update();
    });
  }

  @Input() set hasPermission(code: string) {
    this.code = code;
    this.update();
  }

  private update(): void {
    const allowed = !this.code || this.authz.has(this.code);
    if (allowed && !this.shown) {
      this.vcr.createEmbeddedView(this.tpl);
      this.shown = true;
    } else if (!allowed && this.shown) {
      this.vcr.clear();
      this.shown = false;
    }
  }
}
