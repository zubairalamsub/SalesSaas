using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using SalesSaas.Domain.Common;

namespace SalesSaas.Api.Middleware;

public sealed class ExceptionMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionMiddleware> _logger;

    public ExceptionMiddleware(RequestDelegate next, ILogger<ExceptionMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task Invoke(HttpContext ctx)
    {
        try { await _next(ctx); }
        catch (DomainException dex)
        {
            await WriteProblem(ctx, (int)HttpStatusCode.BadRequest, dex.Code, dex.Message);
        }
        catch (UnauthorizedAccessException)
        {
            await WriteProblem(ctx, (int)HttpStatusCode.Unauthorized, "UNAUTHORIZED", "Authentication required");
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unhandled exception on {Path}", ctx.Request.Path);
            await WriteProblem(ctx, (int)HttpStatusCode.InternalServerError, "INTERNAL", "An unexpected error occurred");
        }
    }

    private static async Task WriteProblem(HttpContext ctx, int status, string code, string message)
    {
        if (ctx.Response.HasStarted) return;
        ctx.Response.StatusCode = status;
        ctx.Response.ContentType = "application/problem+json";
        var problem = new ProblemDetails
        {
            Status = status,
            Title = code,
            Detail = message,
            Extensions = { ["traceId"] = ctx.TraceIdentifier }
        };
        await ctx.Response.WriteAsync(JsonSerializer.Serialize(problem));
    }
}
