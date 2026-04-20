using SalesSaas.Domain.Settings;

namespace SalesSaas.Application.Abstractions;

public interface ISettingsService
{
    Task<T?> GetAsync<T>(string key, SettingScope scope = SettingScope.Auto, CancellationToken ct = default);
    Task<string?> GetRawAsync(string key, SettingScope scope = SettingScope.Auto, CancellationToken ct = default);
    Task SetAsync<T>(string key, T value, SettingScope scope, CancellationToken ct = default);
    Task<IReadOnlyDictionary<string, string?>> GetCategoryAsync(string category, SettingScope scope, CancellationToken ct = default);
}

public interface IAuditService
{
    Task LogAsync(string action, string entityType, string? entityId = null, object? before = null, object? after = null, CancellationToken ct = default);
}
