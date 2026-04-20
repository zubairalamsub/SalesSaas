using SalesSaas.Domain.Common;

namespace SalesSaas.Domain.Sales;

public sealed class Customer : TenantEntity
{
    public string Code { get; private set; } = null!;
    public string Name { get; private set; } = null!;
    public string? Email { get; private set; }
    public string? Phone { get; private set; }
    public Guid? PriceListId { get; private set; }
    public decimal CreditLimit { get; private set; }
    public int PaymentTermDays { get; private set; } = 30;
    public bool IsActive { get; private set; } = true;

    private Customer() { }

    public static Customer Create(Guid tenantId, string code, string name, string? email = null)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, Code = code, Name = name, Email = email };
}

public enum SalesOrderStatus { Draft = 0, Confirmed = 1, PartiallyFulfilled = 2, Fulfilled = 3, Cancelled = 4, Invoiced = 5 }

public sealed class SalesOrder : AggregateRoot
{
    public string OrderNo { get; private set; } = null!;
    public Guid CustomerId { get; private set; }
    public Guid WarehouseId { get; private set; }
    public DateTime OrderDate { get; private set; } = DateTime.UtcNow;
    public SalesOrderStatus Status { get; private set; } = SalesOrderStatus.Draft;
    public string Currency { get; private set; } = "USD";
    public decimal SubTotal { get; private set; }
    public decimal TaxTotal { get; private set; }
    public decimal DiscountTotal { get; private set; }
    public decimal TotalAmount { get; private set; }
    public string? IdempotencyKey { get; private set; }

    private readonly List<SalesOrderLine> _lines = [];
    public IReadOnlyList<SalesOrderLine> Lines => _lines;

    private SalesOrder() { }

    public static SalesOrder Create(Guid tenantId, string orderNo, Guid customerId, Guid warehouseId, string currency = "USD", string? idempotencyKey = null)
        => new()
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            OrderNo = orderNo,
            CustomerId = customerId,
            WarehouseId = warehouseId,
            Currency = currency,
            IdempotencyKey = idempotencyKey
        };

    public SalesOrderLine AddLine(Guid variantId, decimal qty, decimal unitPrice, decimal discountPct = 0, decimal taxPct = 0)
    {
        EnsureDraft();
        var line = SalesOrderLine.Create(TenantId, Id, variantId, qty, unitPrice, discountPct, taxPct);
        _lines.Add(line);
        Recalculate();
        return line;
    }

    public void Confirm()
    {
        EnsureDraft();
        if (_lines.Count == 0) throw new DomainException("NO_LINES", "Cannot confirm an order with no lines");
        Status = SalesOrderStatus.Confirmed;
    }

    public void Cancel()
    {
        if (Status is SalesOrderStatus.Fulfilled or SalesOrderStatus.Invoiced)
            throw new DomainException("CANNOT_CANCEL", "Fulfilled or invoiced orders cannot be cancelled");
        Status = SalesOrderStatus.Cancelled;
    }

    public void MarkFulfilled() => Status = SalesOrderStatus.Fulfilled;
    public void MarkInvoiced() => Status = SalesOrderStatus.Invoiced;

    private void EnsureDraft()
    {
        if (Status != SalesOrderStatus.Draft)
            throw new DomainException("NOT_DRAFT", "Only draft orders can be modified");
    }

    private void Recalculate()
    {
        SubTotal = _lines.Sum(l => l.LineSubtotal);
        DiscountTotal = _lines.Sum(l => l.DiscountAmount);
        TaxTotal = _lines.Sum(l => l.TaxAmount);
        TotalAmount = _lines.Sum(l => l.LineTotal);
    }
}

public sealed class SalesOrderLine : TenantEntity
{
    public Guid SalesOrderId { get; private set; }
    public Guid ProductVariantId { get; private set; }
    public decimal Qty { get; private set; }
    public decimal UnitPrice { get; private set; }
    public decimal DiscountPct { get; private set; }
    public decimal TaxPct { get; private set; }
    public decimal LineSubtotal => Math.Round(Qty * UnitPrice, 4);
    public decimal DiscountAmount => Math.Round(LineSubtotal * DiscountPct / 100m, 4);
    public decimal AfterDiscount => LineSubtotal - DiscountAmount;
    public decimal TaxAmount => Math.Round(AfterDiscount * TaxPct / 100m, 4);
    public decimal LineTotal => Math.Round(AfterDiscount + TaxAmount, 2);

    private SalesOrderLine() { }

    public static SalesOrderLine Create(Guid tenantId, Guid orderId, Guid variantId, decimal qty, decimal unitPrice, decimal discPct, decimal taxPct)
    {
        if (qty <= 0) throw new DomainException("INVALID_QTY", "Qty must be > 0");
        if (unitPrice < 0) throw new DomainException("NEGATIVE_PRICE", "Unit price must be >= 0");
        return new SalesOrderLine
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            SalesOrderId = orderId,
            ProductVariantId = variantId,
            Qty = qty,
            UnitPrice = unitPrice,
            DiscountPct = discPct,
            TaxPct = taxPct
        };
    }
}
