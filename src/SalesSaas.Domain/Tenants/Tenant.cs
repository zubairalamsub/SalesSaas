using SalesSaas.Domain.Common;

namespace SalesSaas.Domain.Tenants;

public enum TenantStatus { Trial = 0, Active = 1, Suspended = 2, Cancelled = 3 }

public sealed class Tenant : Entity
{
    public string Name { get; private set; } = null!;
    public string Subdomain { get; private set; } = null!;
    public string ShortCode { get; private set; } = null!;
    public TenantStatus Status { get; private set; }
    public Guid PlanId { get; private set; }
    public string BaseCurrency { get; private set; } = "USD";
    public string Timezone { get; private set; } = "UTC";

    private Tenant() { }

    public static Tenant Create(string name, string subdomain, string shortCode, Guid planId, string currency, string timezone)
    {
        return new Tenant
        {
            Id = Guid.NewGuid(),
            Name = name,
            Subdomain = subdomain.ToLowerInvariant(),
            ShortCode = shortCode.ToUpperInvariant(),
            PlanId = planId,
            Status = TenantStatus.Trial,
            BaseCurrency = currency,
            Timezone = timezone,
            CreatedAt = DateTime.UtcNow
        };
    }

    public void Activate() => Status = TenantStatus.Active;
    public void Suspend() => Status = TenantStatus.Suspended;
    public void Cancel() => Status = TenantStatus.Cancelled;
}

public sealed class Plan : Entity
{
    public string Code { get; private set; } = null!;
    public string Name { get; private set; } = null!;
    public decimal MonthlyPrice { get; private set; }
    public int MaxUsers { get; private set; }
    public int MaxSkus { get; private set; }
    public int MaxTxPerMonth { get; private set; }
    public string FeaturesJson { get; private set; } = "{}";

    private Plan() { }

    public static Plan Create(string code, string name, decimal monthlyPrice, int maxUsers, int maxSkus, int maxTx)
        => new()
        {
            Id = Guid.NewGuid(),
            Code = code,
            Name = name,
            MonthlyPrice = monthlyPrice,
            MaxUsers = maxUsers,
            MaxSkus = maxSkus,
            MaxTxPerMonth = maxTx
        };
}

public sealed class Subscription : Entity
{
    public Guid TenantId { get; private set; }
    public Guid PlanId { get; private set; }
    public DateTime StartedAt { get; private set; }
    public DateTime RenewsAt { get; private set; }
    public string Status { get; private set; } = "active";
    public string? GatewaySubscriptionId { get; private set; }

    private Subscription() { }

    public static Subscription Create(Guid tenantId, Guid planId, DateTime renewsAt)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, PlanId = planId, StartedAt = DateTime.UtcNow, RenewsAt = renewsAt };
}
