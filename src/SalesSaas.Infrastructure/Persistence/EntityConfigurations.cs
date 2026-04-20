using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using SalesSaas.Domain.Audit;
using SalesSaas.Domain.Barcodes;
using SalesSaas.Domain.Catalog;
using SalesSaas.Domain.Identity;
using SalesSaas.Domain.Inventory;
using SalesSaas.Domain.Procurement;
using SalesSaas.Domain.Sales;
using SalesSaas.Domain.Settings;
using SalesSaas.Domain.Tenants;

namespace SalesSaas.Infrastructure.Persistence;

public sealed class TenantConfig : IEntityTypeConfiguration<Tenant>
{
    public void Configure(EntityTypeBuilder<Tenant> b)
    {
        b.ToTable("tenant");
        b.HasKey(x => x.Id);
        b.Property(x => x.Name).HasMaxLength(200).IsRequired();
        b.Property(x => x.Subdomain).HasMaxLength(80).IsRequired();
        b.HasIndex(x => x.Subdomain).IsUnique();
        b.Property(x => x.ShortCode).HasMaxLength(16).IsRequired();
        b.HasIndex(x => x.ShortCode).IsUnique();
        b.Property(x => x.BaseCurrency).HasMaxLength(3);
        b.Property(x => x.Timezone).HasMaxLength(64);
        b.Property(x => x.Status).HasConversion<int>();
    }
}

public sealed class PlanConfig : IEntityTypeConfiguration<Plan>
{
    public void Configure(EntityTypeBuilder<Plan> b)
    {
        b.ToTable("plan");
        b.HasKey(x => x.Id);
        b.Property(x => x.Code).HasMaxLength(50).IsRequired();
        b.HasIndex(x => x.Code).IsUnique();
        b.Property(x => x.Name).HasMaxLength(100).IsRequired();
        b.Property(x => x.MonthlyPrice).HasPrecision(18, 2);
        b.Property(x => x.FeaturesJson).HasColumnType("jsonb").HasColumnName("features");
    }
}

public sealed class SubscriptionConfig : IEntityTypeConfiguration<Subscription>
{
    public void Configure(EntityTypeBuilder<Subscription> b)
    {
        b.ToTable("subscription");
        b.HasKey(x => x.Id);
        b.HasIndex(x => x.TenantId);
    }
}

public sealed class UserConfig : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> b)
    {
        b.ToTable("app_user");
        b.HasKey(x => x.Id);
        b.Property(x => x.Email).HasMaxLength(256).IsRequired();
        b.HasIndex(x => x.Email).IsUnique();
        b.Property(x => x.PasswordHash).IsRequired();
        b.Property(x => x.Status).HasConversion<int>();
    }
}

public sealed class TenantUserConfig : IEntityTypeConfiguration<TenantUser>
{
    public void Configure(EntityTypeBuilder<TenantUser> b)
    {
        b.ToTable("tenant_user");
        b.HasKey(x => x.Id);
        b.HasIndex(x => new { x.TenantId, x.UserId }).IsUnique();
    }
}

public sealed class RefreshTokenConfig : IEntityTypeConfiguration<RefreshToken>
{
    public void Configure(EntityTypeBuilder<RefreshToken> b)
    {
        b.ToTable("refresh_token");
        b.HasKey(x => x.Id);
        b.Property(x => x.TokenHash).HasMaxLength(128);
        b.HasIndex(x => x.TokenHash).IsUnique();
    }
}

public sealed class PermissionConfig : IEntityTypeConfiguration<Permission>
{
    public void Configure(EntityTypeBuilder<Permission> b)
    {
        b.ToTable("permission");
        b.HasKey(x => x.Id);
        b.Property(x => x.Code).HasMaxLength(150).IsRequired();
        b.HasIndex(x => x.Code).IsUnique();
        b.Property(x => x.Module).HasMaxLength(50).IsRequired();
        b.Property(x => x.Resource).HasMaxLength(100).IsRequired();
        b.Property(x => x.Action).HasMaxLength(50).IsRequired();
        b.HasIndex(x => new { x.Module, x.Resource });
    }
}

