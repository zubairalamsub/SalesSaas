using SalesSaas.Application.Abstractions;
using StackExchange.Redis;

namespace SalesSaas.Infrastructure.Caching;

public sealed class RedisCache : IDistributedCache
{
    private readonly IConnectionMultiplexer _mux;
    public RedisCache(IConnectionMultiplexer mux) => _mux = mux;

    private IDatabase Db => _mux.GetDatabase();

    public async Task<string?> GetAsync(string key, CancellationToken ct = default)
    {
        var value = await Db.StringGetAsync(key);
        return value.IsNullOrEmpty ? null : value.ToString();
    }

    public Task SetAsync(string key, string value, TimeSpan ttl, CancellationToken ct = default)
        => Db.StringSetAsync(key, value, ttl);

    public Task RemoveAsync(string key, CancellationToken ct = default)
        => Db.KeyDeleteAsync(key);

    public Task PublishAsync(string channel, string message, CancellationToken ct = default)
        => _mux.GetSubscriber().PublishAsync(RedisChannel.Literal(channel), message);
}

public sealed class InMemoryIdempotencyStore : IIdempotencyStore
{
    private readonly IDistributedCache _cache;
    public InMemoryIdempotencyStore(IDistributedCache cache) => _cache = cache;

    public async Task<bool> TryClaimAsync(string key, Guid tenantId, TimeSpan ttl, CancellationToken ct = default)
    {
        var redisKey = Key(tenantId, key);
        var existing = await _cache.GetAsync(redisKey, ct);
        if (existing is not null) return false;
        await _cache.SetAsync(redisKey, "pending", ttl, ct);
        return true;
    }

    public Task<string?> GetResultAsync(string key, Guid tenantId, CancellationToken ct = default)
        => _cache.GetAsync(Key(tenantId, key), ct);

    public Task SetResultAsync(string key, Guid tenantId, string result, TimeSpan ttl, CancellationToken ct = default)
        => _cache.SetAsync(Key(tenantId, key), result, ttl, ct);

    private static string Key(Guid tenant, string key) => $"idem:{tenant:N}:{key}";
}
