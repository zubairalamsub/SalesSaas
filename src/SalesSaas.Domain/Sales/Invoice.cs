using SalesSaas.Domain.Common;

namespace SalesSaas.Domain.Sales;

public enum InvoiceStatus { Draft = 0, Posted = 1, PartiallyPaid = 2, Paid = 3, Void = 4, Overdue = 5 }

public sealed class Invoice : AggregateRoot
{
    public string InvoiceNo { get; private set; } = null!;
    public Guid CustomerId { get; private set; }
    public Guid? SalesOrderId { get; private set; }
    public DateTime InvoiceDate { get; private set; } = DateTime.UtcNow;
    public DateTime DueDate { get; private set; }
    public InvoiceStatus Status { get; private set; } = InvoiceStatus.Draft;
    public string Currency { get; private set; } = "USD";
    public decimal TotalAmount { get; private set; }
    public decimal AmountPaid { get; private set; }
    public decimal Balance => TotalAmount - AmountPaid;

    private readonly List<InvoiceLine> _lines = [];
    public IReadOnlyList<InvoiceLine> Lines => _lines;

    private Invoice() { }

    public static Invoice Create(Guid tenantId, string invoiceNo, Guid customerId, Guid? salesOrderId,
        int termDays, string currency = "USD")
        => new()
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            InvoiceNo = invoiceNo,
            CustomerId = customerId,
            SalesOrderId = salesOrderId,
            Currency = currency,
            DueDate = DateTime.UtcNow.AddDays(termDays)
        };

    public InvoiceLine AddLine(Guid variantId, decimal qty, decimal unitPrice, decimal discPct = 0, decimal taxPct = 0)
    {
        if (Status != InvoiceStatus.Draft) throw new DomainException("NOT_DRAFT", "Cannot add lines to a posted invoice");
        var l = InvoiceLine.Create(TenantId, Id, variantId, qty, unitPrice, discPct, taxPct);
        _lines.Add(l);
        Recalculate();
        return l;
    }

    public void Post()
    {
        if (_lines.Count == 0) throw new DomainException("NO_LINES", "Cannot post empty invoice");
        Status = InvoiceStatus.Posted;
    }

    public void RecordPayment(decimal amount)
    {
        if (amount <= 0) throw new DomainException("INVALID_AMOUNT", "Payment must be > 0");
        if (AmountPaid + amount > TotalAmount + 0.009m) throw new OverpaymentException();
        AmountPaid += amount;
        Status = AmountPaid >= TotalAmount - 0.009m ? InvoiceStatus.Paid : InvoiceStatus.PartiallyPaid;
    }

    public void Void()
    {
        if (AmountPaid > 0) throw new DomainException("HAS_PAYMENTS", "Cannot void an invoice with payments");
        Status = InvoiceStatus.Void;
    }

    private void Recalculate() => TotalAmount = _lines.Sum(l => l.LineTotal);
}

public sealed class InvoiceLine : TenantEntity
{
    public Guid InvoiceId { get; private set; }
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

    private InvoiceLine() { }

    public static InvoiceLine Create(Guid tenantId, Guid invoiceId, Guid variantId, decimal qty, decimal unitPrice, decimal disc, decimal tax)
        => new()
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            InvoiceId = invoiceId,
            ProductVariantId = variantId,
            Qty = qty,
            UnitPrice = unitPrice,
            DiscountPct = disc,
            TaxPct = tax
        };
}

public enum PaymentMethod { Cash = 1, Card = 2, BankTransfer = 3, Cheque = 4, MobileMoney = 5, StoreCredit = 6 }

public sealed class Payment : AggregateRoot
{
    public Guid CustomerId { get; private set; }
    public decimal Amount { get; private set; }
    public string Currency { get; private set; } = "USD";
    public PaymentMethod Method { get; private set; }
    public DateTime PaymentDate { get; private set; } = DateTime.UtcNow;
    public string? GatewayReference { get; private set; }
    public string? IdempotencyKey { get; private set; }

    private readonly List<PaymentAllocation> _allocations = [];
    public IReadOnlyList<PaymentAllocation> Allocations => _allocations;

    private Payment() { }

    public static Payment Create(Guid tenantId, Guid customerId, decimal amount, PaymentMethod method, string currency = "USD", string? idempotencyKey = null, string? gatewayRef = null)
        => new()
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            CustomerId = customerId,
            Amount = amount,
            Method = method,
            Currency = currency,
            IdempotencyKey = idempotencyKey,
            GatewayReference = gatewayRef
        };

    public void AllocateTo(Guid invoiceId, decimal amount)
    {
        var sum = _allocations.Sum(a => a.AmountAllocated);
        if (sum + amount > Amount + 0.009m) throw new DomainException("OVER_ALLOCATED", "Allocation exceeds payment");
        _allocations.Add(PaymentAllocation.Create(TenantId, Id, invoiceId, amount));
    }
}

public sealed class PaymentAllocation : TenantEntity
{
    public Guid PaymentId { get; private set; }
    public Guid InvoiceId { get; private set; }
    public decimal AmountAllocated { get; private set; }

    private PaymentAllocation() { }

    public static PaymentAllocation Create(Guid tenantId, Guid paymentId, Guid invoiceId, decimal amount)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, PaymentId = paymentId, InvoiceId = invoiceId, AmountAllocated = amount };
}
