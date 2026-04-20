using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SalesSaas.Application.Abstractions;
using SalesSaas.Domain.Common;
using SalesSaas.Domain.Settings;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Infrastructure.Settings;

public sealed class SettingsService : ISettingsService
{
    private readonly AppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IUserContext _user;
    private readonly IDistributedCache _cache;

    public SettingsService(AppDbContext db, ITenantContext tenant, IUserContext user, IDistributedCache cache)
    {
        _db = db;
        _tenant = tenant;
        _user = user;
        _cache = cache;
    }

    public async Task<T?> GetAsync<T>(string key, SettingScope scope = SettingScope.Auto, CancellationToken ct = default)
    {
        var raw = await GetRawAsync(key, scope, ct);
        if (raw is null) return default;
        if (typeof(T) == typeof(string)) return (T)(object)raw;
        try { return JsonSerializer.Deserialize<T>(raw); }
        catch
        {
            return (T)Convert.ChangeType(raw, typeof(T));
        }
    }

    public async Task<string?> GetRawAsync(string key, SettingScope scope = SettingScope.Auto, CancellationToken ct = default)
    {
        var def = await _db.SettingDefinitions.FirstOrDefaultAsync(s => s.Key == key, ct)
            ?? throw new DomainException("UNKNOWN_SETTING", $"Setting '{key}' is not declared");

        if (scope == SettingScope.Auto)
        {
            if (def.AllowsScope(SettingScope.User) && _user.IsAuthenticated)
            {
                var u = await _db.UserSettings.AsNoTracking().FirstOrDefaultAsync(x => x.UserId == _user.Id && x.Key == key, ct);
                if (u?.Value is not null) return u.Value;
            }
            if (def.AllowsScope(SettingScope.Tenant) && _tenant.IsSet)
            {
                var t = await _db.TenantSettings.AsNoTracking().FirstOrDefaultAsync(x => x.TenantId == _tenant.Id && x.Key == key, ct);
                if (t?.Value is not null) return t.Value;
            }
            if (def.AllowsScope(SettingScope.System))
            {
                var s = await _db.SystemSettings.AsNoTracking().FirstOrDefaultAsync(x => x.Key == key, ct);
                if (s?.Value is not null) return s.Value;
            }
            return def.DefaultValue;
        }

        if (!def.AllowsScope(scope)) throw new ScopeNotAllowedException(key, scope.ToString());

        return scope switch
        {
            SettingScope.User => (await _db.UserSettings.AsNoTracking().FirstOrDefaultAsync(x => x.UserId == _user.Id && x.Key == key, ct))?.Value ?? def.DefaultValue,
            SettingScope.Tenant => (await _db.TenantSettings.AsNoTracking().FirstOrDefaultAsync(x => x.TenantId == _tenant.Id && x.Key == key, ct))?.Value ?? def.DefaultValue,
            SettingScope.System => (await _db.SystemSettings.AsNoTracking().FirstOrDefaultAsync(x => x.Key == key, ct))?.Value ?? def.DefaultValue,
            _ => def.DefaultValue
        };
    }

    public async Task SetAsync<T>(string key, T value, SettingScope scope, CancellationToken ct = default)
    {
        var def = await _db.SettingDefinitions.FirstOrDefaultAsync(s => s.Key == key, ct)
            ?? throw new DomainException("UNKNOWN_SETTING", $"Setting '{key}' is not declared");
        if (!def.AllowsScope(scope)) throw new ScopeNotAllowedException(key, scope.ToString());

        var raw = value is string str ? str : JsonSerializer.Serialize(value);

        switch (scope)
        {
            case SettingScope.System:
            {
                var existing = await _db.SystemSettings.FirstOrDefaultAsync(x => x.Key == key, ct);
                if (existing is null) _db.SystemSettings.Add(SystemSetting.Create(key, raw, _user.Id));
                else existing.Set(raw, _user.Id);
                break;
            }
            case SettingScope.Tenant:
            {
                var existing = await _db.TenantSettings.FirstOrDefaultAsync(x => x.TenantId == _tenant.Id && x.Key == key, ct);
                if (existing is null) _db.TenantSettings.Add(TenantSetting.Create(_tenant.Id, key, raw, _user.Id));
                else existing.Set(raw, _user.Id);
                break;
            }
            case SettingScope.User:
            {
                var existing = await _db.UserSettings.FirstOrDefaultAsync(x => x.UserId == _user.Id && x.Key == key, ct);
                if (existing is null) _db.UserSettings.Add(UserSetting.Create(_user.Id, key, raw));
                else existing.Set(raw);
                break;
            }
        }
        await _db.SaveChangesAsync(ct);
        await _cache.PublishAsync("setting.changed", $"{scope}:{_tenant.Id:N}:{_user.Id:N}:{key}", ct);
    }

    public async Task<IReadOnlyDictionary<string, string?>> GetCategoryAsync(string category, SettingScope scope, CancellationToken ct = default)
    {
        var defs = await _db.SettingDefinitions.Where(s => s.Category == category && s.IsActive).ToListAsync(ct);
        var result = new Dictionary<string, string?>();
        foreach (var def in defs) result[def.Key] = await GetRawAsync(def.Key, scope, ct);
        return result;
    }
}
