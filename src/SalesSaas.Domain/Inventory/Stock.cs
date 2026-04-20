using SalesSaas.Domain.Common;

namespace SalesSaas.Domain.Inventory;

public sealed class Warehouse : TenantEntity
{
    public string Code { get; private set; } = null!;
    public string Name { get; private set; } = null!;
    public bool IsActive { get; private set; } = true;

    private Warehouse() { }
    public static Warehouse Create(Guid tenantId, string code, string name)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, Code = code, Name = name };

    public void Update(string code, string name) { Code = code; Name = name; }
    public void Deactivate() => IsActive = false;
    public void Activate() => IsActive = true;
}

public enum MovementType { Receipt = 1, Issue = 2, Transfer = 3, Adjustment = 4, Return = 5, Reservation = 6 }

public sealed class StockMovement : TenantEntity
{
    public Guid WarehouseId { get; private set; }
    public Guid ProductVariantId { get; private set; }
    public MovementType MovementType { get; private set; }
    public decimal Qty { get; private set; }
    public decimal UnitCost { get; private set; }
    public string? ReferenceType { get; private set; }
    public Guid? ReferenceId { get; private set; }
    public string? BatchNo { get; private set; }
    public string? SerialNo { get; private set; }
    public DateTime? ExpiryDate { get; private set; }
    public DateTime OccurredAt { get; private set; } = DateTime.UtcNow;

    private StockMovement() { }

    public static StockMovement Create(Guid tenantId, Guid warehouseId, Guid variantId, MovementType type,
        decimal qty, decimal unitCost, string? refType = null, Guid? refId = null,
        string? batchNo = null, string? serialNo = null, DateTime? expiry = null)
        => new()
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            WarehouseId = warehouseId,
            ProductVariantId = variantId,
            MovementType = type,
            Qty = qty,
            UnitCost = unitCost,
            ReferenceType = refType,
            ReferenceId = refId,
            BatchNo = batchNo,
            SerialNo = serialNo,
            ExpiryDate = expiry
        };
}

public sealed class StockLevel : TenantEntity
{
    public Guid WarehouseId { get; private set; }
    public Guid ProductVariantId { get; private set; }
    public decimal OnHandQty { get; private set; }
    public decimal ReservedQty { get; private set; }
    public decimal AvailableQty => OnHandQty - ReservedQty;
    public decimal MovingAverageCost { get; private set; }
    public decimal ReorderPoint { get; private set; }
    public decimal ReorderQty { get; private set; }

    private StockLevel() { }

    public static StockLevel Create(Guid tenantId, Guid warehouseId, Guid variantId)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, WarehouseId = warehouseId, ProductVariantId = variantId };

    public static StockLevel Create(Guid warehouseId, Guid variantId)
        => Create(Guid.Empty, warehouseId, variantId);

    public void Receive(decimal qty, decimal unitCost)
    {
        if (qty <= 0) throw new DomainException("INVALID_QTY", "Receive qty must be > 0");
        var newOnHand = OnHandQty + qty;
        MovingAverageCost = newOnHand == 0 ? unitCost :
            ((MovingAverageCost * OnHandQty) + (unitCost * qty)) / newOnHand;
        OnHandQty = newOnHand;
    }

    public decimal Issue(decimal qty)
    {
        if (qty <= 0) throw new DomainException("INVALID_QTY", "Issue qty must be > 0");
        if (qty > OnHandQty) throw new InsufficientStockException((int)Math.Ceiling(qty - OnHandQty));
        OnHandQty -= qty;
        return MovingAverageCost * qty;
    }

    public decimal Available => OnHandQty - ReservedQty;

    public void Reserve(decimal qty)
    {
        if (qty <= 0) throw new DomainException("INVALID_QTY", "Reserve qty must be > 0");
        if (qty > Available) throw new InsufficientStockException((int)Math.Ceiling(qty - Available));
        ReservedQty += qty;
    }

    public void ReleaseReservation(decimal qty)
    {
        if (qty <= 0) return;
        ReservedQty = Math.Max(0, ReservedQty - qty);
    }

    public void Adjust(decimal delta)
    {
        if (OnHandQty + delta < 0) throw new InsufficientStockException((int)Math.Ceiling(-(OnHandQty + delta)));
        OnHandQty += delta;
    }

    public void ConfigureReorder(decimal point, decimal qty)
    {
        ReorderPoint = point;
        ReorderQty = qty;
    }
}

public enum ReservationStatus { Active = 1, Fulfilled = 2, Released = 3, Expired = 4 }

public sealed class StockReservation : TenantEntity
{
    public Guid WarehouseId { get; private set; }
    public Guid ProductVariantId { get; private set; }
    public decimal Qty { get; private set; }
    public Guid? SalesOrderLineId { get; private set; }
    public ReservationStatus Status { get; private set; } = ReservationStatus.Active;
    public DateTime? ExpiresAt { get; private set; }

    private StockReservation() { }

    public static StockReservation Create(Guid tenantId, Guid warehouseId, Guid variantId, decimal qty, Guid? soLineId, DateTime? expiresAt = null)
        => new()
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            WarehouseId = warehouseId,
            ProductVariantId = variantId,
            Qty = qty,
            SalesOrderLineId = soLineId,
            ExpiresAt = expiresAt
        };

    public void Fulfill() => Status = ReservationStatus.Fulfilled;
    public void Release() => Status = ReservationStatus.Released;
}

public sealed class Batch : TenantEntity
{
    public Guid ProductVariantId { get; private set; }
    public string BatchNo { get; private set; } = null!;
    public DateTime? ManufactureDate { get; private set; }
    public DateTime? ExpiryDate { get; private set; }

    private Batch() { }

    public static Batch Create(Guid tenantId, Guid variantId, string batchNo, DateTime? mfg = null, DateTime? exp = null)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, ProductVariantId = variantId, BatchNo = batchNo, ManufactureDate = mfg, ExpiryDate = exp };
}
