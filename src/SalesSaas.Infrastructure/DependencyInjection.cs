using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SalesSaas.Application.Abstractions;
using SalesSaas.Infrastructure.Auth;
using SalesSaas.Infrastructure.Audit;
using SalesSaas.Infrastructure.Barcodes;
using SalesSaas.Infrastructure.Caching;
using SalesSaas.Infrastructure.Context;
using SalesSaas.Infrastructure.Persistence;
using SalesSaas.Infrastructure.Settings;
using SalesSaas.Infrastructure.Tenants;
using StackExchange.Redis;

namespace SalesSaas.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration config)
    {
        services.AddScoped<ITenantContext, TenantContext>();
        services.AddScoped<IUserContext, UserContext>();
        services.AddSingleton<IClock, SystemClock>();

        services.AddScoped<TenantConnectionInterceptor>();

        services.AddDbContext<AppDbContext>((sp, opts) =>
        {
            var cs = config.GetConnectionString("Postgres") ?? "Host=localhost;Database=salessaas;Username=postgres;Password=postgres";
            var interceptor = sp.GetRequiredService<TenantConnectionInterceptor>();
            opts.UseNpgsql(cs);
            opts.UseSnakeCaseNamingConvention();
            opts.AddInterceptors(interceptor);
        });

        var redisCs = config["Redis:ConnectionString"] ?? "localhost:6379,abortConnect=false";
        services.AddSingleton<IConnectionMultiplexer>(_ => ConnectionMultiplexer.Connect(redisCs));
        services.AddSingleton<IDistributedCache, RedisCache>();
        services.AddScoped<IIdempotencyStore, InMemoryIdempotencyStore>();

        services.Configure<JwtOptions>(config.GetSection("Jwt"));
        services.AddSingleton<IJwtIssuer, JwtIssuer>();
        services.AddSingleton<IPasswordHasher, Argon2PasswordHasher>();

        services.AddScoped<IPermissionCache, PermissionCache>();
        services.AddScoped<IPermissionChecker, PermissionChecker>();
        services.AddScoped<ISettingsService, SettingsService>();
        services.AddScoped<IAuditService, AuditService>();
        services.AddScoped<ITenantResolver, TenantResolver>();

        services.AddSingleton<IBarcodeRenderer, ZXingBarcodeRenderer>();

        return services;
    }
}
