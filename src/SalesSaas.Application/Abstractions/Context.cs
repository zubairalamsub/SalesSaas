using SalesSaas.Domain.Common;

namespace SalesSaas.Application.Abstractions;

public interface ITenantContext
{
    Guid Id { get; }
    string? Subdomain { get; }
    string? Currency { get; }
    string? Timezone { get; }
    bool IsSet { get; }
    void Set(Guid tenantId, string? subdomain, string? currency, string? timezone);
}

public interface IUserContext
{
    Guid Id { get; }
    string? Email { get; }
    bool IsAuthenticated { get; }
    bool IsPlatformAdmin { get; }
    string? PermissionHash { get; }
    void Set(Guid userId, string email, bool isPlatformAdmin, string? permHash);
}

public interface IClock
{
    DateTime UtcNow { get; }
}

public sealed class SystemClock : IClock
{
    public DateTime UtcNow => DateTime.UtcNow;
}