public sealed class RoleConfig : IEntityTypeConfiguration<Role>
{
    public void Configure(EntityTypeBuilder<Role> b)
    {
        b.ToTable("role");
        b.HasKey(x => x.Id);
        b.Property(x => x.Code).HasMaxLength(100).IsRequired();
        b.Property(x => x.Name).HasMaxLength(100).IsRequired();
        b.HasIndex(x => new { x.TenantId, x.Code }).IsUnique();
    }
}

public sealed class RolePermissionConfig : IEntityTypeConfiguration<RolePermission>
{
    public void Configure(EntityTypeBuilder<RolePermission> b)
    {
        b.ToTable("role_permission");
        b.HasKey(x => x.Id);
        b.HasIndex(x => new { x.RoleId, x.PermissionId }).IsUnique();
        b.Property(x => x.DataScope).HasConversion<int>();
        b.Property(x => x.ScopeFilterJson).HasColumnType("jsonb");
    }
}

public sealed class TenantUserRoleConfig : IEntityTypeConfiguration<TenantUserRole>
{
    public void Configure(EntityTypeBuilder<TenantUserRole> b)
    {
        b.ToTable("tenant_user_role");
        b.HasKey(x => x.Id);
        b.HasIndex(x => new { x.TenantId, x.UserId, x.RoleId }).IsUnique();
    }
}

public sealed class TenantUserScopeConfig : IEntityTypeConfiguration<TenantUserScope>
{
    public void Configure(EntityTypeBuilder<TenantUserScope> b)
    {
        b.ToTable("tenant_user_scope");
        b.HasKey(x => x.Id);
        b.Property(x => x.ScopeType).HasConversion<string>().HasMaxLength(30);
        b.HasIndex(x => new { x.TenantId, x.UserId, x.ScopeType, x.ScopeEntityId }).IsUnique();
    }
}

public sealed class MenuItemConfig : IEntityTypeConfiguration<MenuItem>
{
    public void Configure(EntityTypeBuilder<MenuItem> b)
    {
        b.ToTable("menu_item");
        b.HasKey(x => x.Id);
        b.Property(x => x.Code).HasMaxLength(100).IsRequired();
        b.HasIndex(x => x.Code).IsUnique();
        b.Property(x => x.DisplayName).HasMaxLength(100);
        b.Property(x => x.Route).HasMaxLength(200);
        b.Property(x => x.RequiredPermissionCode).HasMaxLength(150);
    }
}

public sealed class TenantMenuOverrideConfig : IEntityTypeConfiguration<TenantMenuOverride>
{
    public void Configure(EntityTypeBuilder<TenantMenuOverride> b)
    {
        b.ToTable("tenant_menu_override");
        b.HasKey(x => x.Id);
        b.HasIndex(x => new { x.TenantId, x.MenuItemId }).IsUnique();
    }
}

public sealed class SettingDefinitionConfig : IEntityTypeConfiguration<SettingDefinition>
{
    public void Configure(EntityTypeBuilder<SettingDefinition> b)
    {
        b.ToTable("setting_definition");
        b.HasKey(x => x.Key);
        b.Property(x => x.Key).HasMaxLength(150);
        b.Property(x => x.DisplayName).HasMaxLength(200);
        b.Property(x => x.Category).HasMaxLength(50);
        b.Property(x => x.DataType).HasConversion<string>().HasMaxLength(20);
        b.Property(x => x.AllowedScopes).HasMaxLength(50);
    }
}

public sealed class SystemSettingConfig : IEntityTypeConfiguration<SystemSetting>
{
    public void Configure(EntityTypeBuilder<SystemSetting> b)
    {
        b.ToTable("system_setting");
        b.HasKey(x => x.Key);
        b.Property(x => x.Key).HasMaxLength(150);
    }
}

public sealed class TenantSettingConfig : IEntityTypeConfiguration<TenantSetting>
{
    public void Configure(EntityTypeBuilder<TenantSetting> b)
    {
        b.ToTable("tenant_setting");
        b.HasKey(x => new { x.TenantId, x.Key });
        b.Property(x => x.Key).HasMaxLength(150);
    }
}

public sealed class UserSettingConfig : IEntityTypeConfiguration<UserSetting>
{
    public void Configure(EntityTypeBuilder<UserSetting> b)
    {
        b.ToTable("user_setting");
        b.HasKey(x => new { x.UserId, x.Key });
        b.Property(x => x.Key).HasMaxLength(150);
    }
}

