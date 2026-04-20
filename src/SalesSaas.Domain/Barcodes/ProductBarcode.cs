using SalesSaas.Domain.Common;

namespace SalesSaas.Domain.Barcodes;

public enum BarcodeSymbology { EAN13, UPCA, CODE128, CODE39, QR, DATAMATRIX, GS1_128 }

public enum BarcodeSource { Manufacturer, Internal, Imported }

public sealed class ProductBarcode : TenantEntity
{
    public Guid ProductVariantId { get; private set; }
    public string Code { get; private set; } = null!;
    public BarcodeSymbology Symbology { get; private set; }
    public bool IsPrimary { get; private set; }
    public BarcodeSource Source { get; private set; }
    public int PackSize { get; private set; } = 1;
    public Guid? UomId { get; private set; }
    public bool IsActive { get; private set; } = true;

    private ProductBarcode() { }

    public static ProductBarcode Create(Guid tenantId, Guid variantId, string code, BarcodeSymbology sym,
        BarcodeSource source = BarcodeSource.Internal, int packSize = 1, bool isPrimary = false, Guid? uomId = null)
    {
        if (string.IsNullOrWhiteSpace(code)) throw new InvalidBarcodeException("Code is required");
        if (packSize < 1) throw new InvalidBarcodeException("PackSize must be >= 1");
        return new ProductBarcode
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            ProductVariantId = variantId,
            Code = code,
            Symbology = sym,
            Source = source,
            PackSize = packSize,
            IsPrimary = isPrimary,
            UomId = uomId
        };
    }

    public void Deactivate() => IsActive = false;
    public void MakePrimary() => IsPrimary = true;
}

public enum ScanEntityType { BIN, BATCH, SERIAL, CARTON, SO, PO, GRN, TRANSFER }

public sealed class ScanEntity : TenantEntity
{
    public ScanEntityType Type { get; private set; }
    public Guid EntityId { get; private set; }
    public string Code { get; private set; } = null!;
    public BarcodeSymbology Symbology { get; private set; } = BarcodeSymbology.CODE128;

    private ScanEntity() { }

    public static ScanEntity Create(Guid tenantId, ScanEntityType type, Guid entityId, string code, BarcodeSymbology sym = BarcodeSymbology.CODE128)
        => new()
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            Type = type,
            EntityId = entityId,
            Code = code,
            Symbology = sym
        };
}

public enum LabelFormat { HTML, ZPL, TSPL, ESC_POS }

public sealed class LabelTemplate : Entity
{
    public Guid? TenantId { get; private set; }
    public string Code { get; private set; } = null!;
    public string Name { get; private set; } = null!;
    public string Target { get; private set; } = null!;
    public LabelFormat Format { get; private set; }
    public decimal WidthMm { get; private set; }
    public decimal HeightMm { get; private set; }
    public int DpiMono { get; private set; } = 203;
    public string TemplateBody { get; private set; } = null!;
    public bool IsDefault { get; private set; }
    public bool IsActive { get; private set; } = true;

    private LabelTemplate() { }

    public static LabelTemplate Create(Guid? tenantId, string code, string name, string target,
        LabelFormat format, decimal widthMm, decimal heightMm, string body)
        => new()
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            Code = code,
            Name = name,
            Target = target,
            Format = format,
            WidthMm = widthMm,
            HeightMm = heightMm,
            TemplateBody = body
        };
}

public static class Ean13
{
    public static bool IsValid(string code)
    {
        if (code is null || code.Length != 13) return false;
        foreach (var c in code) if (!char.IsDigit(c)) return false;
        return CheckDigit(code[..12]) == (code[12] - '0');
    }

    public static int CheckDigit(string first12)
    {
        if (first12 is null || first12.Length != 12) throw new ArgumentException("Need 12 digits", nameof(first12));
        int sum = 0;
        for (int i = 0; i < 12; i++)
        {
            int d = first12[i] - '0';
            sum += (i % 2 == 0) ? d : d * 3;
        }
        return (10 - (sum % 10)) % 10;
    }
}

public static class UpcA
{
    public static bool IsValid(string code)
    {
        if (code is null || code.Length != 12) return false;
        foreach (var c in code) if (!char.IsDigit(c)) return false;
        int sum = 0;
        for (int i = 0; i < 11; i++)
        {
            int d = code[i] - '0';
            sum += (i % 2 == 0) ? d * 3 : d;
        }
        int check = (10 - (sum % 10)) % 10;
        return check == (code[11] - '0');
    }
}
