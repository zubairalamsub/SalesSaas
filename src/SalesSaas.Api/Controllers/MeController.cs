using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SalesSaas.Application.Abstractions;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Api.Controllers;

[ApiController]
[Route("api/v1/me")]
[Authorize]
public sealed class MeController : ControllerBase
{
    private readonly IUserContext _user;
    private readonly ITenantContext _tenant;
    private readonly IPermissionChecker _checker;
    private readonly IPermissionCache _permCache;
    private readonly AppDbContext _db;

    public MeController(IUserContext user, ITenantContext tenant, IPermissionChecker checker, IPermissionCache permCache, AppDbContext db)
    {
        _user = user;
        _tenant = tenant;
        _checker = checker;
        _permCache = permCache;
        _db = db;
    }

    public record MeDto(Guid UserId, string Email, Guid? TenantId, string PermissionHash, string[] Permissions, bool IsPlatformAdmin);

    [HttpGet]
    public ActionResult<MeDto> Get()
    {
        var snap = _tenant.IsSet ? _permCache.GetSnapshot(_tenant.Id, _user.Id) : PermissionSnapshot.Empty();
        return new MeDto(_user.Id, _user.Email ?? "", _tenant.IsSet ? _tenant.Id : null, snap.Hash, snap.Permissions.Keys.ToArray(), _user.IsPlatformAdmin);
    }

    [HttpGet("permissions")]
    public ActionResult<object> Permissions()
    {
        if (!_tenant.IsSet) return new { permissions = Array.Empty<string>() };
        var snap = _permCache.GetSnapshot(_tenant.Id, _user.Id);
        return new { permissions = snap.Permissions.Select(kv => new { code = kv.Key, scope = kv.Value.ToString() }).ToArray(), hash = snap.Hash };
    }

    public record MenuNode(Guid Id, string Code, string DisplayName, string? Route, string? Icon, string? BadgeProviderKey, int SortOrder, List<MenuNode> Children);

    [HttpGet("menu")]
    public async Task<ActionResult<IReadOnlyList<MenuNode>>> Menu(CancellationToken ct)
    {
        var items = await _db.MenuItems.Where(m => m.IsActive).ToListAsync(ct);
        List<Domain.Identity.TenantMenuOverride> overrides = new();
        if (_tenant.IsSet)
            overrides = await _db.TenantMenuOverrides.Where(o => o.TenantId == _tenant.Id).ToListAsync(ct);

        var overrideByItem = overrides.ToDictionary(o => o.MenuItemId);
        var snap = _tenant.IsSet ? _permCache.GetSnapshot(_tenant.Id, _user.Id) : PermissionSnapshot.Empty();
        bool HasPerm(string? code) => code is null || _user.IsPlatformAdmin || snap.Permissions.ContainsKey(code);

        var visible = new List<Domain.Identity.MenuItem>();
        foreach (var item in items)
        {
            if (overrideByItem.TryGetValue(item.Id, out var o) && o.IsHidden) continue;
            if (!HasPerm(item.RequiredPermissionCode)) continue;
            visible.Add(item);
        }

        var childrenByParent = visible
            .Where(v => v.ParentId.HasValue)
            .GroupBy(v => v.ParentId!.Value)
            .ToDictionary(g => g.Key, g => g.ToList());
        var rootItems = visible.Where(v => v.ParentId is null).ToList();

        MenuNode Build(Domain.Identity.MenuItem item)
        {
            var o = overrideByItem.GetValueOrDefault(item.Id);
            var name = o?.OverrideName ?? item.DisplayName;
            var sort = o?.OverrideSort ?? item.SortOrder;
            var kids = childrenByParent.TryGetValue(item.Id, out var kList)
                ? kList.OrderBy(k => k.SortOrder).Select(Build).ToList()
                : new List<MenuNode>();
            return new MenuNode(item.Id, item.Code, name, item.Route, item.Icon, item.BadgeProviderKey, sort, kids);
        }

        var roots = new List<MenuNode>();
        foreach (var item in rootItems.OrderBy(i => i.SortOrder))
        {
            var node = Build(item);
            if (node.Route is null && node.Children.Count == 0) continue;
            roots.Add(node);
        }

        return roots;
    }
}
