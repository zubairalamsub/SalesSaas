using Microsoft.EntityFrameworkCore;
using SalesSaas.Application.Abstractions;
using SalesSaas.Infrastructure.Persistence;

namespace SalesSaas.Infrastructure.Tenants;

public sealed class TenantResolver : ITenantResolver
{
    private readonly AppDbContext _db;
    public TenantResolver(AppDbContext db) => _db = db;

    public async Task<Guid?> ResolveBySubdomainAsync(string subdomain, CancellationToken ct = default)
    {
        var sub = subdomain.Trim().ToLowerInvariant();
        var tenant = await _db.Tenants.AsNoTracking().FirstOrDefaultAsync(t => t.Subdomain == sub, ct);
        return tenant?.Id;
    }
}
