# Settings, Dynamic RBAC & Menu — Design Supplement

**Companion to:** SaaS Sales & Inventory Platform — Requirements & System Design
**Scope:** Four subsystems that must be configurable end-to-end rather than hard-coded.

1. Settings Framework (system, tenant, user scopes)
2. Permission Catalog (static, code-seeded)
3. Dynamic Role Management (tenant-editable)
4. User ↔ Role Assignment
5. Dynamic Menu System (permission-gated)

---

## 1. Design Principles

- **Nothing security-relevant in appsettings.json that a tenant should control.** Tenant behavior is driven by `TenantSetting` rows, not deployment config.
- **Permission codes are code artifacts; roles are data.** Developers define what permissions exist. Tenant admins define which roles bundle which permissions.
- **Menus are data, not code.** Adding a new screen should mean a migration row, not a frontend release — or at least not only a frontend release.
- **Every permission check goes through one pipeline** so audit, caching, and impersonation behave consistently.
- **Fail closed.** Missing permission → denied. Missing setting → fall back to declared default. Never guess.

---

## 2. Settings Framework

### 2.1 Scope hierarchy

A setting is resolved by walking the hierarchy from narrowest to broadest, returning the first match:

```
User override     →   UserSetting       (per-user preference)
Tenant override   →   TenantSetting     (tenant admin configured)
System default    →   SystemSetting     (platform admin configured)
Declared default  →   SettingDefinition.DefaultValue
```

Not every setting is valid at every scope. A setting like `ui.theme` is User-scope. `sales.default_tax_rate` is Tenant-scope. `platform.max_upload_mb` is System-scope only.

### 2.2 Setting Definition Catalog

Setting definitions are seeded from code, not edited at runtime. A new setting means a migration + a seed entry. This prevents tenants from inventing settings the app doesn't read.

```sql
CREATE TABLE setting_definition (
    key                 VARCHAR(150)  PRIMARY KEY,                  -- e.g. 'sales.default_tax_rate'
    display_name        VARCHAR(200)  NOT NULL,
    description         VARCHAR(500),
    category            VARCHAR(50)   NOT NULL,                     -- 'Sales','Inventory','Billing','UI'...
    data_type           VARCHAR(20)   NOT NULL,                     -- 'string','int','decimal','bool','json','enum','encrypted'
    allowed_scopes      VARCHAR(50)   NOT NULL,                     -- CSV: 'System,Tenant' or 'Tenant,User'
    default_value       TEXT,
    validation_rule     VARCHAR(500),                               -- regex, range expr, enum values
    is_sensitive        BOOLEAN       NOT NULL DEFAULT FALSE,       -- mask in UI + encrypt at rest
    requires_restart    BOOLEAN       NOT NULL DEFAULT FALSE,
    sort_order          INT           NOT NULL DEFAULT 100,
    is_active           BOOLEAN       NOT NULL DEFAULT TRUE
);
```

### 2.3 Scoped values

```sql
CREATE TABLE system_setting (
    key          VARCHAR(150)  PRIMARY KEY REFERENCES setting_definition(key),
    value        TEXT,
    updated_at   TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by   UUID          NOT NULL
);

CREATE TABLE tenant_setting (
    tenant_id    UUID          NOT NULL,
    key          VARCHAR(150)  NOT NULL REFERENCES setting_definition(key),
    value        TEXT,
    updated_at   TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by   UUID          NOT NULL,
    PRIMARY KEY (tenant_id, key)
);

-- Enable RLS so a buggy query cannot leak settings across tenants
ALTER TABLE tenant_setting ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_setting FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenant_setting
    USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
    WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);

CREATE TABLE user_setting (
    user_id      UUID          NOT NULL,
    key          VARCHAR(150)  NOT NULL REFERENCES setting_definition(key),
    value        TEXT,
    updated_at   TIMESTAMPTZ   NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, key)
);
```

Sensitive values (`is_sensitive = true`) are encrypted with an envelope encryption pattern: a per-tenant data key wrapped by a KMS master key in Azure Key Vault. Stored value is `{ciphertext, iv, key_version}` as JSON. PostgreSQL's `pgcrypto` extension is available as a fallback for low-risk deployments, but Key Vault is preferred because key rotation doesn't require DB downtime.

