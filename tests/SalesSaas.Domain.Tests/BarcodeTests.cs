using FluentAssertions;
using SalesSaas.Domain.Barcodes;

namespace SalesSaas.Domain.Tests;

public class Ean13Tests
{
    [Theory]
    [InlineData("5901234123457", true)]
    [InlineData("5901234123458", false)]
    [InlineData("590123412345", false)]
    [InlineData("ABC1234123457", false)]
    public void ValidatesEan13(string code, bool expected)
        => Ean13.IsValid(code).Should().Be(expected);

    [Fact]
    public void CheckDigit_For_12_Digit_Prefix()
        => Ean13.CheckDigit("590123412345").Should().Be(7);
}

public class UpcATests
{
    [Theory]
    [InlineData("036000291452", true)]
    [InlineData("036000291453", false)]
    [InlineData("03600029145", false)]
    public void ValidatesUpcA(string code, bool expected)
        => UpcA.IsValid(code).Should().Be(expected);
}
