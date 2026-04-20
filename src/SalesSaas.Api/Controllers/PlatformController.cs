using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SalesSaas.Api.Seeding;
using SalesSaas.Application.Abstractions;
using SalesSaas.Domain.Identity;
using SalesSaas.Domain.Settings;
using SalesSaas.Domain.Tenants;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Api.Controllers;

[ApiController]
[Route("api/v1/platform")]
[Authorize(Policy = "PlatformAdmin")]
public sealed class PlatformController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IPasswordHasher _hasher;
    private readonly IUserContext _user;

    public PlatformController(AppDbContext db, IPasswordHasher hasher, IUserContext user)
    {
        _db = db; _hasher = hasher; _user = user;
    }

    // ─── Tenants ──────────────────────────────────────────────

    public record PlanDto(Guid Id, string Code, string Name, decimal MonthlyPrice, int MaxUsers, int MaxSkus, int MaxTxPerMonth);
    public record TenantDto(Guid Id, string Name, string Subdomain, string ShortCode, string Status, Guid PlanId, string? PlanCode, string BaseCurrency, string Timezone, DateTime CreatedAt, int UserCount);
    public record CreateTenantRequest(string Name, string Subdomain, string ShortCode, Guid? PlanId, string? BaseCurrency, string? Timezone,
        string OwnerEmail, string OwnerPassword, string? OwnerDisplayName);

    [HttpGet("tenants")]
    public async Task<ActionResult<IEnumerable<TenantDto>>> ListTenants(CancellationToken ct)
    {
        var tenants = await (
            from t in _db.Tenants.AsNoTracking().IgnoreQueryFilters()
            join p in _db.Plans.AsNoTracking() on t.PlanId equals p.Id into pj
            from p in pj.DefaultIfEmpty()
            orderby t.CreatedAt descending
            select new { t.Id, t.Name, t.Subdomain, t.ShortCode, Status = t.Status.ToString(),
                         t.PlanId, PlanCode = p != null ? p.Code : null,
                         t.BaseCurrency, t.Timezone, t.CreatedAt }).ToListAsync(ct);

        var counts = await _db.TenantUsers.IgnoreQueryFilters()
            .GroupBy(u => u.TenantId)
            .Select(g => new { TenantId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.TenantId, x => x.Count, ct);

        return tenants.Select(t => new TenantDto(
            t.Id, t.Name, t.Subdomain, t.ShortCode, t.Status,
            t.PlanId, t.PlanCode,
            t.BaseCurrency, t.Timezone, t.CreatedAt,
            counts.TryGetValue(t.Id, out var c) ? c : 0)).ToList();
    }

    [HttpPost("tenants")]
    public async Task<ActionResult<TenantDto>> CreateTenant([FromBody] CreateTenantRequest req, CancellationToken ct)
    {
        var subdomain = req.Subdomain.Trim().ToLowerInvariant();
        var email = req.OwnerEmail.Trim().ToLowerInvariant();

        if (await _db.Tenants.IgnoreQueryFilters().AnyAsync(t => t.Subdomain == subdomain, ct))
            return Conflict(new { code = "SUBDOMAIN_TAKEN" });
        if (await _db.Users.AnyAsync(u => u.Email == email, ct))
            return Conflict(new { code = "EMAIL_TAKEN" });

        var planId = req.PlanId;
        if (planId is null)
        {
            var starter = await _db.Plans.FirstOrDefaultAsync(p => p.Code == "STARTER", ct);
            if (starter is null)
            {
                starter = Plan.Create("STARTER", "Starter", 0m, 5, 500, 2000);
                _db.Plans.Add(starter);
                await _db.SaveChangesAsync(ct);
            }
            planId = starter.Id;
        }

        var tenant = Tenant.Create(req.Name, subdomain, req.ShortCode.Trim().ToUpperInvariant(),
            planId.Value, req.BaseCurrency ?? "USD", req.Timezone ?? "UTC");
        _db.Tenants.Add(tenant);

        var owner = SalesSaas.Domain.Identity.User.Create(email, _hasher.Hash(req.OwnerPassword), req.OwnerDisplayName);
        _db.Users.Add(owner);
        _db.TenantUsers.Add(SalesSaas.Domain.Identity.TenantUser.Create(tenant.Id, owner.Id));
        await _db.SaveChangesAsync(ct);

        await SystemRoleSeed.SeedTenantDefaultsAsync(_db, tenant.Id, owner.Id, ct);
        var adminRole = await _db.Roles.FirstAsync(r => r.TenantId == tenant.Id && r.Code == "tenant-admin", ct);
        _db.TenantUserRoles.Add(SalesSaas.Domain.Identity.TenantUserRole.Assign(tenant.Id, owner.Id, adminRole.Id, owner.Id));
        await _db.SaveChangesAsync(ct);

        await UomSeed.SeedTenantDefaultsAsync(_db, tenant.Id, ct);

        var plan = await _db.Plans.FirstOrDefaultAsync(p => p.Id == planId, ct);
        return new TenantDto(tenant.Id, tenant.Name, tenant.Subdomain, tenant.ShortCode, tenant.Status.ToString(),
            tenant.PlanId, plan?.Code, tenant.BaseCurrency, tenant.Timezone, tenant.CreatedAt, 1);
    }

    [HttpPost("tenants/{id:guid}/suspend")]
    public async Task<IActionResult> SuspendTenant(Guid id, CancellationToken ct)
    {
        var t = await _db.Tenants.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.Id == id, ct);
        if (t is null) return NotFound();
        t.Suspend();
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPost("tenants/{id:guid}/activate")]
    public async Task<IActionResult> ActivateTenant(Guid id, CancellationToken ct)
    {
        var t = await _db.Tenants.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.Id == id, ct);
        if (t is null) return NotFound();
        t.Activate();
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    // ─── Plans ────────────────────────────────────────────────

    [HttpGet("plans")]
    public async Task<ActionResult<IEnumerable<PlanDto>>> ListPlans(CancellationToken ct)
        => await _db.Plans.AsNoTracking()
            .Select(p => new PlanDto(p.Id, p.Code, p.Name, p.MonthlyPrice, p.MaxUsers, p.MaxSkus, p.MaxTxPerMonth))
            .ToListAsync(ct);

    // ─── Users (across tenants) ───────────────────────────────

    public record PlatformUserDto(Guid Id, string Email, string? DisplayName, bool IsPlatformAdmin, string Status, DateTime? LastLoginAt, string[] Tenants);

    [HttpGet("users")]
    public async Task<ActionResult<IEnumerable<PlatformUserDto>>> ListUsers(CancellationToken ct)
    {
        var users = await _db.Users.AsNoTracking().ToListAsync(ct);
        var memberships = await (from tu in _db.TenantUsers.IgnoreQueryFilters().AsNoTracking()
                                 join t in _db.Tenants.IgnoreQueryFilters().AsNoTracking() on tu.TenantId equals t.Id
                                 select new { tu.UserId, t.Subdomain }).ToListAsync(ct);
        var byUser = memberships.GroupBy(m => m.UserId).ToDictionary(g => g.Key, g => g.Select(x => x.Subdomain).ToArray());

        return users.Select(u => new PlatformUserDto(
            u.Id, u.Email, u.DisplayName, u.IsPlatformAdmin, u.Status.ToString(), u.LastLoginAt,
            byUser.TryGetValue(u.Id, out var ts) ? ts : Array.Empty<string>())).ToList();
    }

    // ─── Permissions catalogue ────────────────────────────────

    public record PermissionCatalogItem(string Code, string Display, string Category, bool Dangerous);

    [HttpGet("permissions")]
    public ActionResult<IEnumerable<PermissionCatalogItem>> ListPermissions()
        => PermissionSeed.All.Select(p => new PermissionCatalogItem(p.Code, p.Display, p.Category, p.Dangerous)).ToList();

    // ─── System settings ──────────────────────────────────────

    public record SystemSettingDto(string Key, string DisplayName, string Category, string DataType, string? Value, string? DefaultValue, bool IsSensitive);
    public record UpsertSystemSettingRequest(string? Value);

    [HttpGet("settings")]
    public async Task<ActionResult<IEnumerable<SystemSettingDto>>> ListSystemSettings(CancellationToken ct)
    {
        var defs = await _db.SettingDefinitions.AsNoTracking()
            .Where(d => d.AllowedScopes.Contains("System")).ToListAsync(ct);
        var values = await _db.SystemSettings.AsNoTracking().ToDictionaryAsync(s => s.Key, s => s.Value, ct);
        return defs.Select(d => new SystemSettingDto(
            d.Key, d.DisplayName, d.Category, d.DataType.ToString(),
            values.TryGetValue(d.Key, out var v) ? v : null,
            d.DefaultValue, d.IsSensitive)).ToList();
    }

    [HttpPut("settings/{key}")]
    public async Task<IActionResult> UpsertSystemSetting(string key, [FromBody] UpsertSystemSettingRequest req, CancellationToken ct)
    {
        var def = await _db.SettingDefinitions.FirstOrDefaultAsync(d => d.Key == key, ct);
        if (def is null) return NotFound(new { code = "UNKNOWN_KEY" });
        if (!def.AllowsScope(SettingScope.System)) return BadRequest(new { code = "SCOPE_NOT_ALLOWED" });

        var existing = await _db.SystemSettings.FirstOrDefaultAsync(s => s.Key == key, ct);
        if (existing is null)
            _db.SystemSettings.Add(SystemSetting.Create(key, req.Value, _user.Id));
        else
            existing.Set(req.Value, _user.Id);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }
}
