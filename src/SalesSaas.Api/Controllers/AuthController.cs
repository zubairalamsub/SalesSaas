using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SalesSaas.Api.Seeding;
using SalesSaas.Application.Abstractions;
using SalesSaas.Domain.Common;
using SalesSaas.Domain.Identity;
using SalesSaas.Domain.Tenants;
using SalesSaas.Infrastructure.Auth;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Api.Controllers;

[ApiController]
[Route("api/v1/auth")]
public sealed class AuthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IPasswordHasher _hasher;
    private readonly IJwtIssuer _jwt;
    private readonly IPermissionCache _permCache;

    public AuthController(AppDbContext db, IPasswordHasher hasher, IJwtIssuer jwt, IPermissionCache permCache)
    {
        _db = db;
        _hasher = hasher;
        _jwt = jwt;
        _permCache = permCache;
    }

    public record RegisterTenantRequest(string TenantName, string Subdomain, string ShortCode, string Email, string Password, string? DisplayName);
    public record LoginRequest(string Email, string Password, string? Subdomain);
    public record AuthResponse(string AccessToken, string RefreshToken, DateTime ExpiresAt, TenantDto? Tenant, UserDto User);
    public record TenantDto(Guid Id, string Name, string Subdomain, string ShortCode);
    public record UserDto(Guid Id, string Email, string? DisplayName, bool IsPlatformAdmin, string[] Roles);

    [HttpPost("register-tenant")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthResponse>> RegisterTenant([FromBody] RegisterTenantRequest req, CancellationToken ct)
    {
        if (await _db.Users.AnyAsync(u => u.Email == req.Email.ToLowerInvariant(), ct))
            return Conflict(new { code = "EMAIL_TAKEN", message = "Email already registered" });
        if (await _db.Tenants.AnyAsync(t => t.Subdomain == req.Subdomain.ToLowerInvariant(), ct))
            return Conflict(new { code = "SUBDOMAIN_TAKEN", message = "Subdomain already in use" });

        var plan = await _db.Plans.FirstOrDefaultAsync(p => p.Code == "STARTER", ct);
        if (plan is null)
        {
            plan = SalesSaas.Domain.Tenants.Plan.Create("STARTER", "Starter", 0m, 5, 500, 2000);
            _db.Plans.Add(plan);
            await _db.SaveChangesAsync(ct);
        }

        var tenant = Tenant.Create(req.TenantName, req.Subdomain, req.ShortCode, plan.Id, "USD", "UTC");
        _db.Tenants.Add(tenant);

        var user = SalesSaas.Domain.Identity.User.Create(req.Email, _hasher.Hash(req.Password), req.DisplayName);
        _db.Users.Add(user);
        _db.TenantUsers.Add(TenantUser.Create(tenant.Id, user.Id));
        await _db.SaveChangesAsync(ct);

        await SystemRoleSeed.SeedTenantDefaultsAsync(_db, tenant.Id, user.Id, ct);
        var adminRole = await _db.Roles.FirstAsync(r => r.TenantId == tenant.Id && r.Code == "tenant-admin", ct);
        _db.TenantUserRoles.Add(TenantUserRole.Assign(tenant.Id, user.Id, adminRole.Id, user.Id));
        await _db.SaveChangesAsync(ct);

        await UomSeed.SeedTenantDefaultsAsync(_db, tenant.Id, ct);

        await _permCache.InvalidateAsync(tenant.Id, user.Id, ct);
        await _permCache.EnsureLoadedAsync(tenant.Id, user.Id, ct);
        var snap = _permCache.GetSnapshot(tenant.Id, user.Id);

        var tokens = _jwt.Issue(user.Id, tenant.Id, user.Email, user.IsPlatformAdmin, snap.Hash);

        var rt = RefreshToken.Issue(user.Id, tenant.Id, JwtIssuer.HashRefreshToken(tokens.RefreshToken), TimeSpan.FromDays(30));
        _db.RefreshTokens.Add(rt);
        await _db.SaveChangesAsync(ct);

        return new AuthResponse(
            tokens.AccessToken, tokens.RefreshToken, tokens.AccessExpiresAt,
            new TenantDto(tenant.Id, tenant.Name, tenant.Subdomain, tenant.ShortCode),
            new UserDto(user.Id, user.Email, user.DisplayName, user.IsPlatformAdmin, new[] { "tenant-admin" }));
    }

    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthResponse>> Login([FromBody] LoginRequest req, CancellationToken ct)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Email == req.Email.ToLowerInvariant(), ct);
        if (user is null || !_hasher.Verify(req.Password, user.PasswordHash))
        {
            if (user is not null) { user.RecordFailedLogin(); await _db.SaveChangesAsync(ct); }
            return Unauthorized(new { code = "BAD_CREDENTIALS" });
        }
        if (user.Status != UserStatus.Active) return Unauthorized(new { code = "USER_DISABLED" });

        Guid? tenantId = null;
        TenantDto? tenantDto = null;
        if (!string.IsNullOrWhiteSpace(req.Subdomain))
        {
            var tenant = await _db.Tenants.FirstOrDefaultAsync(t => t.Subdomain == req.Subdomain!.ToLowerInvariant(), ct);
            if (tenant is not null)
            {
                var isMember = await _db.TenantUsers.AnyAsync(m => m.TenantId == tenant.Id && m.UserId == user.Id, ct);
                if (!isMember) return Forbid();
                tenantId = tenant.Id;
                tenantDto = new TenantDto(tenant.Id, tenant.Name, tenant.Subdomain, tenant.ShortCode);
            }
        }
        else
        {
            var membership = await _db.TenantUsers.FirstOrDefaultAsync(m => m.UserId == user.Id, ct);
            if (membership is not null)
            {
                var tenant = await _db.Tenants.FindAsync([membership.TenantId], ct);
                if (tenant is not null)
                {
                    tenantId = tenant.Id;
                    tenantDto = new TenantDto(tenant.Id, tenant.Name, tenant.Subdomain, tenant.ShortCode);
                }
            }
        }

        user.RecordLogin();
        await _db.SaveChangesAsync(ct);

        string permHash = "";
        if (tenantId is { } tid)
        {
            await _permCache.EnsureLoadedAsync(tid, user.Id, ct);
            permHash = _permCache.GetSnapshot(tid, user.Id).Hash;
        }
        var tokens = _jwt.Issue(user.Id, tenantId, user.Email, user.IsPlatformAdmin, permHash);

        _db.RefreshTokens.Add(RefreshToken.Issue(user.Id, tenantId ?? Guid.Empty,
            JwtIssuer.HashRefreshToken(tokens.RefreshToken), TimeSpan.FromDays(30)));
        await _db.SaveChangesAsync(ct);

        var roles = tenantId is { } t2
            ? await (from ur in _db.TenantUserRoles
                     join r in _db.Roles on ur.RoleId equals r.Id
                     where ur.TenantId == t2 && ur.UserId == user.Id
                     select r.Code).ToArrayAsync(ct)
            : Array.Empty<string>();

        return new AuthResponse(tokens.AccessToken, tokens.RefreshToken, tokens.AccessExpiresAt, tenantDto,
            new UserDto(user.Id, user.Email, user.DisplayName, user.IsPlatformAdmin, roles));
    }
}
