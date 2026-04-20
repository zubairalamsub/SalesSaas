namespace SalesSaas.Domain.Common;

public class DomainException : Exception
{
    public string Code { get; }
    public DomainException(string code, string message) : base(message) => Code = code;
}

public sealed class InsufficientStockException : DomainException
{
    public int ShortBy { get; }
    public InsufficientStockException(int shortBy)
        : base("INSUFFICIENT_STOCK", $"Insufficient stock, short by {shortBy}") => ShortBy = shortBy;
}

public sealed class OverpaymentException : DomainException
{
    public OverpaymentException() : base("OVERPAYMENT", "Payment exceeds invoice balance") { }
}

public sealed class InvalidBarcodeException : DomainException
{
    public InvalidBarcodeException(string message) : base("INVALID_BARCODE", message) { }
}

public sealed class RoleInUseException : DomainException
{
    public RoleInUseException() : base("ROLE_IN_USE", "Role is assigned to users and cannot be deleted") { }
}

public sealed class SystemRoleProtectedException : DomainException
{
    public SystemRoleProtectedException() : base("SYSTEM_ROLE_PROTECTED", "System roles cannot be modified or deleted") { }
}

public sealed class ScopeNotAllowedException : DomainException
{
    public ScopeNotAllowedException(string key, string scope)
        : base("SCOPE_NOT_ALLOWED", $"Setting '{key}' cannot be written at scope '{scope}'") { }
}
