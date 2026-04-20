using Microsoft.EntityFrameworkCore;
using SalesSaas.Domain.Barcodes;
using SalesSaas.Domain.Common;
using SalesSaas.Domain.Identity;
using SalesSaas.Domain.Settings;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Api.Seeding;

public static class PermissionSeed
{
    public static readonly (string Code, string Display, string Category, bool Dangerous)[] All = new[]
    {
        ("sales.orders.view","View sales orders","Sales",false),
        ("sales.orders.create","Create sales orders","Sales",false),
        ("sales.orders.edit","Edit sales orders","Sales",false),
        ("sales.orders.confirm","Confirm sales orders","Sales",false),
        ("sales.orders.cancel","Cancel sales orders","Sales",true),
        ("sales.orders.void","Void sales orders","Sales",true),
        ("sales.customers.view","View customers","Sales",false),
        ("sales.customers.manage","Manage customers","Sales",false),
        ("sales.pos.sell","Sell at POS","Sales",false),
        ("billing.invoices.view","View invoices","Billing",false),
        ("billing.invoices.create","Create invoices","Billing",false),
        ("billing.invoices.void","Void invoices","Billing",true),
        ("billing.payments.record","Record payments","Billing",false),
        ("billing.payments.refund","Refund payments","Billing",true),
        ("inventory.stock.view","View stock","Inventory",false),
        ("inventory.stock.adjust","Adjust stock","Inventory",true),
        ("inventory.transfers.create","Create transfers","Inventory",false),
        ("inventory.cycle_count.execute","Execute cycle counts","Inventory",false),
        ("inventory.warehouses.manage","Manage warehouses","Inventory",false),
        ("inventory.labels.print","Print labels","Inventory",false),
        ("inventory.scan.resolve","Resolve scans","Inventory",false),
        ("procurement.suppliers.view","View suppliers","Procurement",false),
        ("procurement.suppliers.manage","Manage suppliers","Procurement",false),
        ("procurement.po.view","View purchase orders","Procurement",false),
        ("procurement.po.create","Create purchase orders","Procurement",false),
        ("procurement.po.approve","Approve purchase orders","Procurement",false),
        ("procurement.grn.create","Create goods receipts","Procurement",false),
        ("catalog.products.view","View products","Catalog",false),
        ("catalog.products.manage","Manage products","Catalog",false),
        ("catalog.products.import","Import products","Catalog",false),
        ("catalog.prices.edit","Edit prices","Catalog",false),
        ("catalog.barcodes.view","View barcodes","Catalog",false),
        ("catalog.barcodes.manage","Manage barcodes","Catalog",false),
        ("catalog.label_templates.view","View label templates","Catalog",false),
        ("catalog.label_templates.manage","Manage label templates","Catalog",false),
        ("print.agents.register","Register print agents","Printing",false),
        ("print.agents.view","View print agents","Printing",false),
        ("admin.users.view","View users","Admin",false),
        ("admin.users.invite","Invite users","Admin",false),
        ("admin.users.manage","Manage users","Admin",true),
        ("admin.roles.view","View roles","Admin",false),
        ("admin.roles.manage","Manage roles","Admin",true),
        ("admin.settings.view","View settings","Admin",false),
        ("admin.settings.edit","Edit settings","Admin",true),
        ("admin.audit.view","View audit log","Admin",false),
        ("admin.menu.manage","Manage menu","Admin",true)
    };

    public static async Task SeedAsync(AppDbContext db, CancellationToken ct = default)
    {
        var existing = await db.Permissions.Select(p => p.Code).ToListAsync(ct);
        var missing = All.Where(a => !existing.Contains(a.Code)).ToList();
        foreach (var (code, display, category, dangerous) in missing)
        {
            db.Permissions.Add(Permission.Create(code, display, category, isDangerous: dangerous));
        }
        if (missing.Count > 0) await db.SaveChangesAsync(ct);
    }
}