public sealed class CategoryConfig : IEntityTypeConfiguration<Category>
{
    public void Configure(EntityTypeBuilder<Category> b)
    {
        b.ToTable("category");
        b.HasKey(x => x.Id);
        b.Property(x => x.Name).HasMaxLength(150);
        b.HasIndex(x => new { x.TenantId, x.Name });
    }
}

public sealed class BrandConfig : IEntityTypeConfiguration<Brand>
{
    public void Configure(EntityTypeBuilder<Brand> b)
    {
        b.ToTable("brand");
        b.HasKey(x => x.Id);
        b.Property(x => x.Name).HasMaxLength(150);
    }
}

public sealed class UomConfig : IEntityTypeConfiguration<UnitOfMeasure>
{
    public void Configure(EntityTypeBuilder<UnitOfMeasure> b)
    {
        b.ToTable("uom");
        b.HasKey(x => x.Id);
        b.Property(x => x.Code).HasMaxLength(16);
        b.Property(x => x.Name).HasMaxLength(64);
        b.Property(x => x.Symbol).HasMaxLength(8);
        b.Property(x => x.Category).HasConversion<int>();
        b.Property(x => x.BaseFactor).HasColumnType("numeric(18,6)");
        b.HasIndex(x => new { x.TenantId, x.Code }).IsUnique();
        b.HasIndex(x => new { x.TenantId, x.Category });
    }
}

public sealed class ProductConfig : IEntityTypeConfiguration<Product>
{
    public void Configure(EntityTypeBuilder<Product> b)
    {
        b.ToTable("product");
        b.HasKey(x => x.Id);
        b.Property(x => x.Sku).HasMaxLength(80).IsRequired();
        b.HasIndex(x => new { x.TenantId, x.Sku }).IsUnique();
        b.Property(x => x.Name).HasMaxLength(300);
        b.HasMany(x => x.Variants).WithOne().HasForeignKey(x => x.ProductId);
    }
}

public sealed class VariantConfig : IEntityTypeConfiguration<ProductVariant>
{
    public void Configure(EntityTypeBuilder<ProductVariant> b)
    {
        b.ToTable("product_variant");
        b.HasKey(x => x.Id);
        b.Property(x => x.Sku).HasMaxLength(80).IsRequired();
        b.HasIndex(x => new { x.TenantId, x.Sku }).IsUnique();
        b.Property(x => x.CostPrice).HasPrecision(18, 4);
        b.Property(x => x.SellingPrice).HasPrecision(18, 4);
        b.Property(x => x.Currency).HasMaxLength(3);
        b.Property(x => x.AttributeValuesJson).HasColumnType("jsonb");
    }
}

public sealed class PriceListConfig : IEntityTypeConfiguration<PriceList>
{
    public void Configure(EntityTypeBuilder<PriceList> b)
    {
        b.ToTable("price_list");
        b.HasKey(x => x.Id);
        b.Property(x => x.Name).HasMaxLength(100);
    }
}

public sealed class PriceListItemConfig : IEntityTypeConfiguration<PriceListItem>
{
    public void Configure(EntityTypeBuilder<PriceListItem> b)
    {
        b.ToTable("price_list_item");
        b.HasKey(x => x.Id);
        b.Property(x => x.Price).HasPrecision(18, 4);
        b.HasIndex(x => new { x.PriceListId, x.ProductVariantId, x.MinQty }).IsUnique();
    }
}

public sealed class ProductBarcodeConfig : IEntityTypeConfiguration<ProductBarcode>
{
    public void Configure(EntityTypeBuilder<ProductBarcode> b)
    {
        b.ToTable("product_barcode");
        b.HasKey(x => x.Id);
        b.Property(x => x.Code).HasMaxLength(64);
        b.Property(x => x.Symbology).HasConversion<string>().HasMaxLength(20);
        b.Property(x => x.Source).HasConversion<string>().HasMaxLength(20);
        b.HasIndex(x => new { x.TenantId, x.Code, x.Symbology })
            .IsUnique()
            .HasFilter("is_active = TRUE");
        b.HasIndex(x => x.ProductVariantId);
    }
}

