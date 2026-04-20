using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SalesSaas.Application.Abstractions;
using SalesSaas.Domain.Common;
using SalesSaas.Domain.Identity;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Infrastructure.Auth;

public sealed class PermissionCache : IPermissionCache
{
    private readonly AppDbContext _db;
    private readonly IDistributedCache _cache;
    private static readonly Dictionary<(Guid Tenant, Guid User), PermissionSnapshot> _local = new();
    private static readonly object _lock = new();

    public PermissionCache(AppDbContext db, IDistributedCache cache)
    {
        _db = db;
        _cache = cache;
    }

    public PermissionSnapshot GetSnapshot(Guid tenantId, Guid userId)
    {
        lock (_lock)
        {
            return _local.TryGetValue((tenantId, userId), out var s) ? s : PermissionSnapshot.Empty();
        }
    }

    public async Task EnsureLoadedAsync(Guid tenantId, Guid userId, CancellationToken ct = default)
    {
        lock (_lock)
        {
            if (_local.ContainsKey((tenantId, userId))) return;
        }

        var key = RedisKey(tenantId, userId);
        var json = await _cache.GetAsync(key, ct);
        PermissionSnapshot snap;
        if (json is not null)
        {
            var dict = JsonSerializer.Deserialize<Dictionary<string, DataScope>>(json) ?? new();
            snap = new PermissionSnapshot(dict, PermissionSnapshot.HashCodes(dict.Keys));
        }
        else
        {
            snap = await LoadFromDbAsync(tenantId, userId, ct);
            await _cache.SetAsync(key, JsonSerializer.Serialize(snap.Permissions), TimeSpan.FromMinutes(10), ct);
        }

        lock (_lock) _local[(tenantId, userId)] = snap;
    }

    public async Task InvalidateAsync(Guid tenantId, Guid userId, CancellationToken ct = default)
    {
        lock (_lock) _local.Remove((tenantId, userId));
        await _cache.RemoveAsync(RedisKey(tenantId, userId), ct);
        await _cache.PublishAsync("authz.changed", $"{tenantId:N}:{userId:N}", ct);
    }

    private async Task<PermissionSnapshot> LoadFromDbAsync(Guid tenantId, Guid userId, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var roleIds = await _db.TenantUserRoles
            .Where(r => r.TenantId == tenantId && r.UserId == userId && (r.ExpiresAt == null || r.ExpiresAt > now))
            .Select(r => r.RoleId)
            .ToListAsync(ct);

        if (roleIds.Count == 0) return PermissionSnapshot.Empty();

        var perms = await (from rp in _db.RolePermissions
                           join p in _db.Permissions on rp.PermissionId equals p.Id
                           where roleIds.Contains(rp.RoleId) && p.IsActive
                           select new { p.Code, rp.DataScope })
            .ToListAsync(ct);

        var merged = new Dictionary<string, DataScope>();
        foreach (var p in perms)
        {
            if (!merged.TryGetValue(p.Code, out var existing) || p.DataScope > existing)
                merged[p.Code] = p.DataScope;
        }

        return new PermissionSnapshot(merged, PermissionSnapshot.HashCodes(merged.Keys));
    }

    private static string RedisKey(Guid tenantId, Guid userId) => $"p:{tenantId:N}:{userId:N}";
}

public sealed class PermissionChecker : IPermissionChecker
{
    private readonly IUserContext _user;
    private readonly ITenantContext _tenant;
    private readonly IPermissionCache _cache;

    public PermissionChecker(IUserContext user, ITenantContext tenant, IPermissionCache cache)
    {
        _user = user;
        _tenant = tenant;
        _cache = cache;
    }

    public bool Has(string code)
    {
        if (_user.IsPlatformAdmin) return true;
        var snap = _cache.GetSnapshot(_tenant.Id, _user.Id);
        return snap.Permissions.ContainsKey(code);
    }

    public DataScope GetScope(string code)
    {
        if (_user.IsPlatformAdmin) return DataScope.All;
        var snap = _cache.GetSnapshot(_tenant.Id, _user.Id);
        return snap.Permissions.TryGetValue(code, out var scope) ? scope : DataScope.None;
    }

    public Task<bool> HasAsync(string code) => Task.FromResult(Has(code));
}
