using SalesSaas.Domain.Common;

namespace SalesSaas.Domain.Identity;

public sealed class Permission : Entity
{
    public string Code { get; private set; } = null!;
    public string Module { get; private set; } = null!;
    public string Resource { get; private set; } = null!;
    public string Action { get; private set; } = null!;
    public string DisplayName { get; private set; } = null!;
    public string? Description { get; private set; }
    public string Category { get; private set; } = null!;
    public bool IsDangerous { get; private set; }
    public int SortOrder { get; private set; } = 100;
    public bool IsActive { get; private set; } = true;

    private Permission() { }

    public static Permission Create(string code, string displayName, string category, string? description = null, bool isDangerous = false)
    {
        var parts = code.Split('.');
        if (parts.Length != 3)
            throw new ArgumentException("Permission code must follow module.resource.action", nameof(code));
        return new Permission
        {
            Id = Guid.NewGuid(),
            Code = code,
            Module = parts[0],
            Resource = parts[1],
            Action = parts[2],
            DisplayName = displayName,
            Category = category,
            Description = description,
            IsDangerous = isDangerous
        };
    }
}

public sealed class Role : Entity
{
    public Guid? TenantId { get; private set; }
    public string Code { get; private set; } = null!;
    public string Name { get; private set; } = null!;
    public string? Description { get; private set; }
    public bool IsSystem { get; private set; }
    public bool IsDefault { get; private set; }
    public bool IsActive { get; private set; } = true;

    private Role() { }

    public static Role CreateTenantRole(Guid tenantId, string code, string name, string? description = null, bool isDefault = false)
        => new()
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            Code = code,
            Name = name,
            Description = description,
            IsDefault = isDefault
        };

    public static Role CreateSystemTemplate(string code, string name, string? description = null)
        => new() { Id = Guid.NewGuid(), Code = code, Name = name, Description = description, IsSystem = true };

    public void Rename(string name, string? description)
    {
        if (IsSystem) throw new SystemRoleProtectedException();
        Name = name; Description = description;
    }

    public void Deactivate()
    {
        if (IsSystem) throw new SystemRoleProtectedException();
        IsActive = false;
    }
}

public sealed class RolePermission : Entity
{
    public Guid RoleId { get; private set; }
    public Guid PermissionId { get; private set; }
    public DataScope DataScope { get; private set; } = DataScope.All;
    public string? ScopeFilterJson { get; private set; }
    public DateTime GrantedAt { get; private set; } = DateTime.UtcNow;
    public Guid GrantedBy { get; private set; }

    private RolePermission() { }

    public static RolePermission Grant(Guid roleId, Guid permissionId, Guid grantedBy, DataScope scope = DataScope.All)
        => new() { Id = Guid.NewGuid(), RoleId = roleId, PermissionId = permissionId, DataScope = scope, GrantedBy = grantedBy };
}

public sealed class TenantUserRole : Entity
{
    public Guid TenantId { get; private set; }
    public Guid UserId { get; private set; }
    public Guid RoleId { get; private set; }
    public DateTime AssignedAt { get; private set; } = DateTime.UtcNow;
    public Guid AssignedBy { get; private set; }
    public DateTime? ExpiresAt { get; private set; }

    private TenantUserRole() { }

    public static TenantUserRole Assign(Guid tenantId, Guid userId, Guid roleId, Guid assignedBy, DateTime? expiresAt = null)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, UserId = userId, RoleId = roleId, AssignedBy = assignedBy, ExpiresAt = expiresAt };

    public bool IsEffective(DateTime now) => ExpiresAt is null || ExpiresAt > now;
}

public enum ScopeType { Branch, Warehouse }

public sealed class TenantUserScope : Entity
{
    public Guid TenantId { get; private set; }
    public Guid UserId { get; private set; }
    public ScopeType ScopeType { get; private set; }
    public Guid ScopeEntityId { get; private set; }

    private TenantUserScope() { }

    public static TenantUserScope Create(Guid tenantId, Guid userId, ScopeType type, Guid entityId)
        => new() { Id = Guid.NewGuid(), TenantId = tenantId, UserId = userId, ScopeType = type, ScopeEntityId = entityId };
}