### 2.4 Resolution service

```csharp
public interface ISettingsService
{
    Task<T?> GetAsync<T>(string key, SettingScope scope = SettingScope.Auto);
    Task SetAsync<T>(string key, T value, SettingScope scope);
    Task<IReadOnlyDictionary<string, string?>> GetCategoryAsync(string category, SettingScope scope);
}

public enum SettingScope { Auto, System, Tenant, User }
```

Resolution algorithm (pseudo):

```
resolve(key):
    def = SettingDefinition[key]                    // throws if not declared
    if def.AllowedScopes includes User:
        if UserSetting[currentUser, key] exists → return
    if def.AllowedScopes includes Tenant:
        if TenantSetting[currentTenant, key] exists → return
    if def.AllowedScopes includes System:
        if SystemSetting[key] exists → return
    return def.DefaultValue
```

### 2.5 Caching & invalidation

- All resolved values cached in Redis under `setting:{scope}:{scopeId}:{key}` with 15-min TTL.
- On write, publish a `SettingChanged` event on Redis Pub/Sub: `{scope, scopeId, key}`.
- Every app instance subscribes and evicts matching keys (including the computed-merge cache `setting-merged:{tenantId}:{userId}`).
- Settings read on the hot path (e.g., `sales.allow_negative_stock`) get pre-loaded at request start via middleware that populates an `ITenantSettingsSnapshot` scoped service — avoids a cache hit per check inside a single request.

### 2.6 Change audit

Every write to `TenantSetting` and `SystemSetting` is logged to `AuditLog` with `Before` and `After`. Reads are not audited except for sensitive settings, which log the access.

### 2.7 UI pattern

Settings page renders dynamically from `SettingDefinition` filtered by active scope. Each field's input control is picked from `DataType`:

| DataType | Control |
|---|---|
| string | text input |
| int/decimal | numeric input with validation rule |
| bool | toggle |
| enum | select (options from ValidationRule) |
| json | Monaco JSON editor |
| encrypted | password input, show `••••••••` on load |

---

## 3. Permission Catalog

### 3.1 Naming convention

Permission codes follow `module.resource.action`:

```
sales.orders.view
sales.orders.create
sales.orders.edit
sales.orders.void
sales.orders.approve

inventory.stock.adjust
inventory.transfers.create
inventory.cycle_count.execute

procurement.po.approve
procurement.grn.create

catalog.products.import
catalog.prices.edit

billing.invoices.void
billing.payments.refund

admin.users.invite
admin.roles.manage
admin.settings.edit
admin.audit.view
```

### 3.2 Schema

```sql
CREATE TABLE permission (
    id              UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    code            VARCHAR(150)   NOT NULL UNIQUE,             -- 'sales.orders.void'
    module          VARCHAR(50)    NOT NULL,                    -- 'Sales'
    resource        VARCHAR(100)   NOT NULL,                    -- 'orders'
    action          VARCHAR(50)    NOT NULL,                    -- 'void'
    display_name    VARCHAR(150)   NOT NULL,
    description     VARCHAR(500),
    category        VARCHAR(50)    NOT NULL,                    -- UI grouping
    is_dangerous    BOOLEAN        NOT NULL DEFAULT FALSE,      -- show warning in UI
    sort_order      INT            NOT NULL DEFAULT 100,
    is_active       BOOLEAN        NOT NULL DEFAULT TRUE
);

CREATE INDEX ix_permission_module ON permission(module, resource);
```

Permissions are seeded on deploy. A deploy-time check fails the release if any `[Authorize(Permission = "…")]` in code references a code missing from the seed file — forces the two to stay in sync.

### 3.3 Permission groups (optional sugar)

For bulk-assigning in the role editor UI, a `PermissionGroup` maps to a set of permission codes (e.g., "Sales Manager Bundle" = all `sales.*` except `sales.orders.void`). Groups are UI-only — they expand to the underlying permission codes on save.

---

## 4. Dynamic Role Management

### 4.1 System vs Tenant roles

