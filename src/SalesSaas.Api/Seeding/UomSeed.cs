using Microsoft.EntityFrameworkCore;
using SalesSaas.Domain.Catalog;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Api.Seeding;

public static class UomSeed
{
    public record UomDefault(string Code, string Name, UomCategory Category, decimal BaseFactor, bool IsBase, string? Symbol);

    public static readonly UomDefault[] Defaults = new[]
    {
        new UomDefault("EA",  "Each",        UomCategory.Count,  1m,       true,  null),
        new UomDefault("DZ",  "Dozen",       UomCategory.Count,  12m,      false, "dz"),
        new UomDefault("CTN", "Carton",      UomCategory.Count,  24m,      false, null),
        new UomDefault("BOX", "Box",         UomCategory.Count,  6m,       false, null),
        new UomDefault("PK",  "Pack",        UomCategory.Count,  10m,      false, null),

        new UomDefault("KG",  "Kilogram",    UomCategory.Weight, 1m,       true,  "kg"),
        new UomDefault("G",   "Gram",        UomCategory.Weight, 0.001m,   false, "g"),
        new UomDefault("LB",  "Pound",       UomCategory.Weight, 0.4536m,  false, "lb"),
        new UomDefault("OZ",  "Ounce",       UomCategory.Weight, 0.02835m, false, "oz"),
        new UomDefault("T",   "Tonne",       UomCategory.Weight, 1000m,    false, "t"),

        new UomDefault("L",   "Litre",       UomCategory.Volume, 1m,       true,  "L"),
        new UomDefault("ML",  "Millilitre",  UomCategory.Volume, 0.001m,   false, "ml"),
        new UomDefault("GAL", "Gallon (US)", UomCategory.Volume, 3.7854m,  false, "gal"),

        new UomDefault("M",   "Metre",       UomCategory.Length, 1m,       true,  "m"),
        new UomDefault("CM",  "Centimetre",  UomCategory.Length, 0.01m,    false, "cm"),
        new UomDefault("MM",  "Millimetre",  UomCategory.Length, 0.001m,   false, "mm"),
        new UomDefault("FT",  "Foot",        UomCategory.Length, 0.3048m,  false, "ft"),
        new UomDefault("IN",  "Inch",        UomCategory.Length, 0.0254m,  false, "in"),

        new UomDefault("M2",  "Square metre", UomCategory.Area,  1m,       true,  "m²"),
        new UomDefault("HR",  "Hour",         UomCategory.Time,  3600m,    false, "h"),
        new UomDefault("MIN", "Minute",       UomCategory.Time,  60m,      false, "min"),
        new UomDefault("SEC", "Second",       UomCategory.Time,  1m,       true,  "s"),
    };

    /// <summary>Adds new columns to the uom table for DBs that were provisioned before they existed.</summary>
    public static async Task EnsureSchemaAsync(AppDbContext db, CancellationToken ct = default)
    {
        try
        {
            await db.Database.ExecuteSqlRawAsync(@"
                ALTER TABLE uom ADD COLUMN IF NOT EXISTS category integer NOT NULL DEFAULT 0;
                ALTER TABLE uom ADD COLUMN IF NOT EXISTS symbol varchar(8) NULL;
                ALTER TABLE uom ADD COLUMN IF NOT EXISTS base_factor numeric(18,6) NOT NULL DEFAULT 1;
                ALTER TABLE uom ADD COLUMN IF NOT EXISTS is_base boolean NOT NULL DEFAULT false;
                ALTER TABLE uom ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;
                CREATE INDEX IF NOT EXISTS ix_uom_tenant_category ON uom (tenant_id, category);

                -- Backfill well-known codes for tenants seeded before this migration
                UPDATE uom SET category=0, base_factor=1,     is_base=true,  symbol=NULL  WHERE code='EA'  AND is_base=false;
                UPDATE uom SET category=0, base_factor=12,    is_base=false, symbol=NULL  WHERE code='DZ'  AND base_factor=1;
                UPDATE uom SET category=0, base_factor=24,    is_base=false, symbol=NULL  WHERE code='CTN' AND base_factor=1;
                UPDATE uom SET category=0, base_factor=6,     is_base=false, symbol=NULL  WHERE code='BOX' AND base_factor=1;
                UPDATE uom SET category=1, base_factor=1,     is_base=true,  symbol='kg'  WHERE code='KG';
                UPDATE uom SET category=1, base_factor=0.001, is_base=false, symbol='g'   WHERE code='G';
                UPDATE uom SET category=3, base_factor=1,     is_base=true,  symbol='L'   WHERE code='L';
                UPDATE uom SET category=3, base_factor=0.001, is_base=false, symbol='ml'  WHERE code='ML';
                UPDATE uom SET category=2, base_factor=1,     is_base=true,  symbol='m'   WHERE code='M';
                UPDATE uom SET category=2, base_factor=0.01,  is_base=false, symbol='cm'  WHERE code='CM';
            ", ct);
        }
        catch
        {
            // Table may not exist yet on first boot; ignore — EF will create it with full schema.
        }
    }

    /// <summary>Inserts any standard units that are missing for a tenant.</summary>
    public static async Task SeedTenantDefaultsAsync(AppDbContext db, Guid tenantId, CancellationToken ct = default)
    {
        var existing = await db.UnitsOfMeasure.IgnoreQueryFilters()
            .Where(u => u.TenantId == tenantId)
            .Select(u => u.Code).ToListAsync(ct);
        var existingSet = new HashSet<string>(existing, StringComparer.OrdinalIgnoreCase);

        var added = 0;
        foreach (var d in Defaults)
        {
            if (existingSet.Contains(d.Code)) continue;
            db.UnitsOfMeasure.Add(UnitOfMeasure.Create(tenantId, d.Code, d.Name, d.Category, d.BaseFactor, d.IsBase, d.Symbol));
            added++;
        }
        if (added > 0) await db.SaveChangesAsync(ct);
    }
}