public static class MenuSeed
{
    public static async Task SeedAsync(AppDbContext db, CancellationToken ct = default)
    {
        var existing = await db.MenuItems.Select(m => m.Code).ToListAsync(ct);
        var items = new List<MenuItem>();

        MenuItem? dashboard = null, sales = null, inventory = null, procurement = null, catalog = null, admin = null;

        void Ensure(string code, string name, string? route, string? icon, string? perm, Guid? parent, int sort, Action<MenuItem>? save = null)
        {
            if (existing.Contains(code)) return;
            var m = MenuItem.Create(code, name, route, icon, perm, parent, sort);
            items.Add(m);
            save?.Invoke(m);
        }

        Ensure("dashboard", "Dashboard", "/dashboard", "home", null, null, 10, m => dashboard = m);
        Ensure("sales", "Sales", null, "shopping-cart", null, null, 20, m => sales = m);
        Ensure("inventory", "Inventory", null, "box", null, null, 30, m => inventory = m);
        Ensure("procurement", "Procurement", null, "truck", null, null, 40, m => procurement = m);
        Ensure("catalog", "Catalog", null, "tag", null, null, 50, m => catalog = m);
        Ensure("admin", "Admin", null, "shield", null, null, 90, m => admin = m);

        if (items.Count > 0) { db.MenuItems.AddRange(items); await db.SaveChangesAsync(ct); items.Clear(); }

        var codeToId = await db.MenuItems.ToDictionaryAsync(m => m.Code, m => m.Id, ct);
        Guid ParentId(string code) => codeToId.TryGetValue(code, out var id) ? id : Guid.Empty;

        var children = new[]
        {
            ("sales.orders", "Orders", "/sales/orders", (string?)null, "sales.orders.view", ParentId("sales"), 10),
            ("sales.customers", "Customers", "/sales/customers", null, "sales.customers.view", ParentId("sales"), 20),
            ("sales.pos", "POS", "/sales/pos", null, "sales.pos.sell", ParentId("sales"), 30),
            ("sales.invoices", "Invoices", "/sales/invoices", null, "billing.invoices.view", ParentId("sales"), 40),
            ("inventory.stock", "Stock", "/inventory/stock", null, "inventory.stock.view", ParentId("inventory"), 10),
            ("inventory.warehouses", "Warehouses", "/inventory/warehouses", null, "inventory.stock.view", ParentId("inventory"), 20),
            ("inventory.transfers", "Transfers", "/inventory/transfers", null, "inventory.transfers.create", ParentId("inventory"), 30),
            ("inventory.movements", "Movements", "/inventory/movements", null, "inventory.stock.view", ParentId("inventory"), 35),
            ("inventory.cycle-count", "Cycle count", "/inventory/cycle-count", null, "inventory.cycle_count.execute", ParentId("inventory"), 40),
            ("procurement.suppliers", "Suppliers", "/procurement/suppliers", null, "procurement.suppliers.view", ParentId("procurement"), 10),
            ("procurement.po", "Purchase Orders", "/procurement/purchase-orders", null, "procurement.po.view", ParentId("procurement"), 20),
            ("catalog.products", "Products", "/catalog/products", null, "catalog.products.view", ParentId("catalog"), 10),
            ("catalog.prices", "Price Lists", "/catalog/price-lists", null, "catalog.prices.edit", ParentId("catalog"), 20),
            ("catalog.barcodes", "Barcodes", "/catalog/barcodes", null, "catalog.barcodes.view", ParentId("catalog"), 30),
            ("admin.users", "Users", "/admin/users", null, "admin.users.view", ParentId("admin"), 10),
            ("admin.roles", "Roles & Permissions", "/admin/roles", null, "admin.roles.view", ParentId("admin"), 20),
            ("admin.settings", "Settings", "/admin/settings", null, "admin.settings.view", ParentId("admin"), 30),
            ("admin.menu", "Menu", "/admin/menu", null, "admin.menu.manage", ParentId("admin"), 40),
            ("admin.units", "Units of measure", "/admin/units", null, "catalog.products.view", ParentId("admin"), 45),
            ("admin.audit", "Audit log", "/admin/audit", null, "admin.audit.view", ParentId("admin"), 50)
        };

        foreach (var (code, name, route, icon, perm, parent, sort) in children)
        {
            if (existing.Contains(code)) continue;
            items.Add(MenuItem.Create(code, name, route, icon, perm, parent == Guid.Empty ? null : parent, sort));
        }
        if (items.Count > 0)
        {
            db.MenuItems.AddRange(items);
            await db.SaveChangesAsync(ct);
        }
    }
}

