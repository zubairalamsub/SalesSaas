using SalesSaas.Domain.Common;

namespace SalesSaas.Domain.Settings;

public enum SettingScope { Auto, System, Tenant, User }

public enum SettingDataType { String, Int, Decimal, Bool, Json, Enum, Encrypted }

public sealed class SettingDefinition
{
    public string Key { get; private set; } = null!;
    public string DisplayName { get; private set; } = null!;
    public string? Description { get; private set; }
    public string Category { get; private set; } = null!;
    public SettingDataType DataType { get; private set; }
    public string AllowedScopes { get; private set; } = null!;
    public string? DefaultValue { get; private set; }
    public string? ValidationRule { get; private set; }
    public bool IsSensitive { get; private set; }
    public bool RequiresRestart { get; private set; }
    public int SortOrder { get; private set; } = 100;
    public bool IsActive { get; private set; } = true;

    private SettingDefinition() { }

    public static SettingDefinition Create(string key, string displayName, string category,
        SettingDataType type, IEnumerable<SettingScope> allowedScopes, string? defaultValue = null,
        bool isSensitive = false, string? description = null)
        => new()
        {
            Key = key,
            DisplayName = displayName,
            Category = category,
            DataType = type,
            AllowedScopes = string.Join(",", allowedScopes),
            DefaultValue = defaultValue,
            IsSensitive = isSensitive,
            Description = description
        };

    public bool AllowsScope(SettingScope scope)
        => AllowedScopes.Split(',').Any(s => Enum.TryParse<SettingScope>(s.Trim(), out var v) && v == scope);
}

public sealed class SystemSetting
{
    public string Key { get; private set; } = null!;
    public string? Value { get; private set; }
    public DateTime UpdatedAt { get; private set; } = DateTime.UtcNow;
    public Guid UpdatedBy { get; private set; }

    private SystemSetting() { }
    public static SystemSetting Create(string key, string? value, Guid updatedBy)
        => new() { Key = key, Value = value, UpdatedBy = updatedBy };
    public void Set(string? value, Guid by) { Value = value; UpdatedBy = by; UpdatedAt = DateTime.UtcNow; }
}

public sealed class TenantSetting
{
    public Guid TenantId { get; private set; }
    public string Key { get; private set; } = null!;
    public string? Value { get; private set; }
    public DateTime UpdatedAt { get; private set; } = DateTime.UtcNow;
    public Guid UpdatedBy { get; private set; }

    private TenantSetting() { }
    public static TenantSetting Create(Guid tenantId, string key, string? value, Guid by)
        => new() { TenantId = tenantId, Key = key, Value = value, UpdatedBy = by };
    public void Set(string? value, Guid by) { Value = value; UpdatedBy = by; UpdatedAt = DateTime.UtcNow; }
}

public sealed class UserSetting
{
    public Guid UserId { get; private set; }
    public string Key { get; private set; } = null!;
    public string? Value { get; private set; }
    public DateTime UpdatedAt { get; private set; } = DateTime.UtcNow;

    private UserSetting() { }
    public static UserSetting Create(Guid userId, string key, string? value)
        => new() { UserId = userId, Key = key, Value = value };
    public void Set(string? value) { Value = value; UpdatedAt = DateTime.UtcNow; }
}
