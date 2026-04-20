using FluentAssertions;
using SalesSaas.Domain.Procurement;

namespace SalesSaas.Domain.Tests;

public class ThreeWayMatchTests
{
    [Fact]
    public void Passes_When_Po_Grn_And_Invoice_Agree()
    {
        var po = PurchaseOrder.Create(Guid.NewGuid(), "PO-1", Guid.NewGuid());
        var line = po.AddLine(Guid.NewGuid(), qty: 10, unitCost: 5m);
        var grn = GoodsReceipt.Create(Guid.NewGuid(), po.Id, Guid.NewGuid());
        grn.AddLine(line.Id, 10);

        var result = ThreeWayMatch.Evaluate(po, grn, new[] { (line.Id, 10m, 5m) });
        result.IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Fails_On_Qty_Mismatch_Outside_Tolerance()
    {
        var po = PurchaseOrder.Create(Guid.NewGuid(), "PO-1", Guid.NewGuid());
        var line = po.AddLine(Guid.NewGuid(), 10, 5m);
        var grn = GoodsReceipt.Create(Guid.NewGuid(), po.Id, Guid.NewGuid());
        grn.AddLine(line.Id, 10);

        var result = ThreeWayMatch.Evaluate(po, grn, new[] { (line.Id, 12m, 5m) }, tolerancePct: 5m);
        result.IsFailure.Should().BeTrue();
        result.Reason.Should().Contain("quantity");
    }
}