public sealed class ScanEntityConfig : IEntityTypeConfiguration<ScanEntity>
{
    public void Configure(EntityTypeBuilder<ScanEntity> b)
    {
        b.ToTable("scan_entity");
        b.HasKey(x => x.Id);
        b.Property(x => x.Type).HasConversion<string>().HasMaxLength(20);
        b.Property(x => x.Code).HasMaxLength(64);
        b.Property(x => x.Symbology).HasConversion<string>().HasMaxLength(20);
        b.HasIndex(x => new { x.TenantId, x.Code }).IsUnique();
        b.HasIndex(x => new { x.Type, x.EntityId });
    }
}

public sealed class LabelTemplateConfig : IEntityTypeConfiguration<LabelTemplate>
{
    public void Configure(EntityTypeBuilder<LabelTemplate> b)
    {
        b.ToTable("label_template");
        b.HasKey(x => x.Id);
        b.Property(x => x.Code).HasMaxLength(50);
        b.Property(x => x.Name).HasMaxLength(100);
        b.Property(x => x.Format).HasConversion<string>().HasMaxLength(20);
        b.Property(x => x.Target).HasMaxLength(20);
        b.Property(x => x.WidthMm).HasPrecision(6, 2);
        b.Property(x => x.HeightMm).HasPrecision(6, 2);
    }
}

public sealed class WarehouseConfig : IEntityTypeConfiguration<Warehouse>
{
    public void Configure(EntityTypeBuilder<Warehouse> b)
    {
        b.ToTable("warehouse");
        b.HasKey(x => x.Id);
        b.Property(x => x.Code).HasMaxLength(32);
        b.Property(x => x.Name).HasMaxLength(150);
        b.HasIndex(x => new { x.TenantId, x.Code }).IsUnique();
    }
}

public sealed class StockMovementConfig : IEntityTypeConfiguration<StockMovement>
{
    public void Configure(EntityTypeBuilder<StockMovement> b)
    {
        b.ToTable("stock_movement");
        b.HasKey(x => x.Id);
        b.Property(x => x.Qty).HasPrecision(18, 4);
        b.Property(x => x.UnitCost).HasPrecision(18, 4);
        b.Property(x => x.MovementType).HasConversion<int>();
        b.Property(x => x.ReferenceType).HasMaxLength(30);
        b.Property(x => x.BatchNo).HasMaxLength(64);
        b.Property(x => x.SerialNo).HasMaxLength(64);
        b.HasIndex(x => new { x.TenantId, x.WarehouseId, x.ProductVariantId, x.OccurredAt });
    }
}

public sealed class StockLevelConfig : IEntityTypeConfiguration<StockLevel>
{
    public void Configure(EntityTypeBuilder<StockLevel> b)
    {
        b.ToTable("stock_level");
        b.HasKey(x => x.Id);
        b.Property(x => x.OnHandQty).HasPrecision(18, 4);
        b.Property(x => x.ReservedQty).HasPrecision(18, 4);
        b.Property(x => x.MovingAverageCost).HasPrecision(18, 4);
        b.Property(x => x.ReorderPoint).HasPrecision(18, 4);
        b.Property(x => x.ReorderQty).HasPrecision(18, 4);
        b.Ignore(x => x.AvailableQty);
        b.Ignore(x => x.Available);
        b.HasIndex(x => new { x.TenantId, x.WarehouseId, x.ProductVariantId }).IsUnique();
    }
}

public sealed class StockReservationConfig : IEntityTypeConfiguration<StockReservation>
{
    public void Configure(EntityTypeBuilder<StockReservation> b)
    {
        b.ToTable("stock_reservation");
        b.HasKey(x => x.Id);
        b.Property(x => x.Qty).HasPrecision(18, 4);
        b.Property(x => x.Status).HasConversion<int>();
    }
}

public sealed class BatchConfig : IEntityTypeConfiguration<Batch>
{
    public void Configure(EntityTypeBuilder<Batch> b)
    {
        b.ToTable("batch");
        b.HasKey(x => x.Id);
        b.Property(x => x.BatchNo).HasMaxLength(64);
        b.HasIndex(x => new { x.TenantId, x.ProductVariantId, x.BatchNo }).IsUnique();
    }
}

