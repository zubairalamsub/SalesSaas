using SalesSaas.Domain.Common;

namespace SalesSaas.Application.Abstractions;

public interface IPermissionChecker
{
    bool Has(string permissionCode);
    DataScope GetScope(string permissionCode);
    Task<bool> HasAsync(string permissionCode);
}

public sealed class PermissionSnapshot
{
    public IReadOnlyDictionary<string, DataScope> Permissions { get; }
    public string Hash { get; }

    public PermissionSnapshot(IReadOnlyDictionary<string, DataScope> permissions, string hash)
    {
        Permissions = permissions;
        Hash = hash;
    }

    public static PermissionSnapshot Empty() => new(new Dictionary<string, DataScope>(), string.Empty);

    public static PermissionSnapshot FromCodes(IEnumerable<string> codes, DataScope scope = DataScope.All)
    {
        var dict = codes.Distinct().ToDictionary(c => c, _ => scope);
        return new(dict, HashCodes(dict.Keys));
    }

    public static string HashCodes(IEnumerable<string> codes)
    {
        var sorted = codes.OrderBy(c => c, StringComparer.Ordinal).ToArray();
        var joined = string.Join("|", sorted);
        var bytes = System.Security.Cryptography.SHA1.HashData(System.Text.Encoding.UTF8.GetBytes(joined));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }
}

public interface IPermissionCache
{
    PermissionSnapshot GetSnapshot(Guid tenantId, Guid userId);
    Task EnsureLoadedAsync(Guid tenantId, Guid userId, CancellationToken ct = default);
    Task InvalidateAsync(Guid tenantId, Guid userId, CancellationToken ct = default);
}
