using FluentAssertions;
using SalesSaas.Domain.Common;
using SalesSaas.Domain.Sales;

namespace SalesSaas.Domain.Tests;

public class InvoiceTests
{
    [Fact]
    public void Invoice_Total_Equals_Sum_Of_Line_Totals()
    {
        var inv = Invoice.Create(Guid.NewGuid(), "INV-1", Guid.NewGuid(), null, termDays: 30);
        inv.AddLine(Guid.NewGuid(), qty: 2, unitPrice: 100m);
        inv.AddLine(Guid.NewGuid(), qty: 1, unitPrice: 50m);

        inv.TotalAmount.Should().Be(250m);
    }

    [Fact]
    public void Cannot_Add_Line_After_Post()
    {
        var inv = Invoice.Create(Guid.NewGuid(), "INV-1", Guid.NewGuid(), null, 30);
        inv.AddLine(Guid.NewGuid(), 1, 10m);
        inv.Post();
        var act = () => inv.AddLine(Guid.NewGuid(), 1, 5m);
        act.Should().Throw<DomainException>();
    }

    [Fact]
    public void Payment_Over_Balance_Throws()
    {
        var inv = Invoice.Create(Guid.NewGuid(), "INV-1", Guid.NewGuid(), null, 30);
        inv.AddLine(Guid.NewGuid(), 1, 100m);
        inv.Post();
        inv.RecordPayment(100m);
        var act = () => inv.RecordPayment(0.01m);
        act.Should().Throw<OverpaymentException>();
    }

    [Fact]
    public void Line_Total_Applies_Discount_Then_Tax()
    {
        var inv = Invoice.Create(Guid.NewGuid(), "INV-1", Guid.NewGuid(), null, 30);
        inv.AddLine(Guid.NewGuid(), qty: 1, unitPrice: 100m, discPct: 10m, taxPct: 10m);
        // 100 - 10% = 90, + 10% tax = 99
        inv.Lines[0].LineTotal.Should().Be(99m);
    }
}

public class SalesOrderTests
{
    [Fact]
    public void Confirmed_When_Confirm_Called()
    {
        var so = SalesOrder.Create(Guid.NewGuid(), "SO-1", Guid.NewGuid(), Guid.NewGuid());
        so.AddLine(Guid.NewGuid(), 1, 10m);
        so.Confirm();
        so.Status.Should().Be(SalesOrderStatus.Confirmed);
    }

    [Fact]
    public void Cannot_Confirm_Empty_Order()
    {
        var so = SalesOrder.Create(Guid.NewGuid(), "SO-1", Guid.NewGuid(), Guid.NewGuid());
        var act = () => so.Confirm();
        act.Should().Throw<DomainException>();
    }
}