- **System roles** are seeded per tenant on signup: `TenantAdmin` (all permissions, not editable), `Viewer` (read-only baseline).
- **Tenant roles** are created by tenant admins: any name, any subset of permissions, editable and deletable (unless in use — then deactivate only).
- **Platform roles** apply at the platform level, not inside tenant scope: `PlatformAdmin`, `Support`, `Billing`. These never mix with tenant roles.

### 4.2 Schema

```sql
CREATE TABLE role (
    id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID,                                        -- NULL = platform role
    code            VARCHAR(100)  NOT NULL,                      -- unique per tenant, kebab or snake
    name            VARCHAR(100)  NOT NULL,
    description     VARCHAR(500),
    is_system       BOOLEAN       NOT NULL DEFAULT FALSE,        -- cannot be edited/deleted
    is_default      BOOLEAN       NOT NULL DEFAULT FALSE,        -- auto-assigned to new users
    is_active       BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    created_by      UUID          NOT NULL,
    updated_at      TIMESTAMPTZ,
    updated_by      UUID,
    UNIQUE (tenant_id, code)
);

-- xmin is PostgreSQL's built-in row version; Npgsql maps it as a concurrency token
-- with no extra column. Use it via the EF Core fluent config:
--   modelBuilder.Entity<Role>().UseXminAsConcurrencyToken();

ALTER TABLE role ENABLE ROW LEVEL SECURITY;
ALTER TABLE role FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON role
    USING      (tenant_id IS NULL OR tenant_id = current_setting('app.tenant_id', true)::uuid)
    WITH CHECK (tenant_id IS NULL OR tenant_id = current_setting('app.tenant_id', true)::uuid);

CREATE TABLE role_permission (
    role_id         UUID          NOT NULL REFERENCES role(id) ON DELETE CASCADE,
    permission_id   UUID          NOT NULL REFERENCES permission(id),
    data_scope      VARCHAR(30)   NOT NULL DEFAULT 'All',        -- see §4.3
    scope_filter    JSONB,                                        -- JSON for custom filters
    granted_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    granted_by      UUID          NOT NULL,
    PRIMARY KEY (role_id, permission_id)
);
```

`scope_filter` is `JSONB` rather than text — PostgreSQL's native indexed JSON type, queryable with operators like `@>` and GIN-indexable if you need to search by filter content.

### 4.3 Data scopes

Beyond "can do X", we need "can do X to which rows". Four built-in scopes cover 95% of cases:

| DataScope | Meaning |
|---|---|
| `All` | Everything within the tenant |
| `OwnBranch` | Rows tagged with the user's assigned branches |
| `OwnWarehouse` | Rows tagged with the user's assigned warehouses |
| `OwnRecords` | Rows where `CreatedBy = currentUser` or `AssignedTo = currentUser` |
| `Custom` | JSON filter in `ScopeFilter`, translated to a SQL predicate by a registered translator |

When a permission is checked, the handler returns not just `allowed / denied` but also the scope. Repository methods apply the scope as a WHERE clause:

```csharp
var scope = await _authz.GetScopeAsync("sales.orders.view");
var query = _db.SalesOrders.Where(o => o.TenantId == _tenant.Id);
query = _scopeFilter.Apply(query, scope, _currentUser);  // adds branch/warehouse/own-records predicates
```

This is defense-in-depth alongside PostgreSQL Row-Level Security, which still filters by `tenant_id` at the DB layer regardless of what the application does.

### 4.4 Role assignment to users

```sql
CREATE TABLE tenant_user_role (
    tenant_id       UUID          NOT NULL,
    user_id         UUID          NOT NULL,
    role_id         UUID          NOT NULL REFERENCES role(id),
    assigned_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    assigned_by     UUID          NOT NULL,
    expires_at      TIMESTAMPTZ,                             -- time-boxed access
    PRIMARY KEY (tenant_id, user_id, role_id)
);

ALTER TABLE tenant_user_role ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_user_role FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenant_user_role
    USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
    WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);

CREATE TABLE tenant_user_scope (
    tenant_id         UUID        NOT NULL,
    user_id           UUID        NOT NULL,
    scope_type        VARCHAR(30) NOT NULL,      -- 'Branch' | 'Warehouse'
    scope_entity_id   UUID        NOT NULL,
    PRIMARY KEY (tenant_id, user_id, scope_type, scope_entity_id)
);

ALTER TABLE tenant_user_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_user_scope FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenant_user_scope
    USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
    WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
```

