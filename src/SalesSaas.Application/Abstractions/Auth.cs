namespace SalesSaas.Application.Abstractions;

public interface IPasswordHasher
{
    string Hash(string password);
    bool Verify(string password, string hash);
}

public record AuthTokens(string AccessToken, string RefreshToken, DateTime AccessExpiresAt);

public interface IJwtIssuer
{
    AuthTokens Issue(Guid userId, Guid? tenantId, string email, bool isPlatformAdmin, string permHash);
}

public interface ITenantResolver
{
    Task<Guid?> ResolveBySubdomainAsync(string subdomain, CancellationToken ct = default);
}

public interface IIdempotencyStore
{
    Task<bool> TryClaimAsync(string key, Guid tenantId, TimeSpan ttl, CancellationToken ct = default);
    Task<string?> GetResultAsync(string key, Guid tenantId, CancellationToken ct = default);
    Task SetResultAsync(string key, Guid tenantId, string result, TimeSpan ttl, CancellationToken ct = default);
}

public interface IDistributedCache
{
    Task<string?> GetAsync(string key, CancellationToken ct = default);
    Task SetAsync(string key, string value, TimeSpan ttl, CancellationToken ct = default);
    Task RemoveAsync(string key, CancellationToken ct = default);
    Task PublishAsync(string channel, string message, CancellationToken ct = default);
}
