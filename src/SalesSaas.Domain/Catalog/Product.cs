using SalesSaas.Domain.Common;

namespace SalesSaas.Domain.Catalog;

public enum ProductStatus { Active = 1, Discontinued = 2, Draft = 0 }

public sealed class Category : TenantEntity
{
    public Guid? ParentId { get; private set; }
    public string Name { get; private set; } = null!;
    public string Path { get; private set; } = null!;

    private Category() { }

    public static Category Create(Guid tenantId, string name, Guid? parentId = null, string? path = null)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, Name = name, ParentId = parentId, Path = path ?? name };
}

public sealed class Brand : TenantEntity
{
    public string Name { get; private set; } = null!;

    private Brand() { }
    public static Brand Create(Guid tenantId, string name) => new() { Id = Guid.NewGuid(), TenantId = tenantId, Name = name };
}

public enum UomCategory { Count = 0, Weight = 1, Length = 2, Volume = 3, Area = 4, Time = 5, Other = 6 }

public sealed class UnitOfMeasure : TenantEntity
{
    public string Code { get; private set; } = null!;
    public string Name { get; private set; } = null!;
    public UomCategory Category { get; private set; } = UomCategory.Count;
    public string? Symbol { get; private set; }
    public decimal BaseFactor { get; private set; } = 1m;
    public bool IsBase { get; private set; }
    public bool IsActive { get; private set; } = true;

    private UnitOfMeasure() { }

    public static UnitOfMeasure Create(Guid tenantId, string code, string name,
        UomCategory category = UomCategory.Count, decimal baseFactor = 1m, bool isBase = false, string? symbol = null)
        => new()
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            Code = code,
            Name = name,
            Category = category,
            BaseFactor = baseFactor,
            IsBase = isBase,
            Symbol = symbol
        };

    public void Update(string code, string name, UomCategory category, decimal baseFactor, bool isBase, string? symbol)
    {
        if (baseFactor <= 0) throw new DomainException("INVALID_FACTOR", "BaseFactor must be > 0");
        Code = code; Name = name; Category = category;
        BaseFactor = baseFactor; IsBase = isBase; Symbol = symbol;
    }

    public void Deactivate() => IsActive = false;
    public void Activate() => IsActive = true;
}

public sealed class Product : AggregateRoot
{
    public string Sku { get; private set; } = null!;
    public string Name { get; private set; } = null!;
    public string? Description { get; private set; }
    public Guid? CategoryId { get; private set; }
    public Guid? BrandId { get; private set; }
    public Guid BaseUomId { get; private set; }
    public bool IsVariantParent { get; private set; }
    public bool TrackSerial { get; private set; }
    public bool TrackBatch { get; private set; }
    public bool TrackExpiry { get; private set; }
    public ProductStatus Status { get; private set; } = ProductStatus.Active;

    private readonly List<ProductVariant> _variants = [];
    public IReadOnlyList<ProductVariant> Variants => _variants;

    private Product() { }

    public static Product Create(Guid tenantId, string sku, string name, Guid baseUomId,
        Guid? categoryId = null, Guid? brandId = null, bool trackBatch = false,
        bool trackSerial = false, bool trackExpiry = false)
    {
        var p = new Product
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            Sku = sku,
            Name = name,
            BaseUomId = baseUomId,
            CategoryId = categoryId,
            BrandId = brandId,
            TrackBatch = trackBatch,
            TrackSerial = trackSerial,
            TrackExpiry = trackExpiry
        };
        return p;
    }

    public ProductVariant AddVariant(string sku, decimal costPrice, decimal sellingPrice, string currency = "USD", string? attributesJson = null)
    {
        var v = ProductVariant.Create(TenantId, Id, sku, new Money(costPrice, currency), new Money(sellingPrice, currency), attributesJson);
        _variants.Add(v);
        if (_variants.Count > 1) IsVariantParent = true;
        return v;
    }
}

public sealed class ProductVariant : TenantEntity
{
    public Guid ProductId { get; private set; }
    public string Sku { get; private set; } = null!;
    public string? AttributeValuesJson { get; private set; }
    public decimal CostPrice { get; private set; }
    public decimal SellingPrice { get; private set; }
    public string Currency { get; private set; } = "USD";
    public bool IsActive { get; private set; } = true;

    private ProductVariant() { }

    public static ProductVariant Create(Guid tenantId, Guid productId, string sku, Money cost, Money price, string? attrs)
        => new()
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            ProductId = productId,
            Sku = sku,
            CostPrice = cost.Amount,
            SellingPrice = price.Amount,
            Currency = cost.Currency,
            AttributeValuesJson = attrs
        };

    public void UpdatePrice(decimal cost, decimal price)
    {
        if (cost < 0 || price < 0) throw new DomainException("NEGATIVE_PRICE", "Price must be non-negative");
        CostPrice = cost; SellingPrice = price;
    }
}

public sealed class PriceList : TenantEntity
{
    public string Name { get; private set; } = null!;
    public string Currency { get; private set; } = "USD";
    public DateTime? ValidFrom { get; private set; }
    public DateTime? ValidTo { get; private set; }
    public bool IsActive { get; private set; } = true;

    private PriceList() { }

    public static PriceList Create(Guid tenantId, string name, string currency)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, Name = name, Currency = currency };
}

public sealed class PriceListItem : TenantEntity
{
    public Guid PriceListId { get; private set; }
    public Guid ProductVariantId { get; private set; }
    public decimal Price { get; private set; }
    public int MinQty { get; private set; } = 1;

    private PriceListItem() { }

    public static PriceListItem Create(Guid tenantId, Guid priceListId, Guid variantId, decimal price, int minQty = 1)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, PriceListId = priceListId, ProductVariantId = variantId, Price = price, MinQty = minQty };
}
