using SalesSaas.Domain.Common;

namespace SalesSaas.Domain.Procurement;

public sealed class Supplier : TenantEntity
{
    public string Code { get; private set; } = null!;
    public string Name { get; private set; } = null!;
    public string? Email { get; private set; }
    public string? Phone { get; private set; }
    public int PaymentTermDays { get; private set; } = 30;
    public int LeadTimeDays { get; private set; } = 7;
    public bool IsActive { get; private set; } = true;

    private Supplier() { }

    public static Supplier Create(Guid tenantId, string code, string name, string? email = null, int paymentTermDays = 30, int leadDays = 7)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, Code = code, Name = name, Email = email, PaymentTermDays = paymentTermDays, LeadTimeDays = leadDays };
}

public enum PurchaseOrderStatus { Draft = 0, Sent = 1, PartiallyReceived = 2, Received = 3, Closed = 4, Cancelled = 5 }

public sealed class PurchaseOrder : AggregateRoot
{
    public string PoNo { get; private set; } = null!;
    public Guid SupplierId { get; private set; }
    public DateTime OrderDate { get; private set; } = DateTime.UtcNow;
    public DateTime? ExpectedDate { get; private set; }
    public PurchaseOrderStatus Status { get; private set; } = PurchaseOrderStatus.Draft;
    public string Currency { get; private set; } = "USD";
    public decimal TotalAmount { get; private set; }

    private readonly List<PurchaseOrderLine> _lines = [];
    public IReadOnlyList<PurchaseOrderLine> Lines => _lines;

    private PurchaseOrder() { }

    public static PurchaseOrder Create(Guid tenantId, string poNo, Guid supplierId, DateTime? expected = null, string currency = "USD")
        => new()
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            PoNo = poNo,
            SupplierId = supplierId,
            ExpectedDate = expected,
            Currency = currency
        };

    public PurchaseOrderLine AddLine(Guid variantId, decimal qty, decimal unitCost)
    {
        if (Status != PurchaseOrderStatus.Draft) throw new DomainException("NOT_DRAFT", "Cannot add lines to non-draft PO");
        var l = PurchaseOrderLine.Create(TenantId, Id, variantId, qty, unitCost);
        _lines.Add(l);
        TotalAmount = _lines.Sum(x => x.LineTotal);
        return l;
    }

    public void Send()
    {
        if (_lines.Count == 0) throw new DomainException("NO_LINES", "Cannot send empty PO");
        Status = PurchaseOrderStatus.Sent;
    }

    public void MarkReceivedState()
    {
        var totalOrdered = _lines.Sum(l => l.Qty);
        var totalReceived = _lines.Sum(l => l.QtyReceived);
        if (totalReceived == 0) Status = PurchaseOrderStatus.Sent;
        else if (totalReceived < totalOrdered) Status = PurchaseOrderStatus.PartiallyReceived;
        else Status = PurchaseOrderStatus.Received;
    }

    public void Cancel() => Status = PurchaseOrderStatus.Cancelled;
}

public sealed class PurchaseOrderLine : TenantEntity
{
    public Guid PurchaseOrderId { get; private set; }
    public Guid ProductVariantId { get; private set; }
    public decimal Qty { get; private set; }
    public decimal QtyReceived { get; private set; }
    public decimal UnitCost { get; private set; }
    public decimal LineTotal => Math.Round(Qty * UnitCost, 2);

    private PurchaseOrderLine() { }

    public static PurchaseOrderLine Create(Guid tenantId, Guid poId, Guid variantId, decimal qty, decimal unitCost)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, PurchaseOrderId = poId, ProductVariantId = variantId, Qty = qty, UnitCost = unitCost };

    public void Receive(decimal qty)
    {
        if (qty <= 0) throw new DomainException("INVALID_QTY", "Qty must be > 0");
        if (QtyReceived + qty > Qty + 0.0009m) throw new DomainException("OVER_RECEIPT", "Receipt exceeds ordered qty");
        QtyReceived += qty;
    }
}

public sealed class GoodsReceipt : AggregateRoot
{
    public Guid PurchaseOrderId { get; private set; }
    public Guid WarehouseId { get; private set; }
    public DateTime ReceivedAt { get; private set; } = DateTime.UtcNow;

    private readonly List<GoodsReceiptLine> _lines = [];
    public IReadOnlyList<GoodsReceiptLine> Lines => _lines;

    private GoodsReceipt() { }

    public static GoodsReceipt Create(Guid tenantId, Guid poId, Guid warehouseId)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, PurchaseOrderId = poId, WarehouseId = warehouseId };

    public GoodsReceiptLine AddLine(Guid poLineId, decimal qty, string? batchNo = null, DateTime? expiry = null)
    {
        var l = GoodsReceiptLine.Create(TenantId, Id, poLineId, qty, batchNo, expiry);
        _lines.Add(l);
        return l;
    }
}

public sealed class GoodsReceiptLine : TenantEntity
{
    public Guid GoodsReceiptId { get; private set; }
    public Guid PurchaseOrderLineId { get; private set; }
    public decimal QtyReceived { get; private set; }
    public string? BatchNo { get; private set; }
    public DateTime? ExpiryDate { get; private set; }

    private GoodsReceiptLine() { }

    public static GoodsReceiptLine Create(Guid tenantId, Guid grnId, Guid poLineId, decimal qty, string? batch, DateTime? expiry)
        => new()
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            GoodsReceiptId = grnId,
            PurchaseOrderLineId = poLineId,
            QtyReceived = qty,
            BatchNo = batch,
            ExpiryDate = expiry
        };
}

public enum MatchResult { Ok, QuantityMismatch, PriceMismatch }

public static class ThreeWayMatch
{
    public record MatchOutcome(MatchResult Result, string? Reason)
    {
        public bool IsSuccess => Result == MatchResult.Ok;
        public bool IsFailure => !IsSuccess;
    }

    public static MatchOutcome Evaluate(PurchaseOrder po, GoodsReceipt grn, (Guid PoLineId, decimal Qty, decimal UnitCost)[] invoiceLines, decimal tolerancePct = 5m)
    {
        foreach (var poLine in po.Lines)
        {
            var grnQty = grn.Lines.Where(g => g.PurchaseOrderLineId == poLine.Id).Sum(g => g.QtyReceived);
            var invLine = invoiceLines.FirstOrDefault(i => i.PoLineId == poLine.Id);
            if (invLine.Qty == 0) return new(MatchResult.QuantityMismatch, $"Missing invoice line for PO line {poLine.Id}");

            var qtyDiff = Math.Abs(grnQty - invLine.Qty) / Math.Max(grnQty, 1);
            if (qtyDiff * 100 > tolerancePct) return new(MatchResult.QuantityMismatch, $"quantity mismatch: grn={grnQty} invoice={invLine.Qty}");

            var priceDiff = Math.Abs(poLine.UnitCost - invLine.UnitCost) / Math.Max(poLine.UnitCost, 0.01m);
            if (priceDiff * 100 > tolerancePct) return new(MatchResult.PriceMismatch, $"price mismatch: po={poLine.UnitCost} invoice={invLine.UnitCost}");
        }
        return new(MatchResult.Ok, null);
    }
}