- A user can hold multiple roles; effective permissions = union.
- A user's data scopes (branches, warehouses) come from `TenantUserScope`, not from the role. Roles say "can view orders with scope OwnBranch"; the user's scope list says "your branches are 3 and 7".
- Expired roles automatically skip in the effective-permission computation.

### 4.5 Effective permission computation

```
effectivePermissions(user, tenant) :=
    {
      (perm.Code, max(role.DataScope for role in user.Roles if role has perm))
      : role in tenant_roles_of(user), perm in role.Permissions
    }
```

Stored in Redis under `perms:{tenantId}:{userId}` with 10-min TTL. Invalidation on any of: role edit, role-permission change, user-role assignment change, user scope change.

Cache key change events publish on Redis Pub/Sub channel `authz.changed`. Every API instance subscribes and evicts.

### 4.6 Backend enforcement

```csharp
// Attribute-based
[HasPermission("sales.orders.void")]
public async Task<IActionResult> Void(Guid id) { … }

// Imperative, when the permission depends on runtime state
if (!await _authz.HasPermissionAsync("billing.payments.refund", scope: order.BranchId))
    return Forbid();
```

The `HasPermissionAttribute` resolves via `IPermissionChecker`, which reads from the per-request snapshot (populated once in authentication middleware). No DB hit per attribute.

Policy setup in `Program.cs`:

```csharp
builder.Services.AddAuthorization(opts =>
{
    opts.AddPolicy("HasPermission", p => p.Requirements.Add(new PermissionRequirement()));
});
builder.Services.AddScoped<IAuthorizationHandler, PermissionHandler>();
builder.Services.AddScoped<IPermissionChecker, PermissionChecker>();
```

### 4.7 Role assignment workflow (UI)

