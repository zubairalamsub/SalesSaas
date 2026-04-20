using SalesSaas.Application.Abstractions;

namespace SalesSaas.Api.Middleware;

public sealed class TenantResolutionMiddleware
{
    private readonly RequestDelegate _next;
    public TenantResolutionMiddleware(RequestDelegate next) => _next = next;

    public async Task InvokeAsync(HttpContext ctx, ITenantContext tenant, ITenantResolver resolver)
    {
        var tenantId = ExtractFromJwt(ctx) ?? ExtractFromHeader(ctx) ?? await ExtractFromSubdomainAsync(ctx, resolver);
        if (tenantId is { } id) tenant.Set(id, ctx.Request.Host.Host.Split('.').FirstOrDefault(), null, null);

        await _next(ctx);
    }

    private static Guid? ExtractFromJwt(HttpContext ctx)
    {
        var claim = ctx.User.FindFirst("tenant_id")?.Value;
        return Guid.TryParse(claim, out var id) ? id : null;
    }

    private static Guid? ExtractFromHeader(HttpContext ctx)
    {
        var value = ctx.Request.Headers["X-Tenant-Id"].FirstOrDefault();
        return Guid.TryParse(value, out var id) ? id : null;
    }

    private static async Task<Guid?> ExtractFromSubdomainAsync(HttpContext ctx, ITenantResolver resolver)
    {
        var host = ctx.Request.Host.Host;
        var parts = host.Split('.');
        if (parts.Length < 3) return null;
        return await resolver.ResolveBySubdomainAsync(parts[0], ctx.RequestAborted);
    }
}

public sealed class UserContextMiddleware
{
    private readonly RequestDelegate _next;
    public UserContextMiddleware(RequestDelegate next) => _next = next;

    public async Task InvokeAsync(HttpContext ctx, IUserContext user, IPermissionCache permCache, ITenantContext tenant)
    {
        if (ctx.User.Identity?.IsAuthenticated == true)
        {
            var sub = ctx.User.FindFirst(System.IdentityModel.Tokens.Jwt.JwtRegisteredClaimNames.Sub)?.Value
                      ?? ctx.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
            var email = ctx.User.FindFirst(System.IdentityModel.Tokens.Jwt.JwtRegisteredClaimNames.Email)?.Value
                      ?? ctx.User.FindFirst(System.Security.Claims.ClaimTypes.Email)?.Value
                      ?? "";
            var isPa = ctx.User.FindFirst("platform_admin")?.Value == "1";
            var permHash = ctx.User.FindFirst("perm_hash")?.Value;
            if (Guid.TryParse(sub, out var uid))
            {
                user.Set(uid, email, isPa, permHash);
                if (tenant.IsSet) await permCache.EnsureLoadedAsync(tenant.Id, uid, ctx.RequestAborted);
            }
        }
        await _next(ctx);
    }
}