public static class SettingDefinitionSeed
{
    public static async Task SeedAsync(AppDbContext db, CancellationToken ct = default)
    {
        var existing = await db.SettingDefinitions.Select(s => s.Key).ToListAsync(ct);
        var defs = new List<SettingDefinition>();

        void Add(string key, string name, string category, SettingDataType type, SettingScope[] scopes, string? def = null, bool sensitive = false)
        {
            if (existing.Contains(key)) return;
            defs.Add(SettingDefinition.Create(key, name, category, type, scopes, def, sensitive));
        }

        Add("ui.theme", "UI Theme", "UI", SettingDataType.String, new[] { SettingScope.User, SettingScope.Tenant }, "system");
        Add("ui.language", "Language", "UI", SettingDataType.String, new[] { SettingScope.User, SettingScope.Tenant }, "en");
        Add("sales.allow_negative_stock", "Allow negative stock", "Sales", SettingDataType.Bool, new[] { SettingScope.Tenant }, "false");
        Add("sales.default_tax_rate", "Default tax rate (%)", "Sales", SettingDataType.Decimal, new[] { SettingScope.Tenant }, "0");
        Add("sales.offline_max_hours", "POS offline max hours", "Sales", SettingDataType.Int, new[] { SettingScope.Tenant }, "4");
        Add("inventory.valuation_method", "Valuation method", "Inventory", SettingDataType.Enum, new[] { SettingScope.Tenant }, "WAC");
        Add("platform.max_upload_mb", "Max upload MB", "Platform", SettingDataType.Int, new[] { SettingScope.System }, "25");
        Add("barcode.generation_strategy", "Barcode strategy", "Inventory", SettingDataType.Enum, new[] { SettingScope.Tenant }, "Internal");
        Add("billing.dunning_days", "Dunning intervals (days)", "Billing", SettingDataType.Json, new[] { SettingScope.Tenant }, "[7,14,30]");

        if (defs.Count > 0) { db.SettingDefinitions.AddRange(defs); await db.SaveChangesAsync(ct); }
    }
}

public static class LabelTemplateSeed
{
    public static async Task SeedAsync(AppDbContext db, CancellationToken ct = default)
    {
        if (await db.LabelTemplates.AnyAsync(t => t.TenantId == null, ct)) return;

        db.LabelTemplates.Add(LabelTemplate.Create(null, "default-product-zpl", "Default product ZPL", "Product",
            LabelFormat.ZPL, 50, 25,
            "^XA^PW406^LL203^FO20,20^A0N,28,28^FD{{ProductName}}^FS^FO20,60^BY2^BCN,80,Y,N,N^FD{{Barcode}}^FS^FO20,170^A0N,22,22^FD{{Price}} {{Currency}}^FS^XZ"));

        db.LabelTemplates.Add(LabelTemplate.Create(null, "default-product-html", "Default product HTML", "Product",
            LabelFormat.HTML, 50, 25,
            "<div class='label'><div class='name'>{{ProductName}}</div><div class='barcode'>{{BarcodeImage}}</div><div class='price'>{{Price}} {{Currency}}</div></div>"));

        await db.SaveChangesAsync(ct);
    }
}

public static class SystemRoleSeed
{
    public static readonly string[] AdminPermissions = PermissionSeed.All.Select(p => p.Code).ToArray();
    public static readonly string[] ViewerPermissions = PermissionSeed.All
        .Where(p => p.Code.EndsWith(".view")).Select(p => p.Code).ToArray();
    public static readonly string[] SalesPermissions = new[]
    {
        "sales.orders.view","sales.orders.create","sales.orders.edit","sales.orders.confirm",
        "sales.customers.view","sales.customers.manage","sales.pos.sell","inventory.stock.view",
        "inventory.scan.resolve","billing.invoices.view","billing.invoices.create","billing.payments.record",
        "catalog.products.view","catalog.barcodes.view"
    };
    public static readonly string[] WarehousePermissions = new[]
    {
        "inventory.stock.view","inventory.stock.adjust","inventory.transfers.create",
        "inventory.cycle_count.execute","inventory.labels.print","inventory.scan.resolve",
        "procurement.grn.create","catalog.products.view","catalog.barcodes.view"
    };

    public static async Task SeedTenantDefaultsAsync(AppDbContext db, Guid tenantId, Guid createdBy, CancellationToken ct = default)
    {
        var existing = await db.Roles.Where(r => r.TenantId == tenantId).Select(r => r.Code).ToListAsync(ct);

        var map = new[]
        {
            ("tenant-admin", "Tenant Admin", AdminPermissions, false, true),
            ("viewer", "Viewer", ViewerPermissions, true, false),
            ("sales", "Sales", SalesPermissions, false, false),
            ("warehouse", "Warehouse", WarehousePermissions, false, false)
        };

        var permIdByCode = await db.Permissions.ToDictionaryAsync(p => p.Code, p => p.Id, ct);

        foreach (var (code, name, codes, isDefault, isAdmin) in map)
        {
            if (existing.Contains(code)) continue;
            var role = Role.CreateTenantRole(tenantId, code, name, isDefault: isDefault);
            if (isAdmin) role.GetType().GetProperty("IsSystem")!.SetValue(role, true);
            db.Roles.Add(role);
            await db.SaveChangesAsync(ct);
            foreach (var pCode in codes)
            {
                if (permIdByCode.TryGetValue(pCode, out var pid))
                    db.RolePermissions.Add(RolePermission.Grant(role.Id, pid, createdBy, DataScope.All));
            }
            await db.SaveChangesAsync(ct);
        }
    }
}
