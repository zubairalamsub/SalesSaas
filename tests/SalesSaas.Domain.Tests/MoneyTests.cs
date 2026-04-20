using FluentAssertions;
using SalesSaas.Domain.Common;

namespace SalesSaas.Domain.Tests;

public class MoneyTests
{
    [Fact]
    public void Adds_Same_Currency()
    {
        (Money.Usd(10m) + Money.Usd(5m)).Amount.Should().Be(15m);
    }

    [Fact]
    public void Different_Currency_Throws()
    {
        var act = () => Money.Usd(1m) + new Money(1m, "EUR");
        act.Should().Throw<InvalidOperationException>();
    }
}
