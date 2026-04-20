using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SalesSaas.Api.Authorization;
using SalesSaas.Application.Abstractions;
using SalesSaas.Domain.Common;
using SalesSaas.Domain.Identity;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Api.Controllers;

[ApiController]
[Route("api/v1/permissions")]
[Authorize]
public sealed class PermissionsController : ControllerBase
{
    private readonly AppDbContext _db;
    public PermissionsController(AppDbContext db) => _db = db;

    [HttpGet]
    [HasPermission("admin.roles.view")]
    public async Task<ActionResult<object>> List(CancellationToken ct)
    {
        var perms = await _db.Permissions.AsNoTracking()
            .Where(p => p.IsActive)
            .OrderBy(p => p.Module).ThenBy(p => p.SortOrder)
            .Select(p => new { p.Id, p.Code, p.Module, p.Resource, p.Action, p.DisplayName, p.Category, p.IsDangerous })
            .ToListAsync(ct);
        return new { items = perms, groups = perms.GroupBy(p => p.Category).Select(g => new { category = g.Key, codes = g.Select(x => x.Code).ToArray() }) };
    }
}

[ApiController]
[Route("api/v1/roles")]
[Authorize]
public sealed class RolesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IUserContext _user;
    private readonly IPermissionCache _permCache;

    public RolesController(AppDbContext db, ITenantContext tenant, IUserContext user, IPermissionCache cache)
    {
        _db = db; _tenant = tenant; _user = user; _permCache = cache;
    }

    public record RoleDto(Guid Id, string Code, string Name, string? Description, bool IsSystem, bool IsActive, string[] Permissions);
    public record CreateRoleRequest(string Code, string Name, string? Description, string[] Permissions);
    public record UpdatePermissionsRequest(string[] Permissions);

    [HttpGet]
    [HasPermission("admin.roles.view")]
    public async Task<ActionResult<IEnumerable<RoleDto>>> List(CancellationToken ct)
    {
        var roles = await _db.Roles.Where(r => r.TenantId == _tenant.Id).ToListAsync(ct);
        var codes = await (from rp in _db.RolePermissions
                           join p in _db.Permissions on rp.PermissionId equals p.Id
                           where roles.Select(r => r.Id).Contains(rp.RoleId)
                           select new { rp.RoleId, p.Code }).ToListAsync(ct);
        return roles.Select(r => new RoleDto(r.Id, r.Code, r.Name, r.Description, r.IsSystem, r.IsActive,
            codes.Where(c => c.RoleId == r.Id).Select(c => c.Code).ToArray())).ToList();
    }

    [HttpPost]
    [HasPermission("admin.roles.manage")]
    public async Task<ActionResult<RoleDto>> Create([FromBody] CreateRoleRequest req, CancellationToken ct)
    {
        var role = Role.CreateTenantRole(_tenant.Id, req.Code, req.Name, req.Description);
        _db.Roles.Add(role);
        await _db.SaveChangesAsync(ct);
        await GrantAsync(role.Id, req.Permissions, ct);
        return new RoleDto(role.Id, role.Code, role.Name, role.Description, role.IsSystem, role.IsActive, req.Permissions);
    }

    [HttpPut("{id:guid}/permissions")]
    [HasPermission("admin.roles.manage")]
    public async Task<IActionResult> SetPermissions(Guid id, [FromBody] UpdatePermissionsRequest req, CancellationToken ct)
    {
        var role = await _db.Roles.FirstOrDefaultAsync(r => r.Id == id && r.TenantId == _tenant.Id, ct);
        if (role is null) return NotFound();
        if (role.IsSystem) throw new SystemRoleProtectedException();

        var existing = await _db.RolePermissions.Where(rp => rp.RoleId == id).ToListAsync(ct);
        _db.RolePermissions.RemoveRange(existing);
        await _db.SaveChangesAsync(ct);

        await GrantAsync(id, req.Permissions, ct);
        await InvalidateUsersOfRoleAsync(id, ct);
        return NoContent();
    }

    [HttpDelete("{id:guid}")]
    [HasPermission("admin.roles.manage")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var role = await _db.Roles.FirstOrDefaultAsync(r => r.Id == id && r.TenantId == _tenant.Id, ct);
        if (role is null) return NotFound();
        if (role.IsSystem) throw new SystemRoleProtectedException();

        var inUse = await _db.TenantUserRoles.AnyAsync(u => u.RoleId == id, ct);
        if (inUse) throw new RoleInUseException();

        _db.Roles.Remove(role);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    private async Task GrantAsync(Guid roleId, string[] codes, CancellationToken ct)
    {
        var perms = await _db.Permissions.Where(p => codes.Contains(p.Code)).Select(p => p.Id).ToListAsync(ct);
        foreach (var pid in perms)
            _db.RolePermissions.Add(RolePermission.Grant(roleId, pid, _user.Id, DataScope.All));
        await _db.SaveChangesAsync(ct);
    }

    private async Task InvalidateUsersOfRoleAsync(Guid roleId, CancellationToken ct)
    {
        var userIds = await _db.TenantUserRoles.Where(r => r.RoleId == roleId).Select(r => r.UserId).Distinct().ToListAsync(ct);
        foreach (var uid in userIds) await _permCache.InvalidateAsync(_tenant.Id, uid, ct);
    }
}

