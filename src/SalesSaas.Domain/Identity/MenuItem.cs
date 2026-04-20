using SalesSaas.Domain.Common;

namespace SalesSaas.Domain.Identity;

public sealed class MenuItem : Entity
{
    public Guid? ParentId { get; private set; }
    public string Code { get; private set; } = null!;
    public string DisplayName { get; private set; } = null!;
    public string? Icon { get; private set; }
    public string? Route { get; private set; }
    public string? RequiredPermissionCode { get; private set; }
    public string? BadgeProviderKey { get; private set; }
    public int SortOrder { get; private set; } = 100;
    public bool IsSystem { get; private set; } = true;
    public bool IsActive { get; private set; } = true;
    public string? FeatureFlag { get; private set; }
    public string? MinPlanTier { get; private set; }

    private MenuItem() { }

    public static MenuItem Create(string code, string displayName, string? route, string? icon = null,
        string? requiredPermissionCode = null, Guid? parentId = null, int sortOrder = 100,
        string? badgeProviderKey = null, string? minPlanTier = null)
        => new()
        {
            Id = Guid.NewGuid(),
            Code = code,
            DisplayName = displayName,
            Route = route,
            Icon = icon,
            RequiredPermissionCode = requiredPermissionCode,
            ParentId = parentId,
            SortOrder = sortOrder,
            BadgeProviderKey = badgeProviderKey,
            MinPlanTier = minPlanTier
        };
}

public sealed class TenantMenuOverride : Entity
{
    public Guid TenantId { get; private set; }
    public Guid MenuItemId { get; private set; }
    public string? OverrideName { get; private set; }
    public bool IsHidden { get; private set; }
    public int? OverrideSort { get; private set; }

    private TenantMenuOverride() { }

    public static TenantMenuOverride Create(Guid tenantId, Guid menuItemId)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, MenuItemId = menuItemId };

    public void Set(string? name, bool hidden, int? sort)
    {
        OverrideName = name; IsHidden = hidden; OverrideSort = sort;
    }
}
