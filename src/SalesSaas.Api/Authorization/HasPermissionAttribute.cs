using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using SalesSaas.Application.Abstractions;

namespace SalesSaas.Api.Authorization;

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class HasPermissionAttribute : Attribute, IAsyncAuthorizationFilter
{
    public string Code { get; }
    public HasPermissionAttribute(string code) => Code = code;

    public Task OnAuthorizationAsync(AuthorizationFilterContext ctx)
    {
        var user = ctx.HttpContext.User;
        if (user.Identity?.IsAuthenticated != true)
        {
            ctx.Result = new UnauthorizedResult();
            return Task.CompletedTask;
        }

        var checker = ctx.HttpContext.RequestServices.GetRequiredService<IPermissionChecker>();
        if (!checker.Has(Code))
        {
            ctx.Result = new ForbidResult();
        }
        return Task.CompletedTask;
    }
}
