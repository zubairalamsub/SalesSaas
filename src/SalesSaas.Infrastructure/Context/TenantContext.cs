using SalesSaas.Application.Abstractions;

namespace SalesSaas.Infrastructure.Context;

public sealed class TenantContext : ITenantContext
{
    public Guid Id { get; private set; }
    public string? Subdomain { get; private set; }
    public string? Currency { get; private set; }
    public string? Timezone { get; private set; }
    public bool IsSet => Id != Guid.Empty;

    public void Set(Guid tenantId, string? subdomain, string? currency, string? timezone)
    {
        Id = tenantId;
        Subdomain = subdomain;
        Currency = currency;
        Timezone = timezone;
    }
}

public sealed class UserContext : IUserContext
{
    public Guid Id { get; private set; }
    public string? Email { get; private set; }
    public bool IsAuthenticated { get; private set; }
    public bool IsPlatformAdmin { get; private set; }
    public string? PermissionHash { get; private set; }

    public void Set(Guid userId, string email, bool isPlatformAdmin, string? permHash)
    {
        Id = userId;
        Email = email;
        IsAuthenticated = userId != Guid.Empty;
        IsPlatformAdmin = isPlatformAdmin;
        PermissionHash = permHash;
    }
}