1. **Users list** — admin opens it, sees columns: name, email, roles (chips), scopes, status, last login.
2. **Assign role** — modal with searchable role picker; can add/remove multiple; optional expiry date.
3. **Assign scope** — separate tab; user is assigned to branches/warehouses via multi-select.
4. **Save** — single POST, server validates (can't remove own `TenantAdmin` if last admin), writes in one transaction, emits `UserRolesChanged` event.
5. **Target user's cache** is evicted; next request recomputes their permissions and the UI reflects the new menu within a few seconds (next token refresh embeds updated permission hash).

### 4.8 Safeguards

- Cannot delete the last `TenantAdmin`.
- Cannot delete a role that is currently assigned (deactivate instead). A migration path: "Before deleting role X, reassign its users to role Y".
- Editing a `IsSystem = 1` role is blocked at the service layer.
- Changing your own role requires another admin's approval (optional, Enterprise feature).
- Every change is audited with before/after snapshot of permission codes.

---

## 5. Dynamic Menu System

### 5.1 Goals

- Adding a screen = one row in `MenuItem` + permission code in seed, no frontend release required for navigation entry.
- Tenant admins can hide, rename, or reorder items they don't need.
- Menu items are permission-gated; users only see what they can actually open.
- Badges (counts, alerts) pluggable per item.

### 5.2 Schema

```sql
CREATE TABLE menu_item (
    id                       UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id                UUID          REFERENCES menu_item(id),
    code                     VARCHAR(100)  NOT NULL UNIQUE,   -- stable identifier: 'sales.orders'
    display_name             VARCHAR(100)  NOT NULL,          -- default label; tenants override via i18n or menu_override
    icon                     VARCHAR(50),                     -- icon name ('shopping-cart')
    route                    VARCHAR(200),                    -- '/sales/orders'; NULL if group
    required_permission_code VARCHAR(150),                    -- NULL = visible to all authenticated users
    badge_provider_key       VARCHAR(50),                     -- resolved at render: 'pending-po-count'
    sort_order               INT           NOT NULL DEFAULT 100,
    is_system                BOOLEAN       NOT NULL DEFAULT TRUE,
    is_active                BOOLEAN       NOT NULL DEFAULT TRUE,
    feature_flag             VARCHAR(100),                    -- hide behind flag
    min_plan_tier            VARCHAR(50)                       -- 'Growth','Enterprise'
);

CREATE TABLE tenant_menu_override (
    tenant_id        UUID          NOT NULL,
    menu_item_id     UUID          NOT NULL REFERENCES menu_item(id),
    override_name    VARCHAR(100),                           -- rename
    is_hidden        BOOLEAN       NOT NULL DEFAULT FALSE,
    override_sort    INT,
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_by       UUID          NOT NULL,
    PRIMARY KEY (tenant_id, menu_item_id)
);

ALTER TABLE tenant_menu_override ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_menu_override FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenant_menu_override
    USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
    WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
```

### 5.3 Menu resolution

`GET /api/v1/me/menu` returns the tree for the current user:

```
loadMenu(user, tenant):
    1. SELECT all active MenuItem rows
    2. LEFT JOIN TenantMenuOverride for the current tenant
    3. Filter out rows where MinPlanTier > tenant.plan
    4. Filter out rows where FeatureFlag is off for tenant
    5. Filter out rows where IsHidden = 1 in override
    6. Filter out rows where RequiredPermissionCode not in user.EffectivePermissions
    7. Apply OverrideName / OverrideSort where present
    8. Build tree by ParentId, sort by effective SortOrder
    9. Drop parents whose entire children set got filtered out (unless parent has own Route)
    10. For each item with BadgeProviderKey, call its provider
```

Result cached per `(tenantId, userId, permissionHash)` in Redis for 5 minutes. Permission hash is `SHA1(sorted permission codes)` — changes the cache key instantly when roles change.

### 5.4 Badge providers

```csharp
public interface IMenuBadgeProvider
{
    string Key { get; }
    Task<MenuBadge?> GetBadgeAsync(Guid tenantId, Guid userId);
}

public record MenuBadge(int? Count, string? Text, string Severity /* info|warning|danger */);
```

Registered via DI; resolved by key. Examples:

- `pending-po-count` — number of POs awaiting approval for this user.
- `low-stock-alerts` — count of items below reorder point within user's warehouses.
- `overdue-invoices` — count of invoices past due date.

Badge calls are parallelized and time-capped (e.g., 200 ms); any provider that exceeds its budget is skipped and logged.

### 5.5 Frontend — Angular

Menu comes from the API on login, cached in a store (NgRx/Signal), refreshed on route change if stale or on `permission-changed` event from SignalR.

```typescript
@Injectable({ providedIn: 'root' })
export class PermissionGuard implements CanActivate {
  constructor(private authz: AuthzService, private router: Router) {}

  canActivate(route: ActivatedRouteSnapshot): boolean | UrlTree {
    const required = route.data['permission'] as string | undefined;
    if (!required) return true;
    if (this.authz.has(required)) return true;
    return this.router.createUrlTree(['/forbidden']);
  }
}
```

Directive to hide/show elements:

```typescript
@Directive({ selector: '[hasPermission]', standalone: true })
export class HasPermissionDirective {
  constructor(
    private tpl: TemplateRef<unknown>,
    private vcr: ViewContainerRef,
    private authz: AuthzService
  ) {}

  @Input() set hasPermission(code: string) {
    this.vcr.clear();
    if (this.authz.has(code)) this.vcr.createEmbeddedView(this.tpl);
  }
}
```

Used as `<button *hasPermission="'sales.orders.void'">Void</button>`. The backend still enforces; the directive is a UX courtesy.

### 5.6 Adding a new screen (checklist)

1. Add the permission code to the seed file.
2. Run the seed migration (idempotent insert).
3. Add a row to `MenuItem` with `Code`, `ParentId`, `Route`, `RequiredPermissionCode`, `Icon`, `SortOrder`.
4. Implement the Angular route with `data: { permission: 'module.resource.action' }` and the `PermissionGuard`.
5. Implement the controller with `[HasPermission("…")]`.
6. Grant the permission to the appropriate system roles via a one-time script; tenant admins can grant to their custom roles.

No frontend release is needed to *show* an existing route to a tenant that didn't previously see it — the menu API picks it up from data.

---

## 6. API Surface (Additions)

```
# Permissions (read-only catalog)
GET    /api/v1/permissions                        grouped by module
GET    /api/v1/permissions/groups                 UI sugar bundles

# Roles
GET    /api/v1/roles
POST   /api/v1/roles
GET    /api/v1/roles/{id}
PATCH  /api/v1/roles/{id}                         name, description, active flag
DELETE /api/v1/roles/{id}                         only if not in use
PUT    /api/v1/roles/{id}/permissions             full replace of permission set
POST   /api/v1/roles/{id}/clone                   copy as new role
GET    /api/v1/roles/{id}/users                   users currently holding this role

# User ↔ role assignment
GET    /api/v1/users/{userId}/roles
PUT    /api/v1/users/{userId}/roles               full replace
GET    /api/v1/users/{userId}/scopes
PUT    /api/v1/users/{userId}/scopes

# Current user
GET    /api/v1/me/permissions                     effective permission codes + scopes
GET    /api/v1/me/menu                            resolved menu tree
GET    /api/v1/me/settings                        effective settings (user+tenant+system merged)

# Settings
GET    /api/v1/settings/definitions?category=
GET    /api/v1/settings/system
PUT    /api/v1/settings/system/{key}
GET    /api/v1/settings/tenant
PUT    /api/v1/settings/tenant/{key}
GET    /api/v1/settings/user
PUT    /api/v1/settings/user/{key}

# Menu administration (platform admin)
GET    /api/v1/admin/menu
POST   /api/v1/admin/menu                         new menu item
PATCH  /api/v1/admin/menu/{id}
PUT    /api/v1/admin/menu/order                   bulk reorder

# Tenant menu customization
GET    /api/v1/tenant/menu/overrides
PUT    /api/v1/tenant/menu/overrides/{menuItemId}
DELETE /api/v1/tenant/menu/overrides/{menuItemId}
```

All mutating endpoints require the corresponding admin permission (e.g., `admin.roles.manage`, `admin.settings.edit`).

---

## 7. Permission Checker Implementation (C#)

```csharp
public interface IPermissionChecker
{
    bool Has(string permissionCode);
    DataScope GetScope(string permissionCode);
    Task<bool> HasAsync(string permissionCode);
}

public sealed class PermissionChecker : IPermissionChecker
{
    private readonly IUserContext _user;
    private readonly ITenantContext _tenant;
    private readonly IPermissionCache _cache;

    public PermissionChecker(IUserContext user, ITenantContext tenant, IPermissionCache cache)
    {
        _user = user; _tenant = tenant; _cache = cache;
    }

    public bool Has(string code)
    {
        if (_user.IsPlatformAdmin) return true;                // platform admins bypass tenant RBAC
        var snapshot = _cache.GetSnapshot(_tenant.Id, _user.Id);
        return snapshot.Permissions.ContainsKey(code);
    }

    public DataScope GetScope(string code)
    {
        var snapshot = _cache.GetSnapshot(_tenant.Id, _user.Id);
        return snapshot.Permissions.TryGetValue(code, out var scope) ? scope : DataScope.None;
    }

    public Task<bool> HasAsync(string code) => Task.FromResult(Has(code));
}
```

Snapshot is loaded once per request by an authentication post-processor:

```csharp
public sealed class LoadPermissionsMiddleware
{
    private readonly RequestDelegate _next;
    public LoadPermissionsMiddleware(RequestDelegate next) => _next = next;

    public async Task Invoke(HttpContext ctx, IUserContext user, ITenantContext tenant, IPermissionCache cache)
    {
        if (user.IsAuthenticated && tenant.Id != Guid.Empty)
            await cache.EnsureLoadedAsync(tenant.Id, user.Id);
        await _next(ctx);
    }
}
```

`IPermissionCache.EnsureLoadedAsync` checks Redis, falls back to a SQL query that returns all permissions for the user with their data scopes, stores in Redis for 10 minutes.

---

## 8. Seed Strategy

Seed files are SQL scripts checked into source control, idempotent, versioned:

```
/db/seed/
  001-permissions.sql        -- INSERT IF NOT EXISTS by Code
  002-menu-items.sql         -- INSERT IF NOT EXISTS by Code
  003-system-roles.sql       -- creates TenantAdmin, Viewer templates
  004-settings-definitions.sql
  005-role-permissions.sql   -- maps system roles to their permission sets
```

Runs on every deploy after EF migrations. A CI check compares `[HasPermission("X")]` usages against the seed file and fails if a code is used but not declared.

On new tenant signup, a `TenantProvisioningJob`:

1. Clones the system-role templates into the tenant as real `Role` rows with `TenantId` set.
2. Seeds tenant-default settings.
3. Creates the owner user with the `TenantAdmin` role.

---

## 9. Audit Events

Every change in this subsystem is audited:

| Event | Payload |
|---|---|
| `Role.Created` | roleId, name, permission codes |
| `Role.PermissionsChanged` | roleId, added[], removed[] |
| `Role.Deleted` | roleId, name |
| `User.RoleAssigned` | userId, roleId, assignedBy, expiresAt |
| `User.RoleRemoved` | userId, roleId, removedBy |
| `User.ScopeChanged` | userId, before[], after[] |
| `Setting.Changed` | scope, scopeId, key, before (masked if sensitive), after |
| `Menu.ItemToggled` | tenantId, menuItemId, hidden |

Stored in `AuditLog` with `TenantId`, `ActorUserId`, `OccurredAt`, JSON before/after. Queryable in the admin UI under Security → Audit.

---

## 10. Testing Strategy

- **Unit:** `PermissionChecker` with in-memory snapshots; scope resolution edge cases; setting fallback chain.
- **Integration:** role creation round-trip; user cannot escalate their own role; Row-Level Security still filters when RBAC is bypassed on a bug.
- **Contract:** `GET /me/permissions` and `GET /me/menu` return stable shapes; regenerating the cache matches a snapshot test.
- **Security:** fuzzer hits controllers with randomized permission claims; any 2xx where the controller has `[HasPermission]` without that claim is a failure.
- **Load:** 1000 concurrent users hitting `/me/menu` and `/me/permissions` should not exceed 50 ms P95 (served from snapshot cache).

---

## 11. Migration from Static RBAC

If the codebase already has hard-coded role checks like `if (user.Role == "Sales")`:

1. Introduce `IPermissionChecker` and the attribute; leave old checks in place.
2. Seed permissions mirroring the old role's capabilities.
3. Create system roles matching the old role names, assign mirrored permissions.
4. Replace old checks one module at a time with `Has(...)` / `[HasPermission(...)]`.
5. Remove the role name enum once no references remain.
6. Tenant admins can now create custom roles without code changes.

Expand-contract style, shippable in small PRs.

---

## 12. Performance Notes

- A permission check after warm cache is a dictionary lookup, not a DB call. Snapshot stays in request scope.
- `GET /me/menu` is cached by `(tenantId, userId, permissionHash)`; permission hash is embedded in the access token's `perm_hash` claim so a changed role forces a new menu load on the next request without a DB hit.
- Redis keys use short namespaces (`p:{tid}:{uid}`, `m:{tid}:{uid}:{hash}`) to minimize memory.
- Permission catalog itself (the rarely-changing list of codes) is cached in-process for 1 hour with a Pub/Sub invalidation channel.

---

## 13. Open Design Decisions

1. **Deny rules:** currently allow-list only. Adding explicit denies is possible but doubles the evaluation complexity — defer unless a real use case surfaces.
2. **Role hierarchy / inheritance:** flat roles today. If tenants ask for "Manager inherits Sales + extras", implement via a `RoleInheritance` table with cycle detection at save time.
3. **Approval workflows on sensitive actions:** separate subsystem (request → approver → execute). Orthogonal to RBAC; the trigger is the permission on the request, not on the action itself.
4. **Per-field permissions:** e.g., hiding cost price from Sales role. Doable via a `FieldPermission` table but adds query-time rewriting cost. Recommend starting with view-level (DTO shaping) controls instead.

---

*End of supplement.*