public sealed class CustomerConfig : IEntityTypeConfiguration<Customer>
{
    public void Configure(EntityTypeBuilder<Customer> b)
    {
        b.ToTable("customer");
        b.HasKey(x => x.Id);
        b.Property(x => x.Code).HasMaxLength(32);
        b.Property(x => x.Name).HasMaxLength(200);
        b.Property(x => x.CreditLimit).HasPrecision(18, 2);
        b.HasIndex(x => new { x.TenantId, x.Code }).IsUnique();
    }
}

public sealed class SalesOrderConfig : IEntityTypeConfiguration<SalesOrder>
{
    public void Configure(EntityTypeBuilder<SalesOrder> b)
    {
        b.ToTable("sales_order");
        b.HasKey(x => x.Id);
        b.Property(x => x.OrderNo).HasMaxLength(40);
        b.Property(x => x.Status).HasConversion<int>();
        b.Property(x => x.Currency).HasMaxLength(3);
        b.Property(x => x.SubTotal).HasPrecision(18, 4);
        b.Property(x => x.TaxTotal).HasPrecision(18, 4);
        b.Property(x => x.DiscountTotal).HasPrecision(18, 4);
        b.Property(x => x.TotalAmount).HasPrecision(18, 2);
        b.Property(x => x.IdempotencyKey).HasMaxLength(64);
        b.HasIndex(x => new { x.TenantId, x.OrderNo }).IsUnique();
        b.HasIndex(x => new { x.TenantId, x.IdempotencyKey }).HasFilter("idempotency_key IS NOT NULL");
        b.HasMany(x => x.Lines).WithOne().HasForeignKey(x => x.SalesOrderId);
    }
}

public sealed class SalesOrderLineConfig : IEntityTypeConfiguration<SalesOrderLine>
{
    public void Configure(EntityTypeBuilder<SalesOrderLine> b)
    {
        b.ToTable("sales_order_line");
        b.HasKey(x => x.Id);
        b.Property(x => x.Qty).HasPrecision(18, 4);
        b.Property(x => x.UnitPrice).HasPrecision(18, 4);
        b.Property(x => x.DiscountPct).HasPrecision(5, 2);
        b.Property(x => x.TaxPct).HasPrecision(5, 2);
        b.Ignore(x => x.LineSubtotal);
        b.Ignore(x => x.DiscountAmount);
        b.Ignore(x => x.AfterDiscount);
        b.Ignore(x => x.TaxAmount);
        b.Ignore(x => x.LineTotal);
    }
}

public sealed class InvoiceConfig : IEntityTypeConfiguration<Invoice>
{
    public void Configure(EntityTypeBuilder<Invoice> b)
    {
        b.ToTable("invoice");
        b.HasKey(x => x.Id);
        b.Property(x => x.InvoiceNo).HasMaxLength(40);
        b.Property(x => x.Status).HasConversion<int>();
        b.Property(x => x.Currency).HasMaxLength(3);
        b.Property(x => x.TotalAmount).HasPrecision(18, 2);
        b.Property(x => x.AmountPaid).HasPrecision(18, 2);
        b.Ignore(x => x.Balance);
        b.HasIndex(x => new { x.TenantId, x.InvoiceNo }).IsUnique();
        b.HasMany(x => x.Lines).WithOne().HasForeignKey(x => x.InvoiceId);
    }
}

public sealed class InvoiceLineConfig : IEntityTypeConfiguration<InvoiceLine>
{
    public void Configure(EntityTypeBuilder<InvoiceLine> b)
    {
        b.ToTable("invoice_line");
        b.HasKey(x => x.Id);
        b.Property(x => x.Qty).HasPrecision(18, 4);
        b.Property(x => x.UnitPrice).HasPrecision(18, 4);
        b.Property(x => x.DiscountPct).HasPrecision(5, 2);
        b.Property(x => x.TaxPct).HasPrecision(5, 2);
        b.Ignore(x => x.LineSubtotal);
        b.Ignore(x => x.DiscountAmount);
        b.Ignore(x => x.AfterDiscount);
        b.Ignore(x => x.TaxAmount);
        b.Ignore(x => x.LineTotal);
    }
}