[ApiController]
[Route("api/v1/users")]
[Authorize]
public sealed class UsersController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IUserContext _user;
    private readonly IPermissionCache _permCache;
    private readonly IPasswordHasher _hasher;

    public UsersController(AppDbContext db, ITenantContext tenant, IUserContext user, IPermissionCache cache, IPasswordHasher hasher)
    {
        _db = db; _tenant = tenant; _user = user; _permCache = cache; _hasher = hasher;
    }

    public record UserListItemDto(Guid Id, string Email, string? DisplayName, string[] Roles, DateTime? LastLoginAt);
    public record SetRolesRequest(Guid[] RoleIds);
    public record InviteRequest(string Email, string? DisplayName, string Password, Guid[] RoleIds);
    public record InviteResponse(Guid UserId, string Email, string Password);

    [HttpGet]
    [HasPermission("admin.users.view")]
    public async Task<ActionResult<IEnumerable<UserListItemDto>>> List(CancellationToken ct)
    {
        var memberships = await (from tu in _db.TenantUsers
                                 join u in _db.Users on tu.UserId equals u.Id
                                 where tu.TenantId == _tenant.Id
                                 select new { u.Id, u.Email, u.DisplayName, u.LastLoginAt }).ToListAsync(ct);
        var roles = await (from ur in _db.TenantUserRoles
                           join r in _db.Roles on ur.RoleId equals r.Id
                           where ur.TenantId == _tenant.Id
                           select new { ur.UserId, r.Code }).ToListAsync(ct);
        return memberships.Select(m => new UserListItemDto(m.Id, m.Email, m.DisplayName,
            roles.Where(r => r.UserId == m.Id).Select(r => r.Code).ToArray(), m.LastLoginAt)).ToList();
    }

    [HttpPost("invite")]
    [HasPermission("admin.users.invite")]
    public async Task<ActionResult<InviteResponse>> Invite([FromBody] InviteRequest req, CancellationToken ct)
    {
        var email = req.Email.Trim().ToLowerInvariant();
        var existing = await _db.Users.FirstOrDefaultAsync(u => u.Email == email, ct);

        SalesSaas.Domain.Identity.User user;
        if (existing is null)
        {
            user = SalesSaas.Domain.Identity.User.Create(email, _hasher.Hash(req.Password), req.DisplayName);
            _db.Users.Add(user);
            await _db.SaveChangesAsync(ct);
        }
        else user = existing;

        var isMember = await _db.TenantUsers.AnyAsync(m => m.TenantId == _tenant.Id && m.UserId == user.Id, ct);
        if (!isMember) _db.TenantUsers.Add(TenantUser.Create(_tenant.Id, user.Id));

        foreach (var rid in (req.RoleIds ?? Array.Empty<Guid>()).Distinct())
        {
            var has = await _db.TenantUserRoles.AnyAsync(r => r.TenantId == _tenant.Id && r.UserId == user.Id && r.RoleId == rid, ct);
            if (!has) _db.TenantUserRoles.Add(TenantUserRole.Assign(_tenant.Id, user.Id, rid, _user.Id));
        }
        await _db.SaveChangesAsync(ct);
        await _permCache.InvalidateAsync(_tenant.Id, user.Id, ct);

        return new InviteResponse(user.Id, user.Email, req.Password);
    }

    [HttpPut("{userId:guid}/roles")]
    [HasPermission("admin.users.manage")]
    public async Task<IActionResult> SetRoles(Guid userId, [FromBody] SetRolesRequest req, CancellationToken ct)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var existing = await _db.TenantUserRoles.Where(r => r.TenantId == _tenant.Id && r.UserId == userId).ToListAsync(ct);
        _db.TenantUserRoles.RemoveRange(existing);
        await _db.SaveChangesAsync(ct);

        foreach (var rid in req.RoleIds.Distinct())
            _db.TenantUserRoles.Add(TenantUserRole.Assign(_tenant.Id, userId, rid, _user.Id));
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        await _permCache.InvalidateAsync(_tenant.Id, userId, ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/v1/settings")]
[Authorize]
public sealed class SettingsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ISettingsService _settings;
    public SettingsController(AppDbContext db, ISettingsService settings) { _db = db; _settings = settings; }

    public record SettingDefinitionDto(string Key, string DisplayName, string Category, string DataType, string AllowedScopes, string? DefaultValue, bool IsSensitive);
    public record SetRequest(string? Value);

    [HttpGet("definitions")]
    [HasPermission("admin.settings.view")]
    public async Task<ActionResult<IEnumerable<SettingDefinitionDto>>> Definitions([FromQuery] string? category, CancellationToken ct)
    {
        var q = _db.SettingDefinitions.AsNoTracking().Where(s => s.IsActive);
        if (!string.IsNullOrEmpty(category)) q = q.Where(s => s.Category == category);
        return await q.Select(s => new SettingDefinitionDto(s.Key, s.DisplayName, s.Category, s.DataType.ToString(), s.AllowedScopes, s.DefaultValue, s.IsSensitive)).ToListAsync(ct);
    }

    [HttpGet("tenant/{key}")]
    [HasPermission("admin.settings.view")]
    public async Task<ActionResult<string?>> GetTenant(string key, CancellationToken ct)
        => await _settings.GetRawAsync(key, Domain.Settings.SettingScope.Tenant, ct);

    [HttpPut("tenant/{key}")]
    [HasPermission("admin.settings.edit")]
    public async Task<IActionResult> PutTenant(string key, [FromBody] SetRequest req, CancellationToken ct)
    {
        await _settings.SetAsync(key, req.Value ?? "", Domain.Settings.SettingScope.Tenant, ct);
        return NoContent();
    }

    [HttpGet("user/{key}")]
    public async Task<ActionResult<string?>> GetUser(string key, CancellationToken ct)
        => await _settings.GetRawAsync(key, Domain.Settings.SettingScope.User, ct);

    [HttpPut("user/{key}")]
    public async Task<IActionResult> PutUser(string key, [FromBody] SetRequest req, CancellationToken ct)
    {
        await _settings.SetAsync(key, req.Value ?? "", Domain.Settings.SettingScope.User, ct);
        return NoContent();
    }
}
