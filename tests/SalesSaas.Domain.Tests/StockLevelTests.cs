using FluentAssertions;
using SalesSaas.Domain.Common;
using SalesSaas.Domain.Inventory;

namespace SalesSaas.Domain.Tests;

public class StockLevelTests
{
    [Fact]
    public void Available_Is_OnHand_Minus_Reserved()
    {
        var level = StockLevel.Create(Guid.NewGuid(), Guid.NewGuid());
        level.Receive(100, unitCost: 2m);
        level.Reserve(30);

        level.Available.Should().Be(70);
    }

    [Fact]
    public void Reserve_More_Than_Available_Throws()
    {
        var level = StockLevel.Create(Guid.NewGuid(), Guid.NewGuid());
        level.Receive(10, unitCost: 2m);

        var act = () => level.Reserve(15);

        act.Should().Throw<InsufficientStockException>()
           .Which.ShortBy.Should().Be(5);
    }

    [Theory]
    [InlineData(100, 0, 100)]
    [InlineData(100, 100, 0)]
    [InlineData(100, 40, 60)]
    public void Available_Calculation(int onHand, int reserved, int expected)
    {
        var level = StockLevel.Create(Guid.NewGuid(), Guid.NewGuid());
        level.Receive(onHand, 1m);
        if (reserved > 0) level.Reserve(reserved);

        level.Available.Should().Be(expected);
    }

    [Fact]
    public void Moving_Average_Cost_After_Receipt()
    {
        var level = StockLevel.Create(Guid.NewGuid(), Guid.NewGuid());
        level.Receive(10, 2m);
        level.Receive(10, 4m);
        level.MovingAverageCost.Should().Be(3m);
    }

    [Fact]
    public void Issue_More_Than_OnHand_Throws()
    {
        var level = StockLevel.Create(Guid.NewGuid(), Guid.NewGuid());
        level.Receive(5, 1m);

        var act = () => level.Issue(10);
        act.Should().Throw<InsufficientStockException>();
    }

    [Fact]
    public void Adjust_Cannot_Push_OnHand_Negative()
    {
        var level = StockLevel.Create(Guid.NewGuid(), Guid.NewGuid());
        level.Receive(5, 1m);
        var act = () => level.Adjust(-10);
        act.Should().Throw<InsufficientStockException>();
    }
}