public sealed class PaymentConfig : IEntityTypeConfiguration<Payment>
{
    public void Configure(EntityTypeBuilder<Payment> b)
    {
        b.ToTable("payment");
        b.HasKey(x => x.Id);
        b.Property(x => x.Amount).HasPrecision(18, 2);
        b.Property(x => x.Method).HasConversion<int>();
        b.Property(x => x.Currency).HasMaxLength(3);
        b.Property(x => x.GatewayReference).HasMaxLength(150);
        b.Property(x => x.IdempotencyKey).HasMaxLength(64);
        b.HasMany(x => x.Allocations).WithOne().HasForeignKey(x => x.PaymentId);
    }
}

public sealed class PaymentAllocationConfig : IEntityTypeConfiguration<PaymentAllocation>
{
    public void Configure(EntityTypeBuilder<PaymentAllocation> b)
    {
        b.ToTable("payment_allocation");
        b.HasKey(x => x.Id);
        b.Property(x => x.AmountAllocated).HasPrecision(18, 2);
    }
}

public sealed class SupplierConfig : IEntityTypeConfiguration<Supplier>
{
    public void Configure(EntityTypeBuilder<Supplier> b)
    {
        b.ToTable("supplier");
        b.HasKey(x => x.Id);
        b.Property(x => x.Code).HasMaxLength(32);
        b.Property(x => x.Name).HasMaxLength(200);
        b.HasIndex(x => new { x.TenantId, x.Code }).IsUnique();
    }
}

public sealed class PurchaseOrderConfig : IEntityTypeConfiguration<PurchaseOrder>
{
    public void Configure(EntityTypeBuilder<PurchaseOrder> b)
    {
        b.ToTable("purchase_order");
        b.HasKey(x => x.Id);
        b.Property(x => x.PoNo).HasMaxLength(40);
        b.Property(x => x.Status).HasConversion<int>();
        b.Property(x => x.Currency).HasMaxLength(3);
        b.Property(x => x.TotalAmount).HasPrecision(18, 2);
        b.HasIndex(x => new { x.TenantId, x.PoNo }).IsUnique();
        b.HasMany(x => x.Lines).WithOne().HasForeignKey(x => x.PurchaseOrderId);
    }
}

public sealed class PurchaseOrderLineConfig : IEntityTypeConfiguration<PurchaseOrderLine>
{
    public void Configure(EntityTypeBuilder<PurchaseOrderLine> b)
    {
        b.ToTable("purchase_order_line");
        b.HasKey(x => x.Id);
        b.Property(x => x.Qty).HasPrecision(18, 4);
        b.Property(x => x.QtyReceived).HasPrecision(18, 4);
        b.Property(x => x.UnitCost).HasPrecision(18, 4);
        b.Ignore(x => x.LineTotal);
    }
}

public sealed class GoodsReceiptConfig : IEntityTypeConfiguration<GoodsReceipt>
{
    public void Configure(EntityTypeBuilder<GoodsReceipt> b)
    {
        b.ToTable("goods_receipt");
        b.HasKey(x => x.Id);
        b.HasMany(x => x.Lines).WithOne().HasForeignKey(x => x.GoodsReceiptId);
    }
}

public sealed class GoodsReceiptLineConfig : IEntityTypeConfiguration<GoodsReceiptLine>
{
    public void Configure(EntityTypeBuilder<GoodsReceiptLine> b)
    {
        b.ToTable("goods_receipt_line");
        b.HasKey(x => x.Id);
        b.Property(x => x.QtyReceived).HasPrecision(18, 4);
        b.Property(x => x.BatchNo).HasMaxLength(64);
    }
}

public sealed class AuditLogConfig : IEntityTypeConfiguration<AuditLog>
{
    public void Configure(EntityTypeBuilder<AuditLog> b)
    {
        b.ToTable("audit_log");
        b.HasKey(x => x.Id);
        b.Property(x => x.Action).HasMaxLength(100);
        b.Property(x => x.EntityType).HasMaxLength(100);
        b.Property(x => x.EntityId).HasMaxLength(64);
        b.Property(x => x.TraceId).HasMaxLength(64);
        b.Property(x => x.BeforeJson).HasColumnType("jsonb");
        b.Property(x => x.AfterJson).HasColumnType("jsonb");
        b.HasIndex(x => new { x.TenantId, x.OccurredAt });
    }
}
